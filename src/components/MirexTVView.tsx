import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Crown,
  ExternalLink,
  Eye,
  Film,
  Flag,
  Flame,
  Gift,
  Heart,
  Loader2,
  MessageCircle,
  MoreVertical,
  Music,
  Pause,
  Play,
  Plus,
  Send,
  Share2,
  ShieldAlert,
  ShieldBan,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import type {
  Conversation,
  DiscoverableGroup,
  MirexOwnerLedgerEntry,
  MirexTVAd,
  MirexTVComment,
  MirexTVGiftKind,
  MirexTVReport,
  MirexTVVideo,
  RewardProfile,
  UserPublic,
} from '../types/mirex';
import {
  MIREX_OWNER_NAME,
  TV_BOOST_PRICE_UGX,
  TV_GIFT_CATALOG,
} from '../hooks/useMirexTV';
import { Avatar } from './Avatar';
import { VideoUploadModal } from './VideoUploadModal';
import { ShareToMirexModal } from './ShareToMirexModal';
import { BUILTIN_MUSIC_CATALOG, type BuiltinMusicTrack } from '../data/ugandanMusicFallback';
import {
  getAdaptiveVideoSrc,
  resolveAdaptiveQuality,
  useNetworkConnectionState,
  useResolvedMediaState,
  warmVideoCache,
  type ResolvedQualityTier,
  type VideoQualityMode,
} from '../lib/videoMedia';
import {
  checkMomoPaymentStatus,
  clearPendingMomoCheckout,
  initiateMomoPayment,
  type MoMoProvider,
  type PaymentGatewayId,
  type VerifiedMomoPaymentReceipt,
} from '../lib/paymentApi';

type FeedSlideItem =
  | { kind: 'video'; id: string; video: MirexTVVideo }
  | { kind: 'ad'; id: string; ad: MirexTVAd };

interface MirexTVViewProps {
  currentUid: string;
  userPublic: UserPublic;
  isCloudMode: boolean;
  videos: MirexTVVideo[];
  followingUidSet: Set<string>;
  activeAds: MirexTVAd[];
  allAds: MirexTVAd[];
  reports: MirexTVReport[];
  ownerLedger: MirexOwnerLedgerEntry[];
  ownerRevenueSummary: {
    totalOwnerUgx: number;
    giftCommissionsUgx: number;
    boostRevenueUgx: number;
    ledgerCount: number;
  };
  isOwnerAdmin: boolean;
  promCreatorUidSet: Set<string>;
  rewardProfile: RewardProfile | null;
  officialGroups: DiscoverableGroup[];
  communityGroups: DiscoverableGroup[];
  conversations: Conversation[];
  initialVideoId?: string | null;
  pendingUploadFile?: File | null;
  pendingUploadCaption?: string;
  isVisible?: boolean;
  isLoadingFeed?: boolean;
  onClearPendingUpload?: () => void;
  onLoadMoreVideos?: () => void;
  getCreatorStats: (creatorUid: string) => {
    videos: MirexTVVideo[];
    totalViews: number;
    totalLikes: number;
    totalGiftsUgx: number;
    followersCount: number;
    crownCount: number;
    activeCrown: { role: 'king' | 'queen'; conversationTitle: string } | null;
  };
  onExitMirexTV: () => void;
  onPublishVideo: (input: {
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
  }) => Promise<MirexTVVideo>;
  onAlsoPostStatus: (input: {
    type: 'image' | 'text';
    mediaUrl?: string;
    caption: string;
    bgColor?: string;
  }) => Promise<void>;
  onIncrementView: (video: MirexTVVideo) => Promise<void>;
  onToggleLike: (video: MirexTVVideo) => Promise<void>;
  onSubscribeComments: (videoId: string, cb: (items: MirexTVComment[]) => void) => () => void;
  onAddComment: (video: MirexTVVideo, text: string) => Promise<void>;
  onToggleFollow: (targetUid: string, targetName: string) => Promise<void>;
  onSendGift: (params: {
    video: MirexTVVideo;
    giftKind: MirexTVGiftKind;
    paymentMethod: 'wallet' | 'momo';
    paymentRef?: string;
    transactionId?: string;
    gateway?: PaymentGatewayId;
    provider?: MoMoProvider;
  }) => Promise<boolean>;
  onBoostVideo: (params: {
    video: MirexTVVideo;
    paymentMethod: 'wallet' | 'momo';
    paymentRef?: string;
    transactionId?: string;
    gateway?: PaymentGatewayId;
    provider?: MoMoProvider;
  }) => Promise<boolean>;
  onReportVideo: (video: MirexTVVideo, reason: string) => Promise<void>;
  onDeleteVideo: (video: MirexTVVideo) => Promise<void>;
  onBlockUser: (uid: string, name: string) => void;
  onCreateAd: (input: {
    title: string;
    subtitle: string;
    sponsorName: string;
    mediaType: 'image' | 'video';
    mediaFile: File;
    ctaLabel: string;
    ctaUrl: string;
  }) => Promise<void>;
  onToggleAdActive: (ad: MirexTVAd) => Promise<void>;
  onDeleteAd: (adId: string) => Promise<void>;
  onSendToGroup: (groupOrConvId: string, text: string, mediaUrl?: string) => Promise<void>;
  onSendToDirectChat: (convId: string, text: string, mediaUrl?: string) => Promise<void>;
  onRequireSignIn: () => void;
  onNotify: (msg: string) => void;
}

function safeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, '')}`;
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function safePlayVideo(el: HTMLVideoElement, wantMuted: boolean): void {
  el.muted = wantMuted;
  const attempt = el.play();
  if (attempt && typeof attempt.catch === 'function') {
    attempt.catch(() => {
      el.muted = true;
      void el.play().catch(() => {});
    });
  }
}

type VideoLoadStatus = 'loading' | 'ready' | 'buffering' | 'error';

function ResolvedVideo({
  rawSrc,
  posterUrl,
  filterCss,
  qualityTier = '360p',
  videoRef,
  shouldPlay = false,
  wantMuted = true,
  playbackRate = 1,
  onReadyToPlay,
  onLoadStatusChange,
  onBufferingStall,
  onLoadedData,
  onCanPlay,
  onError,
  onWaiting,
  onStalled,
  onPlaying,
  ...rest
}: React.VideoHTMLAttributes<HTMLVideoElement> & {
  rawSrc: string;
  posterUrl?: string;
  filterCss?: string;
  qualityTier?: ResolvedQualityTier;
  videoRef?: (el: HTMLVideoElement | null) => void;
  shouldPlay?: boolean;
  wantMuted?: boolean;
  playbackRate?: number;
  onReadyToPlay?: (el: HTMLVideoElement) => void;
  onLoadStatusChange?: (status: VideoLoadStatus) => void;
  onBufferingStall?: () => void;
}) {
  const adaptiveSrc = useMemo(
    () => getAdaptiveVideoSrc(rawSrc, qualityTier),
    [qualityTier, rawSrc]
  );
  const { src, resolving, unresolvable } = useResolvedMediaState(adaptiveSrc);
  const localElRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<VideoLoadStatus>(() =>
    !rawSrc ? 'error' : 'loading'
  );
  const statusRef = useRef<VideoLoadStatus>(status);

  const reportStatus = useCallback(
    (next: VideoLoadStatus) => {
      if (statusRef.current === next) return;
      statusRef.current = next;
      setStatus(next);
      onLoadStatusChange?.(next);
    },
    [onLoadStatusChange]
  );

  useEffect(() => {
    if (unresolvable || (!resolving && !src)) {
      reportStatus('error');
    } else if (statusRef.current === 'error' && src) {
      reportStatus('loading');
    }
  }, [reportStatus, resolving, src, unresolvable]);

  // If video buffers > 2.2s while playing, step down adaptive quality immediately before failing > 7s
  useEffect(() => {
    if (!shouldPlay || status === 'ready' || status === 'error') return;
    const stepDownTimer = window.setTimeout(() => {
      const el = localElRef.current;
      if (el && el.readyState < 3) {
        onBufferingStall?.();
      }
    }, 2200);
    const failTimer = window.setTimeout(() => {
      const el = localElRef.current;
      if (!el || el.readyState < 2) {
        reportStatus('error');
      }
    }, 7500);
    return () => {
      window.clearTimeout(stepDownTimer);
      window.clearTimeout(failTimer);
    };
  }, [onBufferingStall, reportStatus, shouldPlay, status]);

  const attachRef = useCallback(
    (el: HTMLVideoElement | null) => {
      localElRef.current = el;
      if (el) {
        el.muted = wantMuted;
      }
      videoRef?.(el);
    },
    [videoRef, wantMuted]
  );

  useEffect(() => {
    const el = localElRef.current;
    if (!el || !src) return;
    el.muted = wantMuted;
    if (!shouldPlay) return;
    el.playbackRate = playbackRate || 1;
    safePlayVideo(el, wantMuted);
  }, [playbackRate, shouldPlay, src, wantMuted]);

  return (
    <div className="relative w-full h-full bg-[#090B0E] flex items-center justify-center overflow-hidden">
      <video
        ref={attachRef}
        src={src || undefined}
        autoPlay={shouldPlay}
        muted={wantMuted}
        loop
        playsInline
        preload={rest.preload || 'auto'}
        onLoadedData={(e) => {
          reportStatus('ready');
          onLoadedData?.(e);
          if (shouldPlay) {
            onReadyToPlay?.(e.currentTarget);
            safePlayVideo(e.currentTarget, wantMuted);
          }
        }}
        onCanPlay={(e) => {
          reportStatus('ready');
          onCanPlay?.(e);
          if (shouldPlay && e.currentTarget.paused) {
            onReadyToPlay?.(e.currentTarget);
            safePlayVideo(e.currentTarget, wantMuted);
          }
        }}
        onPlaying={(e) => {
          reportStatus('ready');
          onPlaying?.(e);
        }}
        onWaiting={(e) => {
          if (statusRef.current !== 'error') {
            reportStatus('buffering');
          }
          onBufferingStall?.();
          onWaiting?.(e);
        }}
        onStalled={(e) => {
          onBufferingStall?.();
          onStalled?.(e);
        }}
        onError={(e) => {
          reportStatus('error');
          onError?.(e);
        }}
        {...rest}
      />

      {status !== 'ready' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/75 z-10 gap-2.5 px-6 text-center">
          {posterUrl && status !== 'error' && (
            <img
              src={posterUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-35 blur-xs"
              style={filterCss ? { filter: filterCss } : undefined}
            />
          )}
          <div className="relative z-10 flex flex-col items-center gap-2">
            <Loader2 className="w-9 h-9 text-[#25D366] animate-spin" />
            <span className="text-xs font-bold text-white/90 drop-shadow">
              {status === 'error'
                ? 'Skipping unavailable video...'
                : status === 'buffering'
                  ? `Adapting to ${qualityTier} for smooth play...`
                  : `Loading ${qualityTier}...`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function VideoProgressBar({
  currentTime,
  duration,
  trimStartSec,
  trimEndSec,
  onSeek,
}: {
  currentTime: number;
  duration: number;
  trimStartSec: number;
  trimEndSec: number;
  onSeek: (targetSec: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPct, setDragPct] = useState<number | null>(null);

  const startSec = trimStartSec > 0 ? trimStartSec : 0;
  const endSec =
    trimEndSec > startSec && (duration <= 0 || trimEndSec <= duration)
      ? trimEndSec
      : duration > startSec
        ? duration
        : 0;
  const span = Math.max(0.1, endSec - startSec);
  const livePct =
    endSec > startSec
      ? Math.max(0, Math.min(100, ((currentTime - startSec) / span) * 100))
      : 0;
  const pct = dragging && dragPct !== null ? dragPct : livePct;
  const previewSec = startSec + (pct / 100) * span;

  const computePctFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  };

  const commitPct = (nextPct: number) => {
    if (endSec <= startSec) return;
    const target = startSec + (nextPct / 100) * span;
    onSeek(target);
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Video playback progress"
      aria-valuemin={0}
      aria-valuemax={Math.round(span)}
      aria-valuenow={Math.round(Math.max(0, previewSec - startSec))}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        const nextPct = computePctFromClientX(e.clientX);
        setDragging(true);
        setDragPct(nextPct);
        commitPct(nextPct);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        const nextPct = computePctFromClientX(e.clientX);
        setDragPct(nextPct);
        commitPct(nextPct);
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        const nextPct = computePctFromClientX(e.clientX);
        commitPct(nextPct);
        setDragging(false);
        setDragPct(null);
      }}
      onPointerCancel={() => {
        setDragging(false);
        setDragPct(null);
      }}
      className="absolute bottom-[85px] lg:bottom-0 inset-x-0 z-30 h-7 flex items-end cursor-pointer touch-none group select-none"
    >
      {dragging && endSec > startSec && (
        <div
          style={{ left: `${Math.max(8, Math.min(92, pct))}%` }}
          className="absolute bottom-5 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/85 border border-white/20 text-[11px] font-extrabold text-white tabular-nums shadow-lg pointer-events-none whitespace-nowrap"
        >
          {formatSeconds(previewSec - startSec)} / {formatSeconds(span)}
        </div>
      )}
      <div className="w-full relative bg-white/25 overflow-visible transition-all duration-150 h-[3px] group-hover:h-[5px]">
        <div
          style={{ width: `${pct}%` }}
          className={`h-full relative transition-[height] ${
            dragging ? 'bg-[#25D366]' : 'bg-white group-hover:bg-[#25D366]'
          }`}
        >
          <span
            className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(37,211,102,0.85)] transition-transform ${
              dragging ? 'w-3.5 h-3.5 scale-110' : 'w-2.5 h-2.5 scale-90 group-hover:scale-110'
            }`}
          />
        </div>
      </div>
    </div>
  );
}

export function MirexTVView({
  currentUid,
  userPublic,
  isCloudMode,
  videos,
  followingUidSet,
  activeAds,
  allAds,
  reports,
  ownerLedger,
  ownerRevenueSummary,
  isOwnerAdmin,
  promCreatorUidSet,
  rewardProfile,
  officialGroups,
  communityGroups,
  conversations,
  initialVideoId,
  pendingUploadFile,
  pendingUploadCaption,
  isVisible = true,
  isLoadingFeed = false,
  onClearPendingUpload,
  onLoadMoreVideos,
  getCreatorStats,
  onExitMirexTV,
  onPublishVideo,
  onAlsoPostStatus,
  onIncrementView,
  onToggleLike,
  onSubscribeComments,
  onAddComment,
  onToggleFollow,
  onSendGift,
  onBoostVideo,
  onReportVideo,
  onDeleteVideo,
  onBlockUser,
  onCreateAd,
  onToggleAdActive,
  onDeleteAd,
  onSendToGroup,
  onSendToDirectChat,
  onRequireSignIn,
  onNotify,
}: MirexTVViewProps) {
  const [feedMode, setFeedMode] = useState<'foryou' | 'following'>('foryou');
  const [hashtagFilter, setHashtagFilter] = useState<string>('');
  const [soundFilter, setSoundFilter] = useState<{ id: string; title: string } | null>(null);
  const [trendingSoundsOpen, setTrendingSoundsOpen] = useState(false);
  const [presetMusicTrack, setPresetMusicTrack] = useState<BuiltinMusicTrack | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  // Adaptive network quality: low quality first (360p/240p), 720p HD only on WiFi, step down on stall
  const netState = useNetworkConnectionState();
  const [qualityMode, setQualityMode] = useState<VideoQualityMode>('auto');
  const [stallCount, setStallCount] = useState(0);
  const [initialLowStart, setInitialLowStart] = useState(true);

  useEffect(() => {
    if (!isVisible) return;
    setInitialLowStart(true);
    const t = window.setTimeout(() => setInitialLowStart(false), 3500);
    return () => window.clearTimeout(t);
  }, [isVisible]);

  const activeQualityTier = useMemo(
    () => resolveAdaptiveQuality(qualityMode, stallCount, netState, initialLowStart),
    [initialLowStart, netState, qualityMode, stallCount]
  );

  const cycleQualityMode = () => {
    setStallCount(0);
    setQualityMode((cur) =>
      cur === 'auto' ? '240p' : cur === '240p' ? '360p' : cur === '360p' ? '720p' : 'auto'
    );
  };

  // Start muted before first tap so browsers always allow immediate autoplay, then unlock sound on first tap
  const [soundUnlocked, setSoundUnlocked] = useState(false);
  const [userMuted, setUserMuted] = useState(false);
  const isMuted = !soundUnlocked || userMuted;
  const [pausedByTapId, setPausedByTapId] = useState<string | null>(null);
  const [failedSlideIds, setFailedSlideIds] = useState<Set<string>>(() => new Set());
  const [likedAnimVideoId, setLikedAnimVideoId] = useState<string | null>(null);
  const [progressBySlideId, setProgressBySlideId] = useState<
    Record<string, { currentTime: number; duration: number }>
  >({});

  const [uploadOpen, setUploadOpen] = useState(false);
  const [commentsVideo, setCommentsVideo] = useState<MirexTVVideo | null>(null);
  const [commentsList, setCommentsList] = useState<MirexTVComment[]>([]);
  const [commentText, setCommentText] = useState('');

  const [shareVideo, setShareVideo] = useState<MirexTVVideo | null>(null);
  const [giftModalVideo, setGiftModalVideo] = useState<MirexTVVideo | null>(null);
  const [boostModalVideo, setBoostModalVideo] = useState<MirexTVVideo | null>(null);
  const [profileModalUid, setProfileModalUid] = useState<string | null>(null);
  const [moreMenuVideo, setMoreMenuVideo] = useState<MirexTVVideo | null>(null);
  const [reportTargetVideo, setReportTargetVideo] = useState<MirexTVVideo | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [justPublishedVideoId, setJustPublishedVideoId] = useState<string | null>(null);

  // Floating double-tap hearts & celebratory gift overlay
  const [heartBursts, setHeartBursts] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const [giftBurst, setGiftBurst] = useState<{ emoji: string; label: string; toName: string } | null>(null);

  // Payment state for Gift & Boost modals
  const [selectedGiftKind, setSelectedGiftKind] = useState<MirexTVGiftKind>('rose');
  const [payMethod, setPayMethod] = useState<'wallet' | 'momo'>('wallet');
  const [momoProvider, setMomoProvider] = useState<'mtn' | 'airtel'>('mtn');
  const [momoPhone, setMomoPhone] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  // Admin Ad Creation Form
  const [adTitle, setAdTitle] = useState('');
  const [adSubtitle, setAdSubtitle] = useState('');
  const [adSponsor, setAdSponsor] = useState('');
  const [adCtaLabel, setAdCtaLabel] = useState('Learn More');
  const [adCtaUrl, setAdCtaUrl] = useState('');
  const [adMediaType, setAdMediaType] = useState<'image' | 'video'>('image');
  const [adMediaFile, setAdMediaFile] = useState<File | null>(null);
  const [adCreating, setAdCreating] = useState(false);

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const bgMusicRef = useRef<HTMLAudioElement | null>(null);
  const playbackTimesRef = useRef<Record<string, number>>({});
  const watchProgressMsRef = useRef<Record<string, number>>({});
  const viewTriggeredRef = useRef<Set<string>>(new Set());
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  const lastStallAtRef = useRef<number>(0);

  useEffect(() => {
    if (pendingUploadFile || pendingUploadCaption) {
      setUploadOpen(true);
    }
  }, [pendingUploadFile, pendingUploadCaption]);

  const [loadedVideoLimit, setLoadedVideoLimit] = useState(3);

  useEffect(() => {
    setLoadedVideoLimit(3);
    setActiveSlideIndex(0);
    slideRefs.current[0]?.scrollIntoView({ behavior: 'auto' });
  }, [feedMode, hashtagFilter, soundFilter]);

  // Trending sounds derived from active video usage + Ugandan catalog hits
  const trendingSounds = useMemo(() => {
    const counts = new Map<string, { track: BuiltinMusicTrack; count: number }>();
    BUILTIN_MUSIC_CATALOG.slice(0, 12).forEach((track) => {
      counts.set(track.id, { track, count: 0 });
    });
    videos.forEach((v) => {
      if (!v.musicTrackId && !v.musicTitle) return;
      const key = v.musicTrackId || `custom_${v.musicTitle.toLowerCase()}`;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, {
          count: 1,
          track: {
            id: key,
            title: v.musicTitle || 'Original Sound',
            artist: v.musicArtist || v.creatorName,
            album: 'Trending on Mirex',
            coverUrl: '',
            previewUrl: v.musicPreviewUrl || '',
            durationSec: 30,
            category: 'Trending',
            source: 'builtin',
          },
        });
      }
    });
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 14);
  }, [videos]);

  const filteredVideos = useMemo(() => {
    let list = videos;
    if (feedMode === 'following') {
      list = list.filter((v) => followingUidSet.has(v.creatorId));
    }
    if (hashtagFilter) {
      const hLow = hashtagFilter.toLowerCase();
      list = list.filter(
        (v) =>
          v.hashtags.some((t) => t.toLowerCase() === hLow) ||
          v.caption.toLowerCase().includes(hLow)
      );
    }
    if (soundFilter) {
      list = list.filter(
        (v) =>
          v.musicTrackId === soundFilter.id ||
          v.musicTitle.toLowerCase() === soundFilter.title.toLowerCase()
      );
    }
    return list;
  }, [feedMode, followingUidSet, hashtagFilter, soundFilter, videos]);

  useEffect(() => {
    const targetId = justPublishedVideoId || initialVideoId;
    if (!targetId) return;
    const targetIdx = filteredVideos.findIndex((v) => v.id === targetId);
    if (targetIdx >= loadedVideoLimit) {
      setLoadedVideoLimit(targetIdx + 2);
    }
  }, [filteredVideos, initialVideoId, justPublishedVideoId, loadedVideoLimit]);

  const visibleVideos = useMemo(
    () => filteredVideos.slice(0, loadedVideoLimit),
    [filteredVideos, loadedVideoLimit]
  );

  // Interleave 1 active Sponsored Ad after every 3 videos
  const slides = useMemo<FeedSlideItem[]>(() => {
    const out: FeedSlideItem[] = [];
    let adCursor = 0;
    visibleVideos.forEach((video, idx) => {
      out.push({ kind: 'video', id: `v_${video.id}`, video });
      if (activeAds.length > 0 && (idx + 1) % 3 === 0) {
        const ad = activeAds[adCursor % activeAds.length];
        out.push({ kind: 'ad', id: `ad_${ad.id}_${idx}`, ad });
        adCursor += 1;
      }
    });
    return out;
  }, [activeAds, visibleVideos]);

  // Lazy load next 2 videos as user scrolls near bottom
  useEffect(() => {
    if (!isVisible || slides.length === 0) return;
    if (activeSlideIndex >= slides.length - 2) {
      if (loadedVideoLimit < filteredVideos.length) {
        setLoadedVideoLimit((prev) => Math.min(filteredVideos.length, prev + 2));
      } else {
        onLoadMoreVideos?.();
      }
    }
  }, [
    activeSlideIndex,
    filteredVideos.length,
    isVisible,
    loadedVideoLimit,
    onLoadMoreVideos,
    slides.length,
  ]);

  // Preload ONLY the NEXT 1 video in low-data adaptive quality (never all videos!)
  useEffect(() => {
    if (!isVisible) return;
    const nextSlide = slides[activeSlideIndex + 1];
    if (nextSlide?.kind === 'video' && nextSlide.video.videoUrl) {
      const lowNextUrl = getAdaptiveVideoSrc(
        nextSlide.video.videoUrl,
        activeQualityTier === '720p' ? '360p' : activeQualityTier
      );
      const t = window.setTimeout(() => warmVideoCache(lowNextUrl), 600);
      return () => window.clearTimeout(t);
    }
  }, [activeQualityTier, activeSlideIndex, isVisible, slides]);

  const handleBufferingStall = useCallback(() => {
    const now = Date.now();
    if (now - lastStallAtRef.current < 2200) return;
    lastStallAtRef.current = now;
    setStallCount((c) => Math.min(2, c + 1));
  }, []);

  const markSlideSettled = useCallback((slideId: string, status: VideoLoadStatus) => {
    if (status === 'error') {
      setFailedSlideIds((prev) => {
        if (prev.has(slideId)) return prev;
        const next = new Set(prev);
        next.add(slideId);
        return next;
      });
    }
  }, []);

  // Auto-skip to next playable video whenever active video fails to load
  useEffect(() => {
    if (!isVisible || slides.length === 0) return;
    const activeSlide = slides[activeSlideIndex];
    if (!activeSlide || activeSlide.kind !== 'video') return;
    if (!failedSlideIds.has(activeSlide.id)) return;

    const nextPlayableIdx = slides.findIndex(
      (s, i) => i > activeSlideIndex && (s.kind !== 'video' || !failedSlideIds.has(s.id))
    );
    const fallbackIdx =
      nextPlayableIdx >= 0
        ? nextPlayableIdx
        : slides.findIndex((s) => s.kind !== 'video' || !failedSlideIds.has(s.id));

    if (fallbackIdx >= 0 && fallbackIdx !== activeSlideIndex) {
      const skipTimer = window.setTimeout(() => {
        setActiveSlideIndex(fallbackIdx);
        slideRefs.current[fallbackIdx]?.scrollIntoView({ behavior: 'smooth' });
      }, 350);
      return () => window.clearTimeout(skipTimer);
    }
  }, [activeSlideIndex, failedSlideIds, isVisible, slides]);

  const allVideosFailed = useMemo(() => {
    const videoSlides = slides.filter((s) => s.kind === 'video');
    return videoSlides.length > 0 && videoSlides.every((s) => failedSlideIds.has(s.id));
  }, [failedSlideIds, slides]);

  // Jump to initialVideoId if deep-linked via ?tv=
  useEffect(() => {
    if (!initialVideoId || slides.length === 0) return;
    const idx = slides.findIndex(
      (s) => s.kind === 'video' && s.video.id === initialVideoId
    );
    if (idx >= 0 && slideRefs.current[idx]) {
      slideRefs.current[idx]?.scrollIntoView({ behavior: 'auto' });
      setActiveSlideIndex(idx);
    }
  }, [initialVideoId, slides.length]);

  // Immediately jump to newly uploaded video in Video Feed
  useEffect(() => {
    if (!justPublishedVideoId || slides.length === 0) return;
    const idx = slides.findIndex(
      (s) => s.kind === 'video' && s.video.id === justPublishedVideoId
    );
    if (idx >= 0) {
      setActiveSlideIndex(idx);
      setPausedByTapId(null);
      window.requestAnimationFrame(() => {
        slideRefs.current[idx]?.scrollIntoView({ behavior: 'auto' });
      });
      setJustPublishedVideoId(null);
    }
  }, [justPublishedVideoId, slides]);

  // Observe visible slide with snappy 0.55 threshold for instant TikTok swipe handoff
  useEffect(() => {
    const container = feedContainerRef.current;
    if (!container) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const idx = Number((entry.target as HTMLElement).dataset.slideIndex || 0);
            if (!Number.isNaN(idx)) {
              setActiveSlideIndex(idx);
            }
          }
        });
      },
      { root: container, threshold: [0.55] }
    );

    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [slides.length]);

  // Auto-play active video + resume saved timestamp on return + pause others cleanly
  useEffect(() => {
    const activeSlide = slides[activeSlideIndex];
    const audio = bgMusicRef.current;

    if (!isVisible) {
      Object.entries(videoRefs.current).forEach(([key, el]) => {
        if (!el) return;
        if (el.currentTime > 0) {
          playbackTimesRef.current[key] = el.currentTime;
        }
        el.muted = true;
        el.pause();
      });
      if (audio) {
        audio.pause();
      }
      return;
    }

    Object.entries(videoRefs.current).forEach(([key, el]) => {
      if (!el) return;
      if (activeSlide && activeSlide.id === key && pausedByTapId !== key) {
        if (activeSlide.kind === 'video') {
          el.playbackRate = activeSlide.video.playbackRate || 1;
        }
        const saved = playbackTimesRef.current[key];
        if (typeof saved === 'number' && saved > 0.2 && Math.abs(el.currentTime - saved) > 0.6) {
          try {
            el.currentTime = saved;
          } catch {
            // ignore seek before metadata
          }
        }
        const wantMuted =
          isMuted ||
          (activeSlide.kind === 'video' && Boolean(activeSlide.video.musicPreviewUrl));
        safePlayVideo(el, wantMuted);
      } else {
        if (el.currentTime > 0) {
          playbackTimesRef.current[key] = el.currentTime;
        }
        el.pause();
      }
    });

    if (
      audio &&
      activeSlide?.kind === 'video' &&
      activeSlide.video.musicPreviewUrl &&
      !isMuted &&
      pausedByTapId !== activeSlide.id
    ) {
      if (audio.src !== activeSlide.video.musicPreviewUrl) {
        audio.src = activeSlide.video.musicPreviewUrl;
      }
      audio.loop = true;
      audio.volume = 0.72;
      void audio.play().catch(() => {});
    } else if (audio) {
      audio.pause();
    }
  }, [activeSlideIndex, isMuted, isVisible, pausedByTapId, slides]);

  // Real View Counter: count 1 view ONLY after > 3 seconds of active playback
  useEffect(() => {
    if (!isVisible) return;
    const activeSlide = slides[activeSlideIndex];
    if (!activeSlide || activeSlide.kind !== 'video') return;
    const activeVideo = activeSlide.video;
    if (viewTriggeredRef.current.has(activeVideo.id)) return;

    const timer = window.setInterval(() => {
      const el = videoRefs.current[activeSlide.id];
      if (!el || el.paused || el.ended || el.readyState < 2) return;
      const nextMs = (watchProgressMsRef.current[activeVideo.id] || 0) + 250;
      watchProgressMsRef.current[activeVideo.id] = nextMs;
      if (nextMs >= 3100 && !viewTriggeredRef.current.has(activeVideo.id)) {
        viewTriggeredRef.current.add(activeVideo.id);
        void onIncrementView(activeVideo);
        window.clearInterval(timer);
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [activeSlideIndex, isVisible, onIncrementView, slides]);

  // Comments subscription
  useEffect(() => {
    if (!commentsVideo) {
      setCommentsList([]);
      return;
    }
    const unsub = onSubscribeComments(commentsVideo.id, (items) => {
      setCommentsList(items);
    });
    return () => unsub();
  }, [commentsVideo, onSubscribeComments]);

  const scrollToSlide = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, nextIdx));
      slideRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth' });
    },
    [slides.length]
  );

  const handleVideoSurfaceTap = (
    e: React.MouseEvent<HTMLDivElement>,
    slideId: string,
    video: MirexTVVideo
  ) => {
    const firstSoundTap = !soundUnlocked;
    if (!soundUnlocked) {
      setSoundUnlocked(true);
      setUserMuted(false);
    }

    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.id === slideId && now - prev.at < 300) {
      // Double-tap -> Like + heart burst!
      lastTapRef.current = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const burstId = now + Math.random();
      setHeartBursts((b) => [
        ...b,
        { id: burstId, x: e.clientX - rect.left, y: e.clientY - rect.top },
      ]);
      window.setTimeout(() => {
        setHeartBursts((b) => b.filter((item) => item.id !== burstId));
      }, 800);

      if (!video.likedByIds.includes(currentUid)) {
        setLikedAnimVideoId(video.id);
        window.setTimeout(() => setLikedAnimVideoId((cur) => (cur === video.id ? null : cur)), 500);
        void onToggleLike(video);
      }
      return;
    }

    // First tap unlocks sound smoothly without pausing the playing video
    if (firstSoundTap) {
      lastTapRef.current = null;
      const el = videoRefs.current[slideId];
      if (el) {
        el.muted = Boolean(video.musicPreviewUrl);
        if (el.paused) {
          safePlayVideo(el, Boolean(video.musicPreviewUrl));
        }
      }
      return;
    }

    lastTapRef.current = { id: slideId, at: now };
    window.setTimeout(() => {
      if (lastTapRef.current && lastTapRef.current.at === now) {
        setPausedByTapId((cur) => (cur === slideId ? null : slideId));
      }
    }, 310);
  };

  const runMoMoPayment = async (
    amountUgx: 500 | 5000 | 10000,
    targetType: 'tv_gift' | 'tv_boost',
    targetId: string,
    purpose: string
  ): Promise<VerifiedMomoPaymentReceipt | null> => {
    if (!isCloudMode) {
      setPayError('Please sign in first to pay via MTN MoMo or Airtel Money.');
      onRequireSignIn();
      return null;
    }
    const cleanedPhone = momoPhone.replace(/[^\d+]/g, '');
    if (cleanedPhone.length < 9) {
      setPayError('Enter your MTN or Airtel Uganda number (e.g. 077... or 070...).');
      return null;
    }

    const initResult = await initiateMomoPayment({
      provider: momoProvider,
      phone: cleanedPhone,
      displayName: userPublic.displayName,
      amountUgx,
      targetType,
      targetId,
      purpose: purpose.slice(0, 60),
    });

    setPayMsg(initResult.message);
    if (initResult.redirectUrl) {
      window.location.assign(initResult.redirectUrl);
      return null;
    }

    for (let i = 0; i < 22; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const stRes = await checkMomoPaymentStatus({
        referenceId: initResult.referenceId,
        checkoutToken: initResult.checkoutToken,
        orderTrackingId: initResult.gatewayTrackingId || undefined,
      });
      if (stRes.status === 'SUCCESSFUL' && stRes.receipt) {
        clearPendingMomoCheckout();
        return stRes.receipt;
      }
      if (stRes.status === 'FAILED' || stRes.status === 'CANCELLED') {
        clearPendingMomoCheckout();
        setPayError(stRes.reason || stRes.error || 'Payment declined or cancelled.');
        return null;
      }
    }
    setPayError('Timed out waiting for Mobile Money PIN confirmation.');
    return null;
  };

  const handleConfirmGift = async () => {
    if (!giftModalVideo || payBusy) return;
    setPayError(null);
    setPayMsg(null);
    const tier = TV_GIFT_CATALOG.find((g) => g.kind === selectedGiftKind);
    if (!tier) return;

    setPayBusy(true);
    try {
      let receipt: VerifiedMomoPaymentReceipt | null = null;
      if (payMethod === 'momo') {
        receipt = await runMoMoPayment(
          tier.amountUgx,
          'tv_gift',
          giftModalVideo.id,
          `Mirex Vibes ${tier.label} Gift for ${giftModalVideo.creatorName}`
        );
        if (!receipt) return;
      }
      const ok = await onSendGift({
        video: giftModalVideo,
        giftKind: selectedGiftKind,
        paymentMethod: payMethod,
        paymentRef: receipt?.referenceId,
        transactionId: receipt?.transactionId,
        gateway: receipt?.gateway,
        provider: receipt?.provider,
      });
      if (ok) {
        setGiftBurst({
          emoji: tier.emoji,
          label: tier.label,
          toName: giftModalVideo.creatorName,
        });
        window.setTimeout(() => setGiftBurst(null), 2600);
        setGiftModalVideo(null);
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Gift failed.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleConfirmBoost = async () => {
    if (!boostModalVideo || payBusy) return;
    setPayError(null);
    setPayMsg(null);
    setPayBusy(true);
    try {
      let receipt: VerifiedMomoPaymentReceipt | null = null;
      if (payMethod === 'momo') {
        receipt = await runMoMoPayment(
          10000,
          'tv_boost',
          boostModalVideo.id,
          `Mirex Vibes 24h Boost (${boostModalVideo.creatorName})`
        );
        if (!receipt) return;
      }
      const ok = await onBoostVideo({
        video: boostModalVideo,
        paymentMethod: payMethod,
        paymentRef: receipt?.referenceId,
        transactionId: receipt?.transactionId,
        gateway: receipt?.gateway,
        provider: receipt?.provider,
      });
      if (ok) {
        setBoostModalVideo(null);
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Boost failed.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleCreateAdSubmit = async () => {
    if (!adSponsor.trim() || !adTitle.trim() || !adCtaUrl.trim() || !adMediaFile || adCreating) {
      onNotify('Fill Sponsor Name, Title, CTA URL, and attach an image or video.');
      return;
    }
    setAdCreating(true);
    try {
      await onCreateAd({
        title: adTitle,
        subtitle: adSubtitle,
        sponsorName: adSponsor,
        mediaType: adMediaType,
        mediaFile: adMediaFile,
        ctaLabel: adCtaLabel,
        ctaUrl: safeExternalUrl(adCtaUrl),
      });
      setAdTitle('');
      setAdSubtitle('');
      setAdSponsor('');
      setAdCtaUrl('');
      setAdMediaFile(null);
    } finally {
      setAdCreating(false);
    }
  };

  const creatorModalStats = useMemo(
    () => (profileModalUid ? getCreatorStats(profileModalUid) : null),
    [getCreatorStats, profileModalUid]
  );

  const creatorModalSample = useMemo(
    () =>
      profileModalUid
        ? videos.find((v) => v.creatorId === profileModalUid) || null
        : null,
    [profileModalUid, videos]
  );

  return (
    <div className="fixed inset-0 z-40 bg-[#090B0E] text-white flex flex-col">
      <audio ref={bgMusicRef} className="hidden" />

      {/* Top Overlay Header */}
      <div className="absolute top-0 inset-x-0 z-30 px-3 pt-3 pb-6 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between gap-1.5 pointer-events-none">
        <div className="flex items-center gap-1.5 pointer-events-auto min-w-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onExitMirexTV}
            className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Back to Updates"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 shrink-0">
            <button
              type="button"
              onClick={() => setFeedMode('foryou')}
              className={`px-2.5 py-1 rounded-full text-xs font-extrabold cursor-pointer ${
                feedMode === 'foryou' ? 'bg-white text-black' : 'text-white/75'
              }`}
            >
              For You
            </button>
            <button
              type="button"
              onClick={() => setFeedMode('following')}
              className={`px-2.5 py-1 rounded-full text-xs font-extrabold cursor-pointer ${
                feedMode === 'following' ? 'bg-white text-black' : 'text-white/75'
              }`}
            >
              Following
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTrendingSoundsOpen(true)}
            className={`h-8 px-2.5 rounded-full text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0 border ${
              soundFilter
                ? 'bg-[#25D366] text-[#052814] border-[#25D366]'
                : 'bg-black/55 backdrop-blur-md text-white/90 border-white/15'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span className="max-w-[76px] truncate">
              {soundFilter ? soundFilter.title : 'Sounds'}
            </span>
          </button>

          <button
            type="button"
            onClick={cycleQualityMode}
            title="Adaptive Video Quality (Low Data first, HD on WiFi)"
            className="h-8 px-2 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[10.5px] font-extrabold text-white/90 flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Wifi className={`w-3 h-3 ${activeQualityTier === '720p' ? 'text-[#25D366]' : 'text-amber-300'}`} />
            <span>{qualityMode === 'auto' ? `${activeQualityTier}` : qualityMode}</span>
          </button>

          {hashtagFilter && (
            <button
              type="button"
              onClick={() => setHashtagFilter('')}
              className="px-2.5 py-1 rounded-full bg-[#25D366] text-[#052814] text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>{hashtagFilter}</span>
              <X className="w-3 h-3" />
            </button>
          )}

          {soundFilter && (
            <button
              type="button"
              onClick={() => setSoundFilter(null)}
              className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
              title="Clear sound filter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
          {isOwnerAdmin && (
            <button
              type="button"
              onClick={() => setAdminPanelOpen(true)}
              className="h-9 px-2.5 rounded-full bg-amber-500 text-[#231702] font-extrabold text-xs flex items-center gap-1 shadow-lg cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Owner</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPresetMusicTrack(null);
              setUploadOpen(true);
            }}
            className="h-9 px-3 rounded-full bg-[#25D366] text-[#052814] font-extrabold text-xs flex items-center gap-1 shadow-lg cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.75]" />
            <span>Upload</span>
          </button>
        </div>
      </div>

      {/* Main Vertical TikTok Snap Feed */}
      {isLoadingFeed && slides.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#090B0E]">
          <Loader2 className="w-10 h-10 text-[#25D366] animate-spin" />
          <p className="text-sm font-bold text-white">Loading Mirex Vibes...</p>
          <p className="text-xs text-white/60">Starting in fast {activeQualityTier} stream</p>
        </div>
      ) : slides.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-20 h-20 rounded-3xl bg-white/8 border border-white/10 flex items-center justify-center">
            <Film className="w-10 h-10 text-[#25D366]" />
          </div>
          <div className="space-y-1 max-w-xs">
            <h3 className="text-lg font-extrabold">
              {soundFilter
                ? `No videos using "${soundFilter.title}" yet`
                : hashtagFilter
                  ? `No videos for ${hashtagFilter}`
                  : feedMode === 'following'
                    ? 'Follow creators to see their videos here'
                    : 'Welcome to Mirex Vibes'}
            </h3>
            <p className="text-xs text-white/65">
              Tap the + Upload button to record a 15s–3m clip or upload from your gallery. Videos auto-compress to fast 720p (&le;10 MB)!
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(hashtagFilter || soundFilter) && (
              <button
                type="button"
                onClick={() => {
                  setHashtagFilter('');
                  setSoundFilter(null);
                }}
                className="px-4 py-2.5 rounded-full bg-white/12 text-xs font-bold cursor-pointer"
              >
                Clear Filter
              </button>
            )}
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="px-5 py-2.5 rounded-full bg-[#25D366] text-[#052814] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Post First Video</span>
            </button>
          </div>
        </div>
      ) : allVideosFailed ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-[#090B0E]">
          <Loader2 className="w-10 h-10 text-[#25D366]" />
          <div className="space-y-1 max-w-xs">
            <h3 className="text-lg font-extrabold text-white">
              Videos could not load right now
            </h3>
            <p className="text-xs text-white/65">
              Check your connection and tap Retry, or upload a new video to Mirex Vibes.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFailedSlideIds(new Set());
                setStallCount(1);
                setActiveSlideIndex(0);
                slideRefs.current[0]?.scrollIntoView({ behavior: 'auto' });
              }}
              className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-extrabold text-xs cursor-pointer"
            >
              Retry Feed
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="px-5 py-2.5 rounded-full bg-[#25D366] text-[#052814] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Upload Video</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={feedContainerRef}
          className="flex-1 overflow-y-auto snap-y snap-mandatory overscroll-y-contain no-scrollbar relative"
        >
          {slides.map((slide, idx) => {
            // Preload ONLY current slide + next 1 slide (saves mobile data!)
            const inVideoWindow = idx === activeSlideIndex || idx === activeSlideIndex + 1;
            const slidePreload = idx === activeSlideIndex ? 'auto' : 'metadata';
            if (slide.kind === 'ad') {
              const ad = slide.ad;
              const isAdSlideActive = isVisible && idx === activeSlideIndex;
              return (
                <div
                  key={slide.id}
                  ref={(el) => {
                    slideRefs.current[idx] = el;
                  }}
                  data-slide-index={idx}
                  className="snap-start snap-always h-full w-full relative bg-[#090B0E] flex items-center justify-center overflow-hidden"
                >
                  {ad.mediaType === 'video' ? (
                    inVideoWindow ? (
                      <ResolvedVideo
                        videoRef={(el) => {
                          videoRefs.current[slide.id] = el;
                        }}
                        rawSrc={ad.mediaUrl}
                        qualityTier={activeQualityTier}
                        shouldPlay={isAdSlideActive}
                        wantMuted={isMuted}
                        preload={slidePreload}
                        onBufferingStall={handleBufferingStall}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#090B0E]" />
                    )
                  ) : (
                    <img
                      src={ad.mediaUrl}
                      alt={ad.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/40" />

                  <div className="absolute bottom-[104px] lg:bottom-8 inset-x-4 z-20 space-y-3 max-w-md">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md bg-amber-500 text-[#231702] text-[11px] font-extrabold uppercase tracking-wider">
                        Sponsored
                      </span>
                      <span className="text-xs font-bold text-white/90">
                        {ad.sponsorName}
                      </span>
                    </div>
                    <h3 className="text-xl font-extrabold text-white">{ad.title}</h3>
                    {ad.subtitle && (
                      <p className="text-sm text-white/85">{ad.subtitle}</p>
                    )}
                    <a
                      href={safeExternalUrl(ad.ctaUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#25D366] text-[#052814] font-extrabold text-sm shadow-lg"
                    >
                      <span>{ad.ctaLabel || 'Learn More'}</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              );
            }

            const video = slide.video;
            const isLiked = video.likedByIds.includes(currentUid);
            const isFollowing = followingUidSet.has(video.creatorId);
            const hasPromCrown = promCreatorUidSet.has(video.creatorId);
            const isBoosted = video.boostedUntil > Date.now();
            const isPaused = pausedByTapId === slide.id;
            const isSlideActive = isVisible && idx === activeSlideIndex && !isPaused;
            const wantSlideMuted = isMuted || Boolean(video.musicPreviewUrl);
            const canDelete = video.creatorId === currentUid || isOwnerAdmin;
            const slideProg = progressBySlideId[slide.id] || {
              currentTime: video.trimStartSec || 0,
              duration: 0,
            };

            return (
              <div
                key={slide.id}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                data-slide-index={idx}
                className="snap-start snap-always h-full w-full relative bg-[#090B0E] flex items-center justify-center overflow-hidden"
              >
                {/* Video Surface (Double-tap to Like, Single-tap to Play/Pause, First tap turns sound ON) */}
                <div
                  onClick={(e) => handleVideoSurfaceTap(e, slide.id, video)}
                  className="absolute inset-0 flex items-center justify-center cursor-pointer"
                >
                  {inVideoWindow ? (
                    <ResolvedVideo
                      videoRef={(el) => {
                        videoRefs.current[slide.id] = el;
                      }}
                      rawSrc={video.videoUrl}
                      posterUrl={video.thumbnailUrl}
                      filterCss={video.filterCss || 'none'}
                      qualityTier={activeQualityTier}
                      shouldPlay={isSlideActive}
                      wantMuted={wantSlideMuted}
                      playbackRate={video.playbackRate || 1}
                      preload={slidePreload}
                      onBufferingStall={handleBufferingStall}
                      onLoadStatusChange={(st) => markSlideSettled(slide.id, st)}
                      style={{ filter: video.filterCss || 'none' }}
                      onReadyToPlay={(el) => {
                        const saved = playbackTimesRef.current[slide.id];
                        if (
                          typeof saved === 'number' &&
                          saved > 0.2 &&
                          Math.abs(el.currentTime - saved) > 0.6
                        ) {
                          try {
                            el.currentTime = saved;
                          } catch {
                            // ignore
                          }
                        } else if (video.trimStartSec > 0 && el.currentTime < video.trimStartSec) {
                          try {
                            el.currentTime = video.trimStartSec;
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      onLoadedMetadata={(e) => {
                        const el = e.currentTarget;
                        const dur = Number.isFinite(el.duration) ? el.duration : 0;
                        setProgressBySlideId((prev) => ({
                          ...prev,
                          [slide.id]: {
                            currentTime: prev[slide.id]?.currentTime || el.currentTime || 0,
                            duration: dur,
                          },
                        }));
                      }}
                      onTimeUpdate={(e) => {
                        const el = e.currentTarget;
                        if (
                          video.trimEndSec > video.trimStartSec &&
                          el.currentTime >= video.trimEndSec
                        ) {
                          el.currentTime = video.trimStartSec;
                        }
                        playbackTimesRef.current[slide.id] = el.currentTime;
                        const dur = Number.isFinite(el.duration) ? el.duration : 0;
                        setProgressBySlideId((prev) => ({
                          ...prev,
                          [slide.id]: {
                            currentTime: el.currentTime,
                            duration: dur > 0 ? dur : prev[slide.id]?.duration || 0,
                          },
                        }));
                      }}
                      onEnded={(e) => {
                        const el = e.currentTarget;
                        el.currentTime = video.trimStartSec > 0 ? video.trimStartSec : 0;
                        if (isSlideActive) {
                          safePlayVideo(el, wantSlideMuted);
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.caption || video.creatorName}
                      loading="lazy"
                      decoding="async"
                      style={{ filter: video.filterCss || 'none' }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#090B0E]" />
                  )}

                  {video.overlayText && (
                    <div
                      className="pointer-events-none absolute inset-x-8 top-1/3 text-center px-3 py-1.5 rounded-xl bg-black/40 font-extrabold text-xl drop-shadow-lg"
                      style={{ color: video.overlayColor || '#FFFFFF' }}
                    >
                      {video.overlayText}
                    </div>
                  )}

                  {isPaused && (
                    <div className="pointer-events-none w-16 h-16 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center">
                      <Play className="w-8 h-8 text-white fill-white ml-0.5" />
                    </div>
                  )}

                  {heartBursts.map((hb) => (
                    <div
                      key={hb.id}
                      style={{ left: hb.x - 44, top: hb.y - 44 }}
                      className="pointer-events-none absolute z-30 animate-heart-burst"
                    >
                      <Heart className="w-22 h-22 text-rose-500 fill-rose-500 drop-shadow-[0_6px_18px_rgba(244,63,94,0.65)]" />
                    </div>
                  ))}
                </div>

                {/* Bottom Gradient Legibility Scrim */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/95 via-black/50 to-transparent z-10" />

                {/* Bottom-Left Creator & Caption Info */}
                <div className="absolute bottom-[104px] lg:bottom-7 left-4 right-20 z-20 space-y-2.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setProfileModalUid(video.creatorId)}
                      className="flex items-center gap-2 text-left cursor-pointer"
                    >
                      <Avatar
                        name={video.creatorName}
                        photoUrl={video.creatorPhotoUrl}
                        size="sm"
                      />
                      <span className="font-extrabold text-sm text-white drop-shadow">
                        {video.creatorName}
                      </span>
                      {hasPromCrown && (
                        <span
                          title="Active 7-Day Prom King / Queen"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-[#231702] text-[10.5px] font-extrabold"
                        >
                          <Crown className="w-3 h-3" />
                          <span>Prom</span>
                        </span>
                      )}
                    </button>

                    {video.creatorId !== currentUid && (
                      <button
                        type="button"
                        onClick={() => void onToggleFollow(video.creatorId, video.creatorName)}
                        className={`px-3 py-1 rounded-full text-xs font-extrabold cursor-pointer transition-colors ${
                          isFollowing
                            ? 'bg-white/20 text-white'
                            : 'bg-[#25D366] text-[#052814]'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    )}

                    {isBoosted && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-300">
                        <Flame className="w-3.5 h-3.5" />
                        <span>BOOSTED</span>
                      </span>
                    )}
                  </div>

                  {video.groupTitle && (
                    <p className="text-xs font-bold text-[#25D366] drop-shadow">
                      ⭐ {video.groupTitle}
                    </p>
                  )}

                  {video.caption && (
                    <p className="text-sm text-white/95 leading-snug drop-shadow break-words">
                      {video.caption.split(/(#[a-zA-Z0-9_]{2,36})/g).map((part, pIdx) =>
                        part.startsWith('#') ? (
                          <button
                            key={pIdx}
                            type="button"
                            onClick={() => setHashtagFilter(part)}
                            className="font-bold text-[#25D366] hover:underline cursor-pointer mr-1"
                          >
                            {part}
                          </button>
                        ) : (
                          <span key={pIdx}>{part}</span>
                        )
                      )}
                    </p>
                  )}

                  <div className="flex items-center gap-3 text-xs text-white/85 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 border border-white/10 font-bold tabular-nums">
                      <Eye className="w-3.5 h-3.5 text-[#25D366]" />
                      {formatCompactCount(video.viewsCount)} views
                    </span>
                    {video.musicTitle && (
                      <button
                        type="button"
                        onClick={() => setTrendingSoundsOpen(true)}
                        className="inline-flex items-center gap-1 truncate max-w-[210px] font-semibold hover:text-[#25D366] cursor-pointer"
                      >
                        <Music className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                        <span className="truncate">
                          {video.musicTitle} · {video.musicArtist}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Right Vertical Action Rail (>= 44px touch targets) */}
                <div className="absolute right-3 bottom-[104px] lg:bottom-7 z-20 flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isLiked) {
                        setLikedAnimVideoId(video.id);
                        window.setTimeout(
                          () => setLikedAnimVideoId((cur) => (cur === video.id ? null : cur)),
                          500
                        );
                      }
                      void onToggleLike(video);
                    }}
                    className="flex flex-col items-center gap-1 cursor-pointer group"
                    aria-label="Like video"
                  >
                    <span
                      className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md transition-transform active:scale-125 ${
                        isLiked
                          ? 'bg-rose-500/30 text-rose-500 ring-2 ring-rose-500/40'
                          : 'bg-black/50 text-white'
                      } ${likedAnimVideoId === video.id ? 'animate-heart-pop' : ''}`}
                    >
                      <Heart className={`w-6 h-6 ${isLiked ? 'fill-rose-500' : ''}`} />
                    </span>
                    <span className="text-[11px] font-bold drop-shadow tabular-nums">
                      {formatCompactCount(video.likedByIds.length)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCommentsVideo(video)}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label="Comments"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center">
                      <MessageCircle className="w-6 h-6" />
                    </span>
                    <span className="text-[11px] font-bold drop-shadow">
                      {formatCompactCount(video.commentsCount)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPayError(null);
                      setPayMsg(null);
                      setGiftModalVideo(video);
                    }}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label="Send Creator Gift"
                  >
                    <span className="w-11 h-11 rounded-full bg-amber-500/25 border border-amber-400/50 backdrop-blur-md flex items-center justify-center text-amber-300">
                      <Gift className="w-6 h-6" />
                    </span>
                    <span className="text-[11px] font-bold text-amber-300 drop-shadow">
                      {video.giftsUgxTotal > 0
                        ? `${formatCompactCount(video.giftsUgxTotal)}`
                        : 'Gift'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShareVideo(video)}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label="Share video"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center">
                      <Share2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-bold drop-shadow">Share</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!soundUnlocked) {
                        setSoundUnlocked(true);
                        setUserMuted(false);
                      } else {
                        setUserMuted((m) => !m);
                      }
                    }}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label={isMuted ? 'Tap for sound' : 'Mute'}
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center">
                      {isMuted ? (
                        <VolumeX className="w-5 h-5 text-rose-400" />
                      ) : (
                        <Volume2 className="w-5 h-5 text-[#25D366]" />
                      )}
                    </span>
                    <span className="text-[10px] font-bold drop-shadow">
                      {!soundUnlocked ? 'Tap sound' : isMuted ? 'Muted' : 'Sound'}
                    </span>
                  </button>

                  {(video.creatorId === currentUid || isOwnerAdmin) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayError(null);
                        setPayMsg(null);
                        setBoostModalVideo(video);
                      }}
                      className="flex flex-col items-center gap-0.5 cursor-pointer"
                      aria-label="Boost video"
                    >
                      <span className="w-11 h-11 rounded-full bg-[#25D366]/25 border border-[#25D366]/50 flex items-center justify-center text-[#25D366]">
                        <Flame className="w-5 h-5" />
                      </span>
                      <span className="text-[10px] font-extrabold text-[#25D366]">Boost</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setMoreMenuVideo(video)}
                    className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center cursor-pointer"
                    aria-label="More options"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  {/* Spinning Vinyl Music Disc */}
                  <button
                    type="button"
                    onClick={() => setTrendingSoundsOpen(true)}
                    className={`w-10 h-10 rounded-full bg-gradient-to-tr from-[#181B20] via-[#2F3540] to-[#111317] border-2 border-white/25 flex items-center justify-center shadow-lg cursor-pointer ${
                      isSlideActive ? 'animate-vinyl-spin' : ''
                    }`}
                    title={video.musicTitle ? `Sound: ${video.musicTitle}` : 'Trending Sounds'}
                    aria-label="Trending Sounds"
                  >
                    <Music className="w-4 h-4 text-[#25D366]" />
                  </button>

                  {canDelete && (
                    <span className="sr-only">Creator or Owner</span>
                  )}
                </div>

                {/* Slim Interactive Seek Progress Bar */}
                <VideoProgressBar
                  currentTime={slideProg.currentTime}
                  duration={slideProg.duration}
                  trimStartSec={video.trimStartSec || 0}
                  trimEndSec={video.trimEndSec || 0}
                  onSeek={(targetSec) => {
                    const el = videoRefs.current[slide.id];
                    if (!el) return;
                    try {
                      el.currentTime = targetSec;
                      playbackTimesRef.current[slide.id] = targetSec;
                      setProgressBySlideId((prev) => ({
                        ...prev,
                        [slide.id]: {
                          currentTime: targetSec,
                          duration: prev[slide.id]?.duration || el.duration || 0,
                        },
                      }));
                    } catch {
                      // ignore seek error
                    }
                  }}
                />

                {/* Desktop / Accessibility Up-Down Swipe Arrows */}
                {slides.length > 1 && (
                  <div className="hidden sm:flex flex-col gap-2 absolute right-3 top-20 z-20">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => scrollToSlide(idx - 1)}
                      className="w-9 h-9 rounded-full bg-black/55 border border-white/15 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                      aria-label="Previous video"
                    >
                      <ChevronUp className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => scrollToSlide(idx + 1)}
                      className="w-9 h-9 rounded-full bg-black/55 border border-white/15 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                      aria-label="Next video"
                    >
                      <ChevronDown className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Celebratory Floating Gift Overlay */}
      {giftBurst && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          <div className="px-7 py-5 rounded-3xl bg-black/80 border border-amber-400/50 text-center space-y-1.5 animate-bounce shadow-2xl">
            <div className="text-5xl">{giftBurst.emoji}</div>
            <p className="text-base font-extrabold text-amber-300">
              Sent {giftBurst.label} to {giftBurst.toName}!
            </p>
          </div>
        </div>
      )}

      {/* Upload Video Modal */}
      <VideoUploadModal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setPresetMusicTrack(null);
          onClearPendingUpload?.();
        }}
        officialGroups={officialGroups}
        communityGroups={communityGroups}
        initialVideoFile={pendingUploadFile}
        initialCaption={pendingUploadCaption}
        initialMusicTrack={presetMusicTrack}
        onPublish={async (input) => {
          const created = await onPublishVideo(input);
          setFeedMode('foryou');
          setHashtagFilter('');
          setSoundFilter(null);
          if (created?.id) {
            setJustPublishedVideoId(created.id);
          }
        }}
        onAlsoPostStatus={onAlsoPostStatus}
      />

      {/* Outgoing Share Modal */}
      <ShareToMirexModal
        open={Boolean(shareVideo)}
        onClose={() => setShareVideo(null)}
        mode="outgoing"
        outgoingVideo={shareVideo}
        conversations={conversations}
        officialGroups={officialGroups}
        communityGroups={communityGroups}
        onSendToGroup={onSendToGroup}
        onSendToDirectChat={onSendToDirectChat}
        onPostToStatus={onAlsoPostStatus}
        onNotify={onNotify}
      />

      {/* Comments Drawer */}
      {commentsVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-end sm:items-center justify-center"
          onClick={() => setCommentsVideo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12161B] border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[75vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h4 className="font-extrabold text-sm">
                Comments ({commentsList.length})
              </h4>
              <button
                type="button"
                onClick={() => setCommentsVideo(null)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {commentsList.length === 0 ? (
                <p className="text-xs text-white/55 text-center py-8">
                  No comments yet. Be the first to reply!
                </p>
              ) : (
                commentsList.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5">
                    <Avatar name={c.authorName} photoUrl={c.authorPhotoUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white/90">{c.authorName}</p>
                      <p className="text-sm text-white/85 break-words">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = commentText.trim().slice(0, 500);
                if (!clean || !commentsVideo) return;
                setCommentText('');
                // Optimistically show new comment immediately before Firestore round-trip
                const optimisticItem: MirexTVComment = {
                  id: `opt_${Date.now()}`,
                  videoId: commentsVideo.id,
                  authorId: currentUid,
                  authorName: userPublic.displayName || 'Mirex User',
                  authorPhotoUrl: userPublic.photoUrl || '',
                  text: clean,
                  createdAt: Date.now(),
                };
                setCommentsList((prev) => [optimisticItem, ...prev]);
                await onAddComment(commentsVideo, clean);
              }}
              className="p-3 border-t border-white/10 flex items-center gap-2 bg-[#0D1116]"
            >
              <input
                type="text"
                maxLength={500}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 h-10 px-3.5 rounded-full bg-white/8 border border-white/10 text-sm text-white focus:outline-none focus:border-[#25D366]"
              />
              <button
                type="submit"
                className="w-10 h-10 rounded-full bg-[#25D366] text-[#052814] flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Creator Gift Sheet (80% Creator / 20% Mirex Owner) */}
      {giftModalVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setGiftModalVideo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12161B] border border-amber-500/30 rounded-t-3xl sm:rounded-2xl p-5 space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-base flex items-center gap-2">
                  <Gift className="w-5 h-5 text-amber-400" />
                  <span>Send Gift to {giftModalVideo.creatorName}</span>
                </h4>
                <p className="text-[11px] text-white/65">
                  80% goes to Creator · 20% supports Mirex ({MIREX_OWNER_NAME})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGiftModalVideo(null)}
                className="p-1.5 rounded-full bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {TV_GIFT_CATALOG.map((g) => (
                <button
                  key={g.kind}
                  type="button"
                  onClick={() => setSelectedGiftKind(g.kind)}
                  className={`p-3 rounded-2xl border text-center space-y-1 cursor-pointer ${
                    selectedGiftKind === g.kind
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-white/10 bg-white/5'
                  }`}
                >
                  <div className="text-2xl">{g.emoji}</div>
                  <p className="text-xs font-extrabold">{g.label}</p>
                  <p className="text-[11px] font-bold text-amber-300">
                    {g.amountUgx.toLocaleString()}/=
                  </p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMethod('wallet')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  payMethod === 'wallet'
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 text-white/70'
                }`}
              >
                <Wallet className="w-4 h-4" />
                <span>Wallet ({(rewardProfile?.balanceUgx || 0).toLocaleString()}/=)</span>
              </button>
              <button
                type="button"
                onClick={() => setPayMethod('momo')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  payMethod === 'momo'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-white/10 text-white/70'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>MTN / Airtel MoMo</span>
              </button>
            </div>

            {payMethod === 'momo' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMomoProvider('mtn')}
                    className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      momoProvider === 'mtn'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-white/10 text-white/60'
                    }`}
                  >
                    MTN MoMo
                  </button>
                  <button
                    type="button"
                    onClick={() => setMomoProvider('airtel')}
                    className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      momoProvider === 'airtel'
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-white/10 text-white/60'
                    }`}
                  >
                    Airtel Money
                  </button>
                </div>
                <input
                  type="tel"
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(e.target.value)}
                  placeholder="0772 000 000"
                  className="w-full h-11 px-3 rounded-xl bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            )}

            {payMsg && (
              <div className="p-2.5 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 text-xs text-[#25D366]">
                {payMsg}
              </div>
            )}
            {payError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                {payError}
              </div>
            )}

            <button
              type="button"
              disabled={payBusy}
              onClick={() => void handleConfirmGift()}
              className="w-full py-3 rounded-xl bg-amber-500 hover:brightness-95 text-[#231702] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {payBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />}
              <span>
                Send {TV_GIFT_CATALOG.find((g) => g.kind === selectedGiftKind)?.emoji}{' '}
                {TV_GIFT_CATALOG.find((g) => g.kind === selectedGiftKind)?.amountUgx.toLocaleString()} UGX
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Paid Boost Video Modal (10,000 UGX -> Top for 24h) */}
      {boostModalVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setBoostModalVideo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12161B] border border-[#25D366]/35 rounded-t-3xl sm:rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-base flex items-center gap-2">
                  <Flame className="w-5 h-5 text-[#25D366]" />
                  <span>Boost Video — 10,000 UGX</span>
                </h4>
                <p className="text-[11px] text-white/65">
                  Promotes your video to the top of Mirex Vibes for 24 hours
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBoostModalVideo(null)}
                className="p-1.5 rounded-full bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMethod('wallet')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  payMethod === 'wallet'
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 text-white/70'
                }`}
              >
                <Wallet className="w-4 h-4" />
                <span>Wallet ({(rewardProfile?.balanceUgx || 0).toLocaleString()}/=)</span>
              </button>
              <button
                type="button"
                onClick={() => setPayMethod('momo')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  payMethod === 'momo'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-white/10 text-white/70'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>MTN / Airtel MoMo</span>
              </button>
            </div>

            {payMethod === 'momo' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMomoProvider('mtn')}
                    className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      momoProvider === 'mtn'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-white/10 text-white/60'
                    }`}
                  >
                    MTN MoMo
                  </button>
                  <button
                    type="button"
                    onClick={() => setMomoProvider('airtel')}
                    className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      momoProvider === 'airtel'
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-white/10 text-white/60'
                    }`}
                  >
                    Airtel Money
                  </button>
                </div>
                <input
                  type="tel"
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(e.target.value)}
                  placeholder="0772 000 000"
                  className="w-full h-11 px-3 rounded-xl bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-[#25D366]"
                />
              </div>
            )}

            {payMsg && (
              <div className="p-2.5 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 text-xs text-[#25D366]">
                {payMsg}
              </div>
            )}
            {payError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                {payError}
              </div>
            )}

            <button
              type="button"
              disabled={payBusy}
              onClick={() => void handleConfirmBoost()}
              className="w-full py-3 rounded-xl bg-[#25D366] text-[#052814] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {payBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flame className="w-4 h-4" />}
              <span>Pay {TV_BOOST_PRICE_UGX.toLocaleString()} UGX &amp; Boost 24h</span>
            </button>
          </div>
        </div>
      )}

      {/* More / Safety Menu */}
      {moreMenuVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMoreMenuVideo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#12161B] border border-white/10 rounded-t-3xl sm:rounded-2xl p-4 space-y-2"
          >
            {moreMenuVideo.creatorId !== currentUid && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setReportTargetVideo(moreMenuVideo);
                    setMoreMenuVideo(null);
                  }}
                  className="w-full p-3 rounded-xl bg-white/8 hover:bg-white/12 flex items-center gap-3 text-sm font-bold cursor-pointer"
                >
                  <Flag className="w-4 h-4 text-amber-400" />
                  <span>Report Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBlockUser(moreMenuVideo.creatorId, moreMenuVideo.creatorName);
                    setMoreMenuVideo(null);
                  }}
                  className="w-full p-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center gap-3 text-sm font-bold cursor-pointer"
                >
                  <ShieldBan className="w-4 h-4" />
                  <span>Block {moreMenuVideo.creatorName}</span>
                </button>
              </>
            )}

            {(moreMenuVideo.creatorId === currentUid || isOwnerAdmin) && (
              <button
                type="button"
                onClick={async () => {
                  const target = moreMenuVideo;
                  setMoreMenuVideo(null);
                  await onDeleteVideo(target);
                }}
                className="w-full p-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 flex items-center gap-3 text-sm font-bold cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Video</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMoreMenuVideo(null)}
              className="w-full p-3 rounded-xl bg-white/5 text-white/70 text-sm font-bold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Report Video Modal */}
      {reportTargetVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setReportTargetVideo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#12161B] border border-white/10 rounded-2xl p-4 space-y-3"
          >
            <h4 className="font-extrabold text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <span>Report Video</span>
            </h4>
            <textarea
              rows={3}
              maxLength={300}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Tell Mirex safety team why this video should be reviewed..."
              className="w-full p-3 rounded-xl bg-black/50 border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReportTargetVideo(null)}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onReportVideo(reportTargetVideo, reportReason);
                  setReportReason('');
                  setReportTargetVideo(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 text-[#231702] text-xs font-extrabold cursor-pointer"
              >
                Submit Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Creator Profile Modal (Views, Followers, King/Queen times, Gifts earned, Videos grid) */}
      {profileModalUid && creatorModalStats && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setProfileModalUid(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12161B] border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h4 className="font-extrabold text-sm">Creator Profile</h4>
              <button
                type="button"
                onClick={() => setProfileModalUid(null)}
                className="p-1.5 rounded-full bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={creatorModalSample?.creatorName || userPublic.displayName}
                    photoUrl={creatorModalSample?.creatorPhotoUrl || ''}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <p className="font-extrabold text-base truncate flex items-center gap-1.5">
                      <span>{creatorModalSample?.creatorName || 'Mirex Creator'}</span>
                      {creatorModalStats.activeCrown && (
                        <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                    </p>
                    <p className="text-xs text-white/60">
                      {creatorModalStats.activeCrown
                        ? `Current Prom ${creatorModalStats.activeCrown.role === 'queen' ? 'Queen' : 'King'} · ${creatorModalStats.activeCrown.conversationTitle}`
                        : 'Mirex Vibes Creator'}
                    </p>
                  </div>
                </div>

                {profileModalUid !== currentUid && (
                  <button
                    type="button"
                    onClick={() =>
                      void onToggleFollow(
                        profileModalUid,
                        creatorModalSample?.creatorName || 'Creator'
                      )
                    }
                    className={`px-3.5 py-2 rounded-full text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      followingUidSet.has(profileModalUid)
                        ? 'bg-white/15 text-white'
                        : 'bg-[#25D366] text-[#052814]'
                    }`}
                  >
                    {followingUidSet.has(profileModalUid) ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-white/6 border border-white/8">
                  <p className="text-[11px] text-white/55">Total Views</p>
                  <p className="text-base font-extrabold">
                    {creatorModalStats.totalViews.toLocaleString()}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/6 border border-white/8">
                  <p className="text-[11px] text-white/55">Followers</p>
                  <p className="text-base font-extrabold">
                    {creatorModalStats.followersCount.toLocaleString()}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/25">
                  <p className="text-[11px] text-amber-200/80">Prom King / Queen</p>
                  <p className="text-base font-extrabold text-amber-300">
                    {creatorModalStats.crownCount}x Crowned
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#25D366]/12 border border-[#25D366]/25">
                  <p className="text-[11px] text-[#25D366]">Gifts Received</p>
                  <p className="text-base font-extrabold text-[#25D366]">
                    {creatorModalStats.totalGiftsUgx.toLocaleString()} UGX
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-white/75">
                  Videos ({creatorModalStats.videos.length})
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {creatorModalStats.videos.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        const slideIdx = slides.findIndex(
                          (s) => s.kind === 'video' && s.video.id === v.id
                        );
                        setProfileModalUid(null);
                        if (slideIdx >= 0) {
                          scrollToSlide(slideIdx);
                        }
                      }}
                      className="aspect-[9/14] rounded-xl overflow-hidden bg-black border border-white/10 relative cursor-pointer"
                    >
                      {v.thumbnailUrl ? (
                        <img
                          src={v.thumbnailUrl}
                          alt={v.caption || 'Video'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ResolvedVideo
                          rawSrc={v.videoUrl}
                          muted
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold flex items-center gap-0.5">
                        <Play className="w-2.5 h-2.5 fill-current" />
                        {formatCompactCount(v.viewsCount)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Owner Admin Panel (Mukisa Samuel - mirexapp2@gmail.com) */}
      {adminPanelOpen && isOwnerAdmin && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setAdminPanelOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#12161B] border border-amber-500/35 rounded-t-3xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-amber-500 to-yellow-500 text-[#231702] flex items-center justify-between shrink-0">
              <div>
                <h4 className="font-extrabold text-base flex items-center gap-2">
                  <Crown className="w-5 h-5" />
                  <span>Mirex Owner Admin Panel</span>
                </h4>
                <p className="text-[11px] font-semibold">
                  {MIREX_OWNER_NAME} · Earnings, Sponsored Ads &amp; Safety
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminPanelOpen(false)}
                className="p-1.5 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-5">
              {/* Revenue Overview */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30">
                  <p className="text-[10.5px] text-amber-200/80">Total Owner</p>
                  <p className="text-sm font-extrabold text-amber-300">
                    {ownerRevenueSummary.totalOwnerUgx.toLocaleString()} UGX
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/6 border border-white/10">
                  <p className="text-[10.5px] text-white/60">20% Gift Cut</p>
                  <p className="text-sm font-extrabold">
                    {ownerRevenueSummary.giftCommissionsUgx.toLocaleString()} UGX
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/6 border border-white/10">
                  <p className="text-[10.5px] text-white/60">Boosts (10k/=)</p>
                  <p className="text-sm font-extrabold">
                    {ownerRevenueSummary.boostRevenueUgx.toLocaleString()} UGX
                  </p>
                </div>
              </div>

              {/* Sponsored Ads Manager */}
              <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-3">
                <p className="text-xs font-extrabold flex items-center gap-1.5 text-[#25D366]">
                  <Sparkles className="w-4 h-4" />
                  <span>Create Sponsored Ad (Plays every 3 videos)</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={adSponsor}
                    onChange={(e) => setAdSponsor(e.target.value)}
                    placeholder="Sponsor Name"
                    className="h-10 px-3 rounded-xl bg-white/6 border border-white/10 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                    placeholder="Ad Headline"
                    className="h-10 px-3 rounded-xl bg-white/6 border border-white/10 text-xs text-white focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={adSubtitle}
                  onChange={(e) => setAdSubtitle(e.target.value)}
                  placeholder="Short description / offer"
                  className="w-full h-10 px-3 rounded-xl bg-white/6 border border-white/10 text-xs text-white focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={adCtaLabel}
                    onChange={(e) => setAdCtaLabel(e.target.value)}
                    placeholder="CTA Label (Learn More)"
                    className="h-10 px-3 rounded-xl bg-white/6 border border-white/10 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="url"
                    value={adCtaUrl}
                    onChange={(e) => setAdCtaUrl(e.target.value)}
                    placeholder="https://sponsor-link.com"
                    className="h-10 px-3 rounded-xl bg-white/6 border border-white/10 text-xs text-white focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={adMediaType}
                    onChange={(e) =>
                      setAdMediaType(e.target.value === 'video' ? 'video' : 'image')
                    }
                    className="h-10 px-3 rounded-xl bg-white/6 border border-white/10 text-xs text-white"
                  >
                    <option value="image">Image Ad</option>
                    <option value="video">Video Ad</option>
                  </select>
                  <input
                    type="file"
                    accept={adMediaType === 'video' ? 'video/*' : 'image/*'}
                    onChange={(e) => setAdMediaFile(e.target.files?.[0] || null)}
                    className="flex-1 text-xs text-white/75"
                  />
                </div>
                <button
                  type="button"
                  disabled={adCreating}
                  onClick={() => void handleCreateAdSubmit()}
                  className="w-full py-2.5 rounded-xl bg-[#25D366] text-[#052814] font-extrabold text-xs cursor-pointer disabled:opacity-50"
                >
                  {adCreating ? 'Publishing Ad...' : 'Publish Sponsored Ad'}
                </button>

                {allAds.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    {allAds.map((ad) => (
                      <div
                        key={ad.id}
                        className="p-2.5 rounded-xl bg-white/5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">
                            {ad.sponsorName} · {ad.title}
                          </p>
                          <p className="text-[10.5px] text-white/55 truncate">
                            {ad.active ? 'Active' : 'Paused'} · {ad.ctaUrl}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void onToggleAdActive(ad)}
                            className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold cursor-pointer"
                          >
                            {ad.active ? 'Pause' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteAd(ad.id)}
                            className="p-1.5 rounded-lg bg-rose-500/20 text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Safety Reports Moderation */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-white/80">
                  Safety Reports ({reports.length})
                </p>
                {reports.length === 0 ? (
                  <p className="text-xs text-white/50">No open video reports.</p>
                ) : (
                  <div className="space-y-1.5">
                    {reports.slice(0, 15).map((r) => {
                      const vid = videos.find((v) => v.id === r.videoId);
                      return (
                        <div
                          key={r.id}
                          className="p-2.5 rounded-xl bg-white/5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{r.reason}</p>
                            <p className="text-[10.5px] text-white/55 truncate">
                              Video: {vid?.caption || r.videoId}
                            </p>
                          </div>
                          {vid && (
                            <button
                              type="button"
                              onClick={() => void onDeleteVideo(vid)}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/25 text-rose-200 text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Delete Video
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent Owner Revenue Ledger */}
              {ownerLedger.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-white/80">
                    Recent Revenue Ledger
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {ownerLedger.slice(0, 20).map((entry) => (
                      <div
                        key={entry.id}
                        className="p-2.5 rounded-xl bg-white/5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate text-white/85">{entry.description}</span>
                        <span className="font-extrabold text-[#25D366] shrink-0">
                          +{entry.amountUgx.toLocaleString()} UGX
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Trending Sounds Sheet */}
      {trendingSoundsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setTrendingSoundsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12161B] border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[80vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Music className="w-5 h-5 text-[#25D366]" />
                <h4 className="font-extrabold text-sm">Trending Sounds on Mirex</h4>
              </div>
              <button
                type="button"
                onClick={() => setTrendingSoundsOpen(false)}
                className="p-1.5 rounded-full bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/8">
              {trendingSounds.map(({ track, count }) => (
                <div
                  key={track.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSoundFilter({ id: track.id, title: track.title });
                      setTrendingSoundsOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-sm font-bold text-white truncate">{track.title}</p>
                    <p className="text-xs text-white/60 truncate">
                      {track.artist} · {count > 0 ? `${count} video${count === 1 ? '' : 's'}` : track.category}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPresetMusicTrack(track);
                      setTrendingSoundsOpen(false);
                      setUploadOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#25D366] text-[#052814] text-xs font-extrabold shrink-0 cursor-pointer"
                  >
                    Use Sound
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
