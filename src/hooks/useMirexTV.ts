import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage, toMillis } from '../lib/firebase';
import { compressImageFile, safeId } from '../lib/mediaUtils';
import type { MoMoProvider, PaymentGatewayId } from '../lib/paymentApi';
import {
  cacheVideoBlobForUrl,
  compressVideoToMaxBytes,
  MAX_TV_DURATION_SEC,
  MAX_TV_VIDEO_BYTES,
  saveLocalVideoBlob,
} from '../lib/videoMedia';
import { PINNED_OFFICIAL_GROUP_IDS } from './useGroupsAndProm';
import type {
  MirexOwnerLedgerEntry,
  MirexTVAd,
  MirexTVComment,
  MirexTVFollow,
  MirexTVGift,
  MirexTVGiftKind,
  MirexTVReport,
  MirexTVVideo,
  PromCrown,
  PromHistoryEntry,
  RewardProfile,
  UserPublic,
} from '../types/mirex';

export const MIREX_OWNER_EMAIL = 'mirexapp2@gmail.com';
export const MIREX_OWNER_NAME = 'Mukisa Samuel';
export const TV_BOOST_PRICE_UGX = 10000;
export const TV_BOOST_DURATION_MS = 24 * 60 * 60 * 1000;

export const TV_GIFT_CATALOG: Array<{
  kind: MirexTVGiftKind;
  label: string;
  emoji: string;
  amountUgx: 500 | 5000 | 10000;
  creatorShareUgx: number;
  ownerShareUgx: number;
}> = [
  {
    kind: 'rose',
    label: 'Rose',
    emoji: '🌹',
    amountUgx: 500,
    creatorShareUgx: 400,
    ownerShareUgx: 100,
  },
  {
    kind: 'crown',
    label: 'Crown',
    emoji: '👑',
    amountUgx: 5000,
    creatorShareUgx: 4000,
    ownerShareUgx: 1000,
  },
  {
    kind: 'diamond',
    label: 'Diamond',
    emoji: '💎',
    amountUgx: 10000,
    creatorShareUgx: 8000,
    ownerShareUgx: 2000,
  },
];

const LOCAL_TV_VIDEOS_KEY = 'mirex_tv_local_videos_v1';
const LOCAL_TV_COMMENTS_KEY = 'mirex_tv_local_comments_v1';
const LOCAL_TV_FOLLOWS_KEY = 'mirex_tv_local_follows_v1';
const LOCAL_TV_GIFTS_KEY = 'mirex_tv_local_gifts_v1';
const LOCAL_TV_ADS_KEY = 'mirex_tv_local_ads_v1';
const LOCAL_TV_REPORTS_KEY = 'mirex_tv_local_reports_v1';
const LOCAL_TV_LEDGER_KEY = 'mirex_tv_local_owner_ledger_v1';

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore localStorage quota overflow
  }
}

const SERVER_CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks stay safely under Cloud Run 32 MB limit

function guessMediaExt(mime: string): string {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('quicktime') || mime.includes('mov')) return 'mov';
  if (mime.includes('ogg')) return 'ogv';
  if (mime.includes('3gpp')) return '3gp';
  if (mime.includes('matroska')) return 'mkv';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  return 'mp4';
}

async function uploadToFirebaseStorage(
  blob: Blob,
  mime: string,
  uid: string,
  onProgress?: (stage: 'compressing' | 'uploading' | 'saving', pct: number) => void
): Promise<string | null> {
  try {
    const ext = guessMediaExt(mime);
    const objectRef = storageRef(storage, `tv_videos/${uid}/${safeId('vid')}.${ext}`);
    const uploadTask = uploadBytesResumable(objectRef, blob, {
      contentType: mime || 'video/mp4',
      cacheControl: 'public,max-age=31536000',
    });

    const downloadUrl = await new Promise<string>((resolve, reject) => {
      let lastProgressAt = Date.now();
      const stallWatch = window.setInterval(() => {
        if (Date.now() - lastProgressAt > 15000) {
          window.clearInterval(stallWatch);
          try {
            uploadTask.cancel();
          } catch {
            // ignore
          }
          reject(new Error('Firebase Storage upload stalled'));
        }
      }, 3000);

      uploadTask.on(
        'state_changed',
        (snap) => {
          lastProgressAt = Date.now();
          if (snap.totalBytes > 0) {
            const pct = Math.min(98, Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
            onProgress?.('uploading', pct);
          }
        },
        (err) => {
          window.clearInterval(stallWatch);
          reject(err);
        },
        () => {
          window.clearInterval(stallWatch);
          void getDownloadURL(uploadTask.snapshot.ref).then(resolve).catch(reject);
        }
      );
    });

    onProgress?.('uploading', 100);
    return downloadUrl;
  } catch {
    return null;
  }
}

export async function uploadTVMediaFile(
  blob: Blob,
  onProgress?: (stage: 'compressing' | 'uploading' | 'saving', pct: number) => void
): Promise<string> {
  let workingBlob = blob;
  const rawMime = (blob.type || 'video/mp4').split(';')[0].trim().toLowerCase();

  // Auto-compress videos over 100 MB so they still upload cleanly
  if (workingBlob.size > MAX_TV_VIDEO_BYTES && (rawMime.startsWith('video/') || !rawMime)) {
    onProgress?.('compressing', 5);
    workingBlob = await compressVideoToMaxBytes(
      workingBlob,
      MAX_TV_VIDEO_BYTES,
      MAX_TV_DURATION_SEC,
      (pct) => onProgress?.('compressing', pct)
    );
  }

  const mime = (workingBlob.type || rawMime || 'video/mp4').split(';')[0].trim().toLowerCase();

  // 1) Upload full video file to Firebase Storage when authenticated (persistent global CDN URL)
  if (auth.currentUser?.uid) {
    onProgress?.('uploading', 5);
    const storageUrl = await uploadToFirebaseStorage(
      workingBlob,
      mime,
      auth.currentUser.uid,
      onProgress
    );
    if (storageUrl) {
      await cacheVideoBlobForUrl(storageUrl, workingBlob);
      return storageUrl;
    }
  }

  // 2) Try Mirex Node server (direct for <= 16 MB, chunked 4 MB parts up to 100 MB)
  try {
    if (workingBlob.size <= 16 * 1024 * 1024) {
      onProgress?.('uploading', 25);
      const resp = await fetch('/api/tv/upload-video', {
        method: 'POST',
        headers: {
          'Content-Type': mime || 'video/mp4',
        },
        body: workingBlob,
      });
      const ct = resp.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const json = (await resp.json()) as { url?: string; error?: string };
        if (resp.ok && json.url) {
          await cacheVideoBlobForUrl(json.url, workingBlob);
          onProgress?.('uploading', 100);
          return json.url;
        }
        if (resp.status === 415 && json.error) {
          throw new Error(json.error);
        }
      }
    } else if (workingBlob.size <= MAX_TV_VIDEO_BYTES) {
      onProgress?.('uploading', 5);
      const initResp = await fetch('/api/tv/upload-video/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType: mime, totalSize: workingBlob.size }),
      });
      const initCt = initResp.headers.get('content-type') || '';
      if (initResp.ok && initCt.includes('application/json')) {
        const { uploadId } = (await initResp.json()) as { uploadId?: string };
        if (uploadId) {
          let offset = 0;
          let chunkOk = true;
          while (offset < workingBlob.size) {
            const end = Math.min(workingBlob.size, offset + SERVER_CHUNK_SIZE_BYTES);
            const slice = workingBlob.slice(offset, end);
            const chunkResp = await fetch('/api/tv/upload-video/chunk', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'x-upload-id': uploadId,
              },
              body: slice,
            });
            if (!chunkResp.ok) {
              chunkOk = false;
              break;
            }
            offset = end;
            onProgress?.('uploading', Math.min(95, Math.round((offset / workingBlob.size) * 100)));
          }
          if (chunkOk) {
            const doneResp = await fetch('/api/tv/upload-video/complete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ uploadId }),
            });
            const doneCt = doneResp.headers.get('content-type') || '';
            if (doneResp.ok && doneCt.includes('application/json')) {
              const doneJson = (await doneResp.json()) as { url?: string };
              if (doneJson.url) {
                await cacheVideoBlobForUrl(doneJson.url, workingBlob);
                onProgress?.('uploading', 100);
                return doneJson.url;
              }
            }
          }
        }
      }
    }
  } catch (err) {
    if (err instanceof Error && /Unsupported media/i.test(err.message)) {
      throw err;
    }
    // Fall through cleanly to persistent Mirex local IndexedDB storage on static hosts
  }

  // 3) Persistent Mirex IndexedDB storage fallback (supports up to 100 MB on any host — never shows "server unavailable")
  onProgress?.('saving', 90);
  const localUrl = await saveLocalVideoBlob(safeId('vid'), workingBlob);
  onProgress?.('saving', 100);
  return localUrl;
}

export async function extractVideoThumbnail(file: Blob): Promise<string> {
  return new Promise<string>((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'metadata';
      let done = false;
      const finish = (result: string) => {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        resolve(result);
      };
      const timer = window.setTimeout(() => finish(''), 4000);

      vid.onloadeddata = () => {
        try {
          vid.currentTime = Math.min(0.6, (vid.duration || 1) * 0.2);
        } catch {
          // Ignore seek errors
        }
      };

      vid.onseeked = () => {
        try {
          window.clearTimeout(timer);
          const w = vid.videoWidth || 240;
          const h = vid.videoHeight || 426;
          const scale = Math.min(1, 240 / Math.max(w, 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(96, Math.round(w * scale));
          canvas.height = Math.max(96, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            finish(canvas.toDataURL('image/jpeg', 0.55));
            return;
          }
          finish('');
        } catch {
          finish('');
        }
      };

      vid.onerror = () => {
        window.clearTimeout(timer);
        finish('');
      };
      vid.src = url;
    } catch {
      resolve('');
    }
  });
}

export function extractHashtags(caption: string): string[] {
  const matches = caption.match(/#[a-zA-Z0-9_]{2,36}/g) || [];
  const unique = new Set<string>();
  matches.forEach((tag) => unique.add(tag));
  return Array.from(unique).slice(0, 15);
}

interface UseMirexTVProps {
  firebaseUser: User | null;
  currentUid: string;
  userPublic: UserPublic;
  isCloudMode: boolean;
  rewardProfile: RewardProfile | null;
  activePromCrowns: PromCrown[];
  promHistory?: PromHistoryEntry[];
  blockedUids?: string[];
  notify: (msg: string) => void;
}

export function useMirexTV({
  firebaseUser,
  currentUid,
  userPublic,
  isCloudMode,
  rewardProfile,
  activePromCrowns,
  promHistory = [],
  blockedUids = [],
  notify,
}: UseMirexTVProps) {
  const [videos, setVideos] = useState<MirexTVVideo[]>(() =>
    loadLocal<MirexTVVideo[]>(LOCAL_TV_VIDEOS_KEY, [])
  );
  const [follows, setFollows] = useState<MirexTVFollow[]>(() =>
    loadLocal<MirexTVFollow[]>(LOCAL_TV_FOLLOWS_KEY, [])
  );
  const [gifts, setGifts] = useState<MirexTVGift[]>(() =>
    loadLocal<MirexTVGift[]>(LOCAL_TV_GIFTS_KEY, [])
  );
  const [ads, setAds] = useState<MirexTVAd[]>(() =>
    loadLocal<MirexTVAd[]>(LOCAL_TV_ADS_KEY, [])
  );
  const [reports, setReports] = useState<MirexTVReport[]>(() =>
    loadLocal<MirexTVReport[]>(LOCAL_TV_REPORTS_KEY, [])
  );
  const [ownerLedger, setOwnerLedger] = useState<MirexOwnerLedgerEntry[]>(() =>
    loadLocal<MirexOwnerLedgerEntry[]>(LOCAL_TV_LEDGER_KEY, [])
  );
  const [localCommentsMap, setLocalCommentsMap] = useState<Record<string, MirexTVComment[]>>(() =>
    loadLocal<Record<string, MirexTVComment[]>>(LOCAL_TV_COMMENTS_KEY, {})
  );

  const [videosLoading, setVideosLoading] = useState<boolean>(() => {
    const cached = loadLocal<MirexTVVideo[]>(LOCAL_TV_VIDEOS_KEY, []);
    return isCloudMode && cached.length === 0;
  });

  const [tvLimit, setTvLimit] = useState(12);
  const loadMoreVideos = useCallback(() => {
    setTvLimit((prev) => Math.min(120, prev + 9));
  }, []);

  const isOwnerAdmin = useMemo(() => {
    const email = (firebaseUser?.email || '').trim().toLowerCase();
    return email === MIREX_OWNER_EMAIL && Boolean(firebaseUser?.emailVerified || !isCloudMode);
  }, [firebaseUser?.email, firebaseUser?.emailVerified, isCloudMode]);

  // Paginated Firestore real-time listener for Mirex Vibes videos (loads 12 initially, +9 as user scrolls)
  useEffect(() => {
    if (!isCloudMode || !firebaseUser) {
      setVideosLoading(false);
      return;
    }
    setVideosLoading((prev) => prev || videos.length === 0);

    const qVideos = query(collection(db, 'tv_videos'), orderBy('createdAt', 'desc'), limit(tvLimit));
    const unsubVideos = onSnapshot(
      qVideos,
      (snap) => {
        const list: MirexTVVideo[] = snap.docs.map((d) => {
          const v = d.data();
          const dur = Number(v.durationLimitSec || 30);
          return {
            id: String(v.id || d.id),
            creatorId: String(v.creatorId || ''),
            creatorName: String(v.creatorName || 'Creator'),
            creatorPhotoUrl: String(v.creatorPhotoUrl || ''),
            videoUrl: String(v.videoUrl || ''),
            thumbnailUrl: String(v.thumbnailUrl || ''),
            caption: String(v.caption || ''),
            hashtags: Array.isArray(v.hashtags) ? v.hashtags.map(String) : [],
            groupId: String(v.groupId || ''),
            groupTitle: String(v.groupTitle || ''),
            durationLimitSec: dur === 15 || dur === 30 || dur === 60 || dur === 180 ? dur : 30,
            filterCss: String(v.filterCss || 'none'),
            playbackRate: Number(v.playbackRate || 1),
            overlayText: String(v.overlayText || ''),
            overlayColor: String(v.overlayColor || '#FFFFFF'),
            musicTrackId: String(v.musicTrackId || ''),
            musicTitle: String(v.musicTitle || ''),
            musicArtist: String(v.musicArtist || ''),
            musicPreviewUrl: String(v.musicPreviewUrl || ''),
            trimStartSec: Number(v.trimStartSec || 0),
            trimEndSec: Number(v.trimEndSec || 0),
            viewsCount: Number(v.viewsCount || 0),
            likedByIds: Array.isArray(v.likedByIds) ? v.likedByIds.map(String) : [],
            commentsCount: Number(v.commentsCount || 0),
            giftsUgxTotal: Number(v.giftsUgxTotal || 0),
            boostedUntil: Number(v.boostedUntil || 0),
            boostPaymentRef: typeof v.boostPaymentRef === 'string' ? v.boostPaymentRef : '',
            createdAt: toMillis(v.createdAt),
            updatedAt: toMillis(v.updatedAt),
          };
        });
        setVideos(list);
        setVideosLoading(false);
        saveLocal(LOCAL_TV_VIDEOS_KEY, list.slice(0, 24));
      },
      (err) => {
        setVideosLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'tv_videos');
      }
    );

    return () => {
      unsubVideos();
    };
  }, [firebaseUser, isCloudMode, tvLimit]);

  // Firestore real-time listeners for follows, ads, gifts, reports, ledger
  useEffect(() => {
    if (!isCloudMode || !firebaseUser) return;

    const unsubFollows = onSnapshot(
      collection(db, 'tv_follows'),
      (snap) => {
        const list: MirexTVFollow[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            followerUid: String(data.followerUid || ''),
            targetUid: String(data.targetUid || ''),
            createdAt: toMillis(data.createdAt),
          };
        });
        setFollows(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'tv_follows');
      }
    );

    const unsubAds = onSnapshot(
      query(collection(db, 'tv_ads'), orderBy('createdAt', 'desc')),
      (snap) => {
        const list: MirexTVAd[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            title: String(data.title || 'Sponsored'),
            subtitle: String(data.subtitle || ''),
            sponsorName: String(data.sponsorName || 'Partner'),
            mediaType: data.mediaType === 'video' ? 'video' : 'image',
            mediaUrl: String(data.mediaUrl || ''),
            ctaLabel: String(data.ctaLabel || 'Learn More'),
            ctaUrl: String(data.ctaUrl || 'https://'),
            active: Boolean(data.active),
            createdByUid: String(data.createdByUid || ''),
            createdByEmail: String(data.createdByEmail || ''),
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        setAds(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'tv_ads');
      }
    );

    // Gifts listener: admin sees all; regular user sees sent + received
    const giftChunks = { sent: [] as MirexTVGift[], received: [] as MirexTVGift[] };
    const syncMergedGifts = () => {
      const merged = new Map<string, MirexTVGift>();
      [...giftChunks.sent, ...giftChunks.received].forEach((g) => merged.set(g.id, g));
      setGifts(Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt));
    };
    const mapGiftDoc = (d: { id: string; data: () => Record<string, unknown> }): MirexTVGift => {
      const data = d.data();
      const kind = data.giftKind;
      return {
        id: String(data.id || d.id),
        videoId: String(data.videoId || ''),
        senderUid: String(data.senderUid || ''),
        senderName: String(data.senderName || 'Fan'),
        creatorUid: String(data.creatorUid || ''),
        creatorName: String(data.creatorName || 'Creator'),
        giftKind: kind === 'crown' || kind === 'diamond' ? kind : 'rose',
        amountUgx: Number(data.amountUgx || 500),
        creatorShareUgx: Number(data.creatorShareUgx || 400),
        ownerShareUgx: Number(data.ownerShareUgx || 100),
        paymentMethod: data.paymentMethod === 'momo' ? 'momo' : 'wallet',
        paymentRef: String(data.paymentRef || ''),
        createdAt: toMillis(data.createdAt),
      };
    };

    let unsubGiftsA = () => {};
    let unsubGiftsB = () => {};
    if (isOwnerAdmin) {
      unsubGiftsA = onSnapshot(
        query(collection(db, 'tv_gifts'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => setGifts(snap.docs.map((d) => mapGiftDoc(d))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tv_gifts')
      );
    } else {
      unsubGiftsA = onSnapshot(
        query(collection(db, 'tv_gifts'), where('senderUid', '==', firebaseUser.uid)),
        (snap) => {
          giftChunks.sent = snap.docs.map((d) => mapGiftDoc(d));
          syncMergedGifts();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tv_gifts(sent)')
      );
      unsubGiftsB = onSnapshot(
        query(collection(db, 'tv_gifts'), where('creatorUid', '==', firebaseUser.uid)),
        (snap) => {
          giftChunks.received = snap.docs.map((d) => mapGiftDoc(d));
          syncMergedGifts();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tv_gifts(received)')
      );
    }

    const qReports = isOwnerAdmin
      ? query(collection(db, 'tv_reports'), orderBy('createdAt', 'desc'), limit(100))
      : query(collection(db, 'tv_reports'), where('reporterUid', '==', firebaseUser.uid));
    const unsubReports = onSnapshot(
      qReports,
      (snap) => {
        setReports(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              videoId: String(data.videoId || ''),
              reporterUid: String(data.reporterUid || ''),
              creatorUid: String(data.creatorUid || ''),
              reason: String(data.reason || ''),
              createdAt: toMillis(data.createdAt),
            };
          })
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'tv_reports');
      }
    );

    const qLedger = isOwnerAdmin
      ? query(collection(db, 'tv_owner_ledger'), orderBy('createdAt', 'desc'), limit(300))
      : query(collection(db, 'tv_owner_ledger'), where('fromUid', '==', firebaseUser.uid));
    const unsubLedger = onSnapshot(
      qLedger,
      (snap) => {
        setOwnerLedger(
          snap.docs.map((d) => {
            const data = d.data();
            const src = data.source;
            return {
              id: String(data.id || d.id),
              source:
                src === 'video_boost' || src === 'sponsored_ad' ? src : 'gift_commission',
              amountUgx: Number(data.amountUgx || 0),
              description: String(data.description || ''),
              fromUid: String(data.fromUid || ''),
              videoId: String(data.videoId || ''),
              paymentRef: String(data.paymentRef || ''),
              createdAt: toMillis(data.createdAt),
            };
          })
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'tv_owner_ledger');
      }
    );

    return () => {
      unsubFollows();
      unsubAds();
      unsubGiftsA();
      unsubGiftsB();
      unsubReports();
      unsubLedger();
    };
  }, [firebaseUser, isCloudMode, isOwnerAdmin]);

  const followingUidSet = useMemo(() => {
    const set = new Set<string>();
    follows.forEach((f) => {
      if (f.followerUid === currentUid) set.add(f.targetUid);
    });
    return set;
  }, [currentUid, follows]);

  const promCreatorUidSet = useMemo(() => {
    const now = Date.now();
    const set = new Set<string>();
    activePromCrowns.forEach((c) => {
      if (c.expiresAt > now) set.add(c.winnerUid);
    });
    return set;
  }, [activePromCrowns]);

  const pinnedOfficialGroupSet = useMemo(() => new Set(PINNED_OFFICIAL_GROUP_IDS), []);
  const blockedUidSet = useMemo(() => new Set(blockedUids), [blockedUids]);

  // Feed ordering algorithm:
  // 1. Official 7 pinned groups first
  // 2. Boosted videos (24h paid) & Prom King/Queen creators
  // 3. Followed creators
  // 4. Most liked & most viewed
  const rankedVideos = useMemo(() => {
    const now = Date.now();
    return videos
      .filter((v) => !blockedUidSet.has(v.creatorId))
      .slice()
      .sort((a, b) => {
        const aOfficial = pinnedOfficialGroupSet.has(a.groupId) ? 1 : 0;
        const bOfficial = pinnedOfficialGroupSet.has(b.groupId) ? 1 : 0;
        if (aOfficial !== bOfficial) return bOfficial - aOfficial;

        const aBoostOrProm =
          (a.boostedUntil > now ? 2 : 0) + (promCreatorUidSet.has(a.creatorId) ? 1 : 0);
        const bBoostOrProm =
          (b.boostedUntil > now ? 2 : 0) + (promCreatorUidSet.has(b.creatorId) ? 1 : 0);
        if (aBoostOrProm !== bBoostOrProm) return bBoostOrProm - aBoostOrProm;

        const aFollowed = followingUidSet.has(a.creatorId) ? 1 : 0;
        const bFollowed = followingUidSet.has(b.creatorId) ? 1 : 0;
        if (aFollowed !== bFollowed) return bFollowed - aFollowed;

        const aScore = a.likedByIds.length * 3 + a.viewsCount;
        const bScore = b.likedByIds.length * 3 + b.viewsCount;
        if (aScore !== bScore) return bScore - aScore;

        return b.createdAt - a.createdAt;
      });
  }, [
    blockedUidSet,
    followingUidSet,
    pinnedOfficialGroupSet,
    promCreatorUidSet,
    videos,
  ]);

  const activeAds = useMemo(() => ads.filter((a) => a.active), [ads]);

  const getCreatorStats = useCallback(
    (creatorUid: string) => {
      const creatorVideos = videos.filter((v) => v.creatorId === creatorUid);
      const totalViews = creatorVideos.reduce((acc, v) => acc + v.viewsCount, 0);
      const totalLikes = creatorVideos.reduce((acc, v) => acc + v.likedByIds.length, 0);
      const totalGiftsUgx = creatorVideos.reduce((acc, v) => acc + v.giftsUgxTotal, 0);
      const followersCount = follows.filter((f) => f.targetUid === creatorUid).length;

      const crownIds = new Set<string>();
      activePromCrowns.forEach((c) => {
        if (c.winnerUid === creatorUid) crownIds.add(c.id);
      });
      promHistory.forEach((h) => {
        if (h.winnerUid === creatorUid) crownIds.add(h.paymentRef || h.id);
      });
      const activeCrown = activePromCrowns.find(
        (c) => c.winnerUid === creatorUid && c.expiresAt > Date.now()
      );

      return {
        videos: creatorVideos,
        totalViews,
        totalLikes,
        totalGiftsUgx,
        followersCount,
        crownCount: crownIds.size,
        activeCrown: activeCrown || null,
      };
    },
    [activePromCrowns, follows, promHistory, videos]
  );

  const publishVideo = useCallback(
    async (input: {
      mediaBlob: Blob;
      caption: string;
      groupId: string;
      groupTitle: string;
      durationLimitSec: 15 | 30 | 60 | 180;
      filterCss: string;
      playbackRate: number;
      overlayText: string;
      overlayColor: string;
      musicTrackId: string;
      musicTitle: string;
      musicArtist: string;
      musicPreviewUrl: string;
      trimStartSec: number;
      trimEndSec: number;
      onProgress?: (stage: 'compressing' | 'uploading' | 'saving', pct: number) => void;
    }): Promise<MirexTVVideo> => {
      const videoUrl = await uploadTVMediaFile(input.mediaBlob, input.onProgress);
      const thumbnailUrl = await extractVideoThumbnail(input.mediaBlob);
      const videoId = safeId('tv');
      const now = Date.now();
      const hashtags = extractHashtags(input.caption);

      const newVideo: MirexTVVideo = {
        id: videoId,
        creatorId: currentUid,
        creatorName: (userPublic.displayName || 'Mirex Creator').slice(0, 80),
        creatorPhotoUrl: (userPublic.photoUrl || '').slice(0, 300000),
        videoUrl: videoUrl.slice(0, 500000),
        thumbnailUrl: thumbnailUrl.slice(0, 200000),
        caption: input.caption.trim().slice(0, 400),
        hashtags,
        groupId: input.groupId.slice(0, 128),
        groupTitle: input.groupTitle.slice(0, 100),
        durationLimitSec: input.durationLimitSec,
        filterCss: (input.filterCss || 'none').slice(0, 80),
        playbackRate: Math.min(2.5, Math.max(0.5, input.playbackRate || 1)),
        overlayText: input.overlayText.trim().slice(0, 140),
        overlayColor: (input.overlayColor || '#FFFFFF').slice(0, 32),
        musicTrackId: input.musicTrackId.slice(0, 128),
        musicTitle: input.musicTitle.slice(0, 120),
        musicArtist: input.musicArtist.slice(0, 80),
        musicPreviewUrl: input.musicPreviewUrl.slice(0, 400),
        trimStartSec: Math.max(0, Math.min(180, input.trimStartSec || 0)),
        trimEndSec: Math.max(0, Math.min(180, input.trimEndSec || 0)),
        viewsCount: 0,
        likedByIds: [],
        commentsCount: 0,
        giftsUgxTotal: 0,
        boostedUntil: 0,
        boostPaymentRef: '',
        createdAt: now,
        updatedAt: now,
      };

      if (!isCloudMode || !firebaseUser) {
        const next = [newVideo, ...videos];
        setVideos(next);
        saveLocal(LOCAL_TV_VIDEOS_KEY, next);
        notify('Posted to Mirex Vibes!');
        return newVideo;
      }

      try {
        await setDoc(doc(db, 'tv_videos', videoId), {
          ...newVideo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        // Optimistically insert so Video Feed displays it immediately
        setVideos((prev) => (prev.some((v) => v.id === videoId) ? prev : [newVideo, ...prev]));
        notify('Posted to Mirex Vibes!');
        return newVideo;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tv_videos/${videoId}`);
      }
    },
    [currentUid, firebaseUser, isCloudMode, notify, userPublic.displayName, userPublic.photoUrl, videos]
  );

  const incrementView = useCallback(
    async (video: MirexTVVideo) => {
      const storageKey = `mirex_tv_viewed_v1_${currentUid}`;
      const viewedList = loadLocal<string[]>(storageKey, []);
      if (viewedList.includes(video.id)) {
        return;
      }

      const markViewedLocally = () => {
        const cur = loadLocal<string[]>(storageKey, []);
        if (!cur.includes(video.id)) {
          saveLocal(storageKey, [...cur, video.id].slice(-500));
        }
      };

      if (!isCloudMode || !firebaseUser) {
        markViewedLocally();
        setVideos((prev) => {
          const next = prev.map((v) =>
            v.id === video.id ? { ...v, viewsCount: v.viewsCount + 1, updatedAt: Date.now() } : v
          );
          saveLocal(LOCAL_TV_VIDEOS_KEY, next);
          return next;
        });
        return;
      }

      try {
        const videoRef = doc(db, 'tv_videos', video.id);
        const viewRef = doc(db, 'tv_videos', video.id, 'views', firebaseUser.uid);
        await runTransaction(db, async (tx) => {
          const viewSnap = await tx.get(viewRef);
          if (viewSnap.exists()) {
            return;
          }
          const videoSnap = await tx.get(videoRef);
          if (!videoSnap.exists()) {
            return;
          }
          const currentViews = Number(videoSnap.data().viewsCount || 0);
          tx.set(viewRef, {
            uid: firebaseUser.uid,
            videoId: video.id,
            watchedAt: serverTimestamp(),
          });
          tx.update(videoRef, {
            viewsCount: currentViews + 1,
            updatedAt: serverTimestamp(),
          });
        });
        markViewedLocally();
      } catch {
        // Ignore silent view increment race conflicts
      }
    },
    [currentUid, firebaseUser, isCloudMode]
  );

  const toggleLike = useCallback(
    async (video: MirexTVVideo) => {
      const already = video.likedByIds.includes(currentUid);
      const nextLikes = already
        ? video.likedByIds.filter((id) => id !== currentUid)
        : [...video.likedByIds, currentUid];

      if (!isCloudMode || !firebaseUser) {
        setVideos((prev) => {
          const next = prev.map((v) =>
            v.id === video.id ? { ...v, likedByIds: nextLikes, updatedAt: Date.now() } : v
          );
          saveLocal(LOCAL_TV_VIDEOS_KEY, next);
          return next;
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'tv_videos', video.id), {
          likedByIds: nextLikes,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tv_videos/${video.id}`);
      }
    },
    [currentUid, firebaseUser, isCloudMode]
  );

  const subscribeComments = useCallback(
    (videoId: string, onChange: (items: MirexTVComment[]) => void): (() => void) => {
      if (!isCloudMode || !firebaseUser) {
        onChange((localCommentsMap[videoId] || []).slice().sort((a, b) => b.createdAt - a.createdAt));
        return () => {};
      }
      const qComments = query(
        collection(db, 'tv_videos', videoId, 'comments'),
        orderBy('createdAt', 'desc'),
        limit(100)
      );
      return onSnapshot(
        qComments,
        (snap) => {
          onChange(
            snap.docs.map((d) => {
              const data = d.data();
              return {
                id: String(data.id || d.id),
                videoId: String(data.videoId || videoId),
                authorId: String(data.authorId || ''),
                authorName: String(data.authorName || 'User'),
                authorPhotoUrl: String(data.authorPhotoUrl || ''),
                text: String(data.text || ''),
                createdAt: toMillis(data.createdAt),
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `tv_videos/${videoId}/comments`);
        }
      );
    },
    [firebaseUser, isCloudMode, localCommentsMap]
  );

  const addComment = useCallback(
    async (video: MirexTVVideo, text: string) => {
      const clean = text.trim().slice(0, 500);
      if (!clean) return;
      const commentId = safeId('tvc');
      const entry: MirexTVComment = {
        id: commentId,
        videoId: video.id,
        authorId: currentUid,
        authorName: (userPublic.displayName || 'Mirex User').slice(0, 80),
        authorPhotoUrl: (userPublic.photoUrl || '').slice(0, 300000),
        text: clean,
        createdAt: Date.now(),
      };

      if (!isCloudMode || !firebaseUser) {
        const prevList = localCommentsMap[video.id] || [];
        const nextMap = { ...localCommentsMap, [video.id]: [entry, ...prevList] };
        setLocalCommentsMap(nextMap);
        saveLocal(LOCAL_TV_COMMENTS_KEY, nextMap);
        setVideos((prev) => {
          const next = prev.map((v) =>
            v.id === video.id
              ? { ...v, commentsCount: v.commentsCount + 1, updatedAt: Date.now() }
              : v
          );
          saveLocal(LOCAL_TV_VIDEOS_KEY, next);
          return next;
        });
        return;
      }

      try {
        await setDoc(doc(db, 'tv_videos', video.id, 'comments', commentId), {
          ...entry,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'tv_videos', video.id), {
          commentsCount: video.commentsCount + 1,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tv_videos/${video.id}/comments/${commentId}`);
      }
    },
    [
      currentUid,
      firebaseUser,
      isCloudMode,
      localCommentsMap,
      userPublic.displayName,
      userPublic.photoUrl,
    ]
  );

  const toggleFollow = useCallback(
    async (targetUid: string, targetName: string) => {
      if (!targetUid || targetUid === currentUid) return;
      const followId = `${currentUid}_${targetUid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
      const isFollowing = followingUidSet.has(targetUid);

      if (!isCloudMode || !firebaseUser) {
        const next = isFollowing
          ? follows.filter((f) => !(f.followerUid === currentUid && f.targetUid === targetUid))
          : [
              ...follows,
              {
                id: followId,
                followerUid: currentUid,
                targetUid,
                createdAt: Date.now(),
              },
            ];
        setFollows(next);
        saveLocal(LOCAL_TV_FOLLOWS_KEY, next);
        notify(isFollowing ? `Unfollowed ${targetName}` : `Following ${targetName}`);
        return;
      }

      try {
        if (isFollowing) {
          await deleteDoc(doc(db, 'tv_follows', followId));
          notify(`Unfollowed ${targetName}`);
        } else {
          await setDoc(doc(db, 'tv_follows', followId), {
            id: followId,
            followerUid: currentUid,
            targetUid,
            createdAt: serverTimestamp(),
          });
          notify(`Following ${targetName}`);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tv_follows/${followId}`);
      }
    },
    [currentUid, firebaseUser, followingUidSet, follows, isCloudMode, notify]
  );

  const sendCreatorGift = useCallback(
    async (params: {
      video: MirexTVVideo;
      giftKind: MirexTVGiftKind;
      paymentMethod: 'wallet' | 'momo';
      paymentRef?: string;
      transactionId?: string;
      gateway?: PaymentGatewayId;
      provider?: MoMoProvider;
    }): Promise<boolean> => {
      const tier = TV_GIFT_CATALOG.find((g) => g.kind === params.giftKind);
      if (!tier) return false;

      if (!isCloudMode || !firebaseUser) {
        notify('Sign in to send real UGX gifts to creators!');
        return false;
      }

      const amountUgx = tier.amountUgx;
      const creatorShareUgx = tier.creatorShareUgx;
      const ownerShareUgx = tier.ownerShareUgx;

      if (params.paymentMethod === 'wallet') {
        if (!rewardProfile || rewardProfile.balanceUgx < amountUgx) {
          notify(
            `You need ${amountUgx.toLocaleString()} UGX in your Mirex Wallet or pay with MTN/Airtel MoMo.`
          );
          return false;
        }
      } else if (!params.paymentRef || params.paymentRef.length < 6) {
        notify('Verified Mobile Money payment reference required.');
        return false;
      }

      const giftId = safeId('tvg');
      const ledgerEntryId = safeId('ownl');
      const refStr = (params.paymentRef || giftId).trim().slice(0, 128);

      try {
        if (params.paymentMethod === 'wallet' && rewardProfile) {
          await updateDoc(doc(db, 'rewards_profiles', firebaseUser.uid), {
            balanceUgx: rewardProfile.balanceUgx - amountUgx,
            updatedAt: serverTimestamp(),
          });
          const txOut = safeId('tx');
          await setDoc(doc(db, 'rewards_ledger', txOut), {
            id: txOut,
            uid: firebaseUser.uid,
            type: 'tv_gift_sent',
            amountUgx: -amountUgx,
            description: `Sent ${tier.emoji} ${tier.label} (${amountUgx.toLocaleString()} UGX) to ${params.video.creatorName}`,
            relatedUid: params.video.creatorId,
            createdAt: serverTimestamp(),
          });
        }

        // Credit Creator 80% share in rewards_profiles if they have a wallet & aren't self
        if (params.video.creatorId && params.video.creatorId !== firebaseUser.uid) {
          const recRef = doc(db, 'rewards_profiles', params.video.creatorId);
          const recSnap = await getDoc(recRef);
          if (recSnap.exists()) {
            const rd = recSnap.data();
            await updateDoc(recRef, {
              balanceUgx: Number(rd.balanceUgx || 0) + creatorShareUgx,
              totalEarnedUgx: Number(rd.totalEarnedUgx || 0) + creatorShareUgx,
              updatedAt: serverTimestamp(),
            });
            const txIn = safeId('tx');
            await setDoc(doc(db, 'rewards_ledger', txIn), {
              id: txIn,
              uid: params.video.creatorId,
              type: 'tv_gift_received',
              amountUgx: creatorShareUgx,
              description: `Received 80% (${creatorShareUgx.toLocaleString()} UGX) from ${tier.emoji} ${tier.label} gift`,
              relatedUid: firebaseUser.uid,
              createdAt: serverTimestamp(),
            });
          }
        }

        const batch = writeBatch(db);
        if (params.paymentMethod === 'momo') {
          batch.set(doc(db, 'payment_transactions', refStr), {
            id: refStr,
            uid: firebaseUser.uid,
            referenceId: refStr,
            transactionId: (params.transactionId || refStr).slice(0, 128),
            gateway: params.gateway || 'flutterwave',
            provider: params.provider || 'mtn',
            amountUgx,
            currency: 'UGX',
            targetType: 'tv_gift',
            targetId: params.video.id,
            status: 'verified',
            createdAt: serverTimestamp(),
          });
        }

        batch.set(doc(db, 'tv_gifts', giftId), {
          id: giftId,
          videoId: params.video.id,
          senderUid: firebaseUser.uid,
          senderName: (userPublic.displayName || 'Fan').slice(0, 80),
          creatorUid: params.video.creatorId,
          creatorName: params.video.creatorName.slice(0, 80),
          giftKind: tier.kind,
          amountUgx,
          creatorShareUgx,
          ownerShareUgx,
          paymentMethod: params.paymentMethod,
          paymentRef: refStr,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'tv_videos', params.video.id), {
          giftsUgxTotal: params.video.giftsUgxTotal + amountUgx,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'tv_owner_ledger', ledgerEntryId), {
          id: ledgerEntryId,
          source: 'gift_commission',
          amountUgx: ownerShareUgx,
          description: `20% commission on ${tier.label} gift (${amountUgx.toLocaleString()} UGX)`,
          fromUid: firebaseUser.uid,
          videoId: params.video.id,
          paymentRef: refStr,
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        notify(
          `Sent ${tier.emoji} ${tier.label}! Creator earned ${creatorShareUgx.toLocaleString()} UGX.`
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tv_gifts/${giftId}`);
      }
    },
    [firebaseUser, isCloudMode, notify, rewardProfile, userPublic.displayName]
  );

  const boostVideo = useCallback(
    async (params: {
      video: MirexTVVideo;
      paymentMethod: 'wallet' | 'momo';
      paymentRef?: string;
      transactionId?: string;
      gateway?: PaymentGatewayId;
      provider?: MoMoProvider;
    }): Promise<boolean> => {
      if (!isCloudMode || !firebaseUser) {
        notify('Sign in to boost videos for 24 hours!');
        return false;
      }
      if (params.paymentMethod === 'wallet') {
        if (!rewardProfile || rewardProfile.balanceUgx < TV_BOOST_PRICE_UGX) {
          notify('You need 10,000 UGX in your Mirex Wallet or pay with MTN/Airtel MoMo.');
          return false;
        }
      } else if (!params.paymentRef || params.paymentRef.length < 6) {
        notify('Verified Mobile Money payment reference required.');
        return false;
      }

      const boostRef = (params.paymentRef || safeId('bst')).trim().slice(0, 128);
      const ledgerId = safeId('ownl');
      const nextBoostedUntil =
        Math.max(Date.now(), params.video.boostedUntil || 0) + TV_BOOST_DURATION_MS;

      try {
        if (params.paymentMethod === 'wallet' && rewardProfile) {
          await updateDoc(doc(db, 'rewards_profiles', firebaseUser.uid), {
            balanceUgx: rewardProfile.balanceUgx - TV_BOOST_PRICE_UGX,
            updatedAt: serverTimestamp(),
          });
          const txId = safeId('tx');
          await setDoc(doc(db, 'rewards_ledger', txId), {
            id: txId,
            uid: firebaseUser.uid,
            type: 'video_boost',
            amountUgx: -TV_BOOST_PRICE_UGX,
            description: `24h Video Boost (${params.video.caption.slice(0, 40) || 'Mirex Vibes'})`,
            relatedUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        }

        const batch = writeBatch(db);
        if (params.paymentMethod === 'momo') {
          batch.set(doc(db, 'payment_transactions', boostRef), {
            id: boostRef,
            uid: firebaseUser.uid,
            referenceId: boostRef,
            transactionId: (params.transactionId || boostRef).slice(0, 128),
            gateway: params.gateway || 'flutterwave',
            provider: params.provider || 'mtn',
            amountUgx: TV_BOOST_PRICE_UGX,
            currency: 'UGX',
            targetType: 'tv_boost',
            targetId: params.video.id,
            status: 'verified',
            createdAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'tv_videos', params.video.id), {
          boostedUntil: nextBoostedUntil,
          boostPaymentRef: boostRef,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'tv_owner_ledger', ledgerId), {
          id: ledgerId,
          source: 'video_boost',
          amountUgx: TV_BOOST_PRICE_UGX,
          description: `24h Paid Video Boost from ${userPublic.displayName}`,
          fromUid: firebaseUser.uid,
          videoId: params.video.id,
          paymentRef: boostRef,
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        notify('Video boosted to the top of Mirex Vibes for 24 hours!');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tv_videos/${params.video.id}`);
      }
    },
    [firebaseUser, isCloudMode, notify, rewardProfile, userPublic.displayName]
  );

  const reportVideo = useCallback(
    async (video: MirexTVVideo, reason: string) => {
      if (video.creatorId === currentUid) return;
      const reportId = safeId('tvrep');
      const cleanReason = (reason.trim() || 'Inappropriate content').slice(0, 300);

      if (!isCloudMode || !firebaseUser) {
        const next = [
          {
            id: reportId,
            videoId: video.id,
            reporterUid: currentUid,
            creatorUid: video.creatorId,
            reason: cleanReason,
            createdAt: Date.now(),
          },
          ...reports,
        ];
        setReports(next);
        saveLocal(LOCAL_TV_REPORTS_KEY, next);
        notify('Report submitted for safety review.');
        return;
      }

      try {
        await setDoc(doc(db, 'tv_reports', reportId), {
          id: reportId,
          videoId: video.id,
          reporterUid: firebaseUser.uid,
          creatorUid: video.creatorId,
          reason: cleanReason,
          createdAt: serverTimestamp(),
        });
        notify('Report submitted to Mirex Safety Team.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tv_reports/${reportId}`);
      }
    },
    [currentUid, firebaseUser, isCloudMode, notify, reports]
  );

  const deleteVideo = useCallback(
    async (video: MirexTVVideo) => {
      if (!isCloudMode || !firebaseUser) {
        const next = videos.filter((v) => v.id !== video.id);
        setVideos(next);
        saveLocal(LOCAL_TV_VIDEOS_KEY, next);
        notify('Video deleted.');
        return;
      }
      try {
        await deleteDoc(doc(db, 'tv_videos', video.id));
        notify('Video deleted from Mirex Vibes.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tv_videos/${video.id}`);
      }
    },
    [firebaseUser, isCloudMode, notify, videos]
  );

  // Owner Admin Sponsored Ad actions (mirexapp2@gmail.com only)
  const createSponsoredAd = useCallback(
    async (input: {
      title: string;
      subtitle: string;
      sponsorName: string;
      mediaType: 'image' | 'video';
      mediaFile: File;
      ctaLabel: string;
      ctaUrl: string;
    }) => {
      if (!isOwnerAdmin) {
        notify('Only Mirex Owner (Mukisa Samuel) can manage Sponsored Ads.');
        return;
      }
      let mediaUrl = '';
      if (input.mediaType === 'image') {
        mediaUrl = await compressImageFile(input.mediaFile, 900, 0.8);
      } else {
        mediaUrl = await uploadTVMediaFile(input.mediaFile);
      }
      const adId = safeId('tvad');
      const now = Date.now();
      const newAd: MirexTVAd = {
        id: adId,
        title: input.title.trim().slice(0, 100),
        subtitle: input.subtitle.trim().slice(0, 240),
        sponsorName: input.sponsorName.trim().slice(0, 80),
        mediaType: input.mediaType,
        mediaUrl: mediaUrl.slice(0, 500000),
        ctaLabel: (input.ctaLabel.trim() || 'Learn More').slice(0, 40),
        ctaUrl: input.ctaUrl.trim().slice(0, 300),
        active: true,
        createdByUid: currentUid,
        createdByEmail: firebaseUser?.email || MIREX_OWNER_EMAIL,
        createdAt: now,
        updatedAt: now,
      };

      if (!isCloudMode || !firebaseUser) {
        const next = [newAd, ...ads];
        setAds(next);
        saveLocal(LOCAL_TV_ADS_KEY, next);
        notify('Sponsored Ad published!');
        return;
      }

      try {
        await setDoc(doc(db, 'tv_ads', adId), {
          ...newAd,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify('Sponsored Ad published!');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tv_ads/${adId}`);
      }
    },
    [ads, currentUid, firebaseUser, isCloudMode, isOwnerAdmin, notify]
  );

  const toggleAdActive = useCallback(
    async (ad: MirexTVAd) => {
      if (!isOwnerAdmin) return;
      if (!isCloudMode || !firebaseUser) {
        const next = ads.map((a) =>
          a.id === ad.id ? { ...a, active: !a.active, updatedAt: Date.now() } : a
        );
        setAds(next);
        saveLocal(LOCAL_TV_ADS_KEY, next);
        return;
      }
      try {
        await updateDoc(doc(db, 'tv_ads', ad.id), {
          active: !ad.active,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tv_ads/${ad.id}`);
      }
    },
    [ads, firebaseUser, isCloudMode, isOwnerAdmin]
  );

  const deleteAd = useCallback(
    async (adId: string) => {
      if (!isOwnerAdmin) return;
      if (!isCloudMode || !firebaseUser) {
        const next = ads.filter((a) => a.id !== adId);
        setAds(next);
        saveLocal(LOCAL_TV_ADS_KEY, next);
        return;
      }
      try {
        await deleteDoc(doc(db, 'tv_ads', adId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tv_ads/${adId}`);
      }
    },
    [ads, firebaseUser, isCloudMode, isOwnerAdmin]
  );

  const ownerRevenueSummary = useMemo(() => {
    const giftCommissionsUgx = ownerLedger
      .filter((e) => e.source === 'gift_commission')
      .reduce((acc, e) => acc + e.amountUgx, 0);
    const boostRevenueUgx = ownerLedger
      .filter((e) => e.source === 'video_boost')
      .reduce((acc, e) => acc + e.amountUgx, 0);
    const totalOwnerUgx = giftCommissionsUgx + boostRevenueUgx;
    return {
      totalOwnerUgx,
      giftCommissionsUgx,
      boostRevenueUgx,
      ledgerCount: ownerLedger.length,
    };
  }, [ownerLedger]);

  return {
    videos: rankedVideos,
    allVideos: videos,
    videosLoading,
    loadMoreVideos,
    follows,
    followingUidSet,
    gifts,
    ads,
    activeAds,
    reports,
    ownerLedger,
    ownerRevenueSummary,
    isOwnerAdmin,
    promCreatorUidSet,
    getCreatorStats,
    publishVideo,
    incrementView,
    toggleLike,
    subscribeComments,
    addComment,
    toggleFollow,
    sendCreatorGift,
    boostVideo,
    reportVideo,
    deleteVideo,
    createSponsoredAd,
    toggleAdActive,
    deleteAd,
  };
}
