import { useEffect, useState } from 'react';

export const MAX_TV_VIDEO_MB = 10;
export const MAX_TV_VIDEO_BYTES = MAX_TV_VIDEO_MB * 1024 * 1024;
export const MAX_TV_VIDEO_DIMENSION = 720;
export const MAX_TV_DURATION_SEC = 180; // 3 minutes

export type VideoQualityMode = 'auto' | '240p' | '360p' | '720p';
export type ResolvedQualityTier = '240p' | '360p' | '720p';

interface NetworkInformationLike {
  effectiveType?: string;
  type?: string;
  downlink?: number;
  saveData?: boolean;
  addEventListener?: (type: 'change', listener: () => void) => void;
  removeEventListener?: (type: 'change', listener: () => void) => void;
}

const IDB_NAME = 'mirex_tv_media_db';
const IDB_VERSION = 1;
const IDB_STORE = 'videos';
const IDB_PREFIX = 'idb://';
const CACHE_KEY_PREFIX = 'url_cache_';

const memoryUrlCache = new Map<string, string>();
const warmingUrls = new Set<string>();

export function detectNetworkInfo(): {
  isWifi: boolean;
  isVerySlow: boolean;
  effectiveType: string;
  downlink: number;
  saveData: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { isWifi: false, isVerySlow: false, effectiveType: '3g', downlink: 1.5, saveData: false };
  }
  const conn = (navigator as unknown as { connection?: NetworkInformationLike }).connection;
  const effectiveType = String(conn?.effectiveType || '').toLowerCase();
  const connType = String(conn?.type || '').toLowerCase();
  const downlink = typeof conn?.downlink === 'number' ? conn.downlink : 0;
  const saveData = Boolean(conn?.saveData);

  const isVerySlow =
    saveData ||
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    (downlink > 0 && downlink < 0.85);

  // HD (720p) ONLY on confirmed WiFi/Ethernet (or explicit desktop fast connection >= 8 Mbps without cellular)
  const isWifi =
    !saveData &&
    (connType === 'wifi' ||
      connType === 'ethernet' ||
      (connType !== 'cellular' && effectiveType === '4g' && downlink >= 8));

  return {
    isWifi,
    isVerySlow,
    effectiveType: effectiveType || (isWifi ? 'wifi' : '3g'),
    downlink,
    saveData,
  };
}

export function useNetworkConnectionState() {
  const [net, setNet] = useState(() => detectNetworkInfo());

  useEffect(() => {
    const update = () => setNet(detectNetworkInfo());
    update();
    const conn = (navigator as unknown as { connection?: NetworkInformationLike }).connection;
    conn?.addEventListener?.('change', update);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      conn?.removeEventListener?.('change', update);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return net;
}

export function resolveAdaptiveQuality(
  mode: VideoQualityMode,
  stallCount: number,
  net: ReturnType<typeof detectNetworkInfo>,
  initialLowStart = false
): ResolvedQualityTier {
  if (mode !== 'auto') return mode;
  // Always start low-quality first on initial load or mobile data; step down immediately on any buffering stall
  if (stallCount >= 2 || net.isVerySlow) return '240p';
  if (stallCount === 1 || initialLowStart) return net.isWifi ? '360p' : '240p';
  return net.isWifi ? '720p' : '360p';
}

export function getAdaptiveVideoSrc(
  rawUrl: string,
  targetQuality: ResolvedQualityTier
): string {
  if (!rawUrl || rawUrl.startsWith(IDB_PREFIX) || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }

  // 1) Cloudinary adaptive transformations (low-data 240p/360p vs WiFi 720p)
  if (/res\.cloudinary\.com\/.+\/video\/upload\//i.test(rawUrl)) {
    const transform =
      targetQuality === '240p'
        ? 'f_auto,vc_auto,q_auto:low,w_320,br_280k'
        : targetQuality === '360p'
          ? 'f_auto,vc_auto,q_auto:eco,w_480,br_600k'
          : 'f_auto,vc_auto,q_auto:good,w_720';
    return rawUrl.replace(/\/video\/upload\/(?:[^/]+\/)?/, `/video/upload/${transform}/`);
  }

  // 2) Bunny Stream CDN multi-resolution MP4 / HLS adaptive endpoints
  if (/\.b-cdn\.net\//i.test(rawUrl)) {
    const targetFile =
      targetQuality === '240p'
        ? 'play_240p.mp4'
        : targetQuality === '360p'
          ? 'play_360p.mp4'
          : 'play_720p.mp4';
    if (/\/(playlist\.m3u8|play_\d+p\.mp4)$/i.test(rawUrl)) {
      return rawUrl.replace(/\/(playlist\.m3u8|play_\d+p\.mp4)$/i, `/${targetFile}`);
    }
  }

  // 3) Mirex Stream Server adaptive chunk size hint
  if (rawUrl.startsWith('/uploads/tv_videos/')) {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}q=${targetQuality}`;
  }

  return rawUrl;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function getStorageKeyForUrl(url: string): string {
  if (url.startsWith(IDB_PREFIX)) return url.slice(IDB_PREFIX.length);
  return `${CACHE_KEY_PREFIX}${url}`;
}

export async function cacheVideoBlobForUrl(url: string, blob: Blob): Promise<string> {
  if (!url || !(blob instanceof Blob) || blob.size === 0) return url;
  const existing = memoryUrlCache.get(url);
  if (existing) return existing;

  const objectUrl = URL.createObjectURL(blob);
  memoryUrlCache.set(url, objectUrl);

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, getStorageKeyForUrl(url));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    // Keep memory ObjectURL active for instant playback even if IndexedDB quota is full
  }
  return objectUrl;
}

export async function saveLocalVideoBlob(id: string, blob: Blob): Promise<string> {
  const key = `tv_video_${id}`;
  const uri = `${IDB_PREFIX}${key}`;
  const objectUrl = URL.createObjectURL(blob);
  memoryUrlCache.set(uri, objectUrl);

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    return objectUrl;
  }

  return uri;
}

export async function resolvePlayableMediaUrl(url: string): Promise<string> {
  if (!url) return '';

  const cached = memoryUrlCache.get(url);
  if (cached) return cached;

  const key = getStorageKeyForUrl(url);
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
    });
    db.close();

    if (blob instanceof Blob && blob.size > 0) {
      const objectUrl = URL.createObjectURL(blob);
      memoryUrlCache.set(url, objectUrl);
      return objectUrl;
    }
  } catch {
    // Ignore IndexedDB lookup failure
  }

  if (url.startsWith(IDB_PREFIX)) return '';
  return url;
}

export function warmVideoCache(url: string): void {
  if (!url || url.startsWith(IDB_PREFIX) || url.startsWith('blob:') || url.startsWith('data:')) return;
  if (memoryUrlCache.has(url) || warmingUrls.has(url)) return;
  if (!url.startsWith('http') && !url.startsWith('/uploads/')) return;

  warmingUrls.add(url);
  void fetch(url)
    .then((res) => {
      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('video/') && !ct.includes('octet-stream')) return null;
      return res.blob();
    })
    .then((blob) => {
      if (blob && blob.size > 0 && blob.size <= MAX_TV_VIDEO_BYTES) {
        return cacheVideoBlobForUrl(url, blob);
      }
      return undefined;
    })
    .catch(() => {})
    .finally(() => {
      warmingUrls.delete(url);
    });
}

export function getCachedPlayableMediaUrl(url: string): string {
  if (!url) return '';
  const mem = memoryUrlCache.get(url);
  if (mem) return mem;
  if (!url.startsWith(IDB_PREFIX)) return url;
  return '';
}

export function useResolvedMediaState(url: string): {
  src: string;
  resolving: boolean;
  unresolvable: boolean;
} {
  const [state, setState] = useState<{
    src: string;
    resolving: boolean;
    unresolvable: boolean;
  }>(() => {
    if (!url) return { src: '', resolving: false, unresolvable: true };
    const cached = getCachedPlayableMediaUrl(url);
    if (cached) return { src: cached, resolving: false, unresolvable: false };
    return { src: '', resolving: true, unresolvable: false };
  });

  useEffect(() => {
    if (!url) {
      setState({ src: '', resolving: false, unresolvable: true });
      return;
    }
    const cached = memoryUrlCache.get(url);
    if (cached) {
      setState({ src: cached, resolving: false, unresolvable: false });
      return;
    }
    if (!url.startsWith(IDB_PREFIX)) {
      setState({ src: url, resolving: false, unresolvable: false });
      return;
    }
    let cancelled = false;
    setState({ src: '', resolving: true, unresolvable: false });
    void resolvePlayableMediaUrl(url).then((res) => {
      if (cancelled) return;
      if (res) {
        setState({ src: res, resolving: false, unresolvable: false });
      } else {
        setState({ src: '', resolving: false, unresolvable: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return state;
}

export function useResolvedMediaUrl(url: string): string {
  return useResolvedMediaState(url).src;
}

async function getVideoMetadata(blob: Blob): Promise<{
  width: number;
  height: number;
  durationSec: number;
}> {
  if (typeof document === 'undefined') {
    return { width: 720, height: 1280, durationSec: 30 };
  }
  const tmpUrl = URL.createObjectURL(blob);
  const tmpVid = document.createElement('video');
  tmpVid.preload = 'metadata';
  tmpVid.muted = true;
  tmpVid.playsInline = true;
  tmpVid.src = tmpUrl;
  try {
    return await new Promise((resolve) => {
      const t = window.setTimeout(
        () => resolve({ width: 720, height: 1280, durationSec: 30 }),
        4500
      );
      tmpVid.onloadedmetadata = () => {
        window.clearTimeout(t);
        resolve({
          width: tmpVid.videoWidth || 720,
          height: tmpVid.videoHeight || 1280,
          durationSec:
            Number.isFinite(tmpVid.duration) && tmpVid.duration > 0 ? tmpVid.duration : 30,
        });
      };
      tmpVid.onerror = () => {
        window.clearTimeout(t);
        resolve({ width: 720, height: 1280, durationSec: 30 });
      };
    });
  } finally {
    URL.revokeObjectURL(tmpUrl);
  }
}

async function transcodeVideoPass(params: {
  blob: Blob;
  maxShortAxis: number;
  fps: number;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  maxDurationSec: number;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  const {
    blob,
    maxShortAxis,
    fps,
    videoBitsPerSecond,
    audioBitsPerSecond,
    maxDurationSec,
    onProgress,
  } = params;

  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    return blob;
  }

  const srcUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.src = srcUrl;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';

  let audioCtx: AudioContext | null = null;
  let drawTimer: number | null = null;
  let rafId: number | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video metadata timeout')), 12000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode video for compression'));
      };
    });

    const rawDuration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 60;
    const effectiveDuration = Math.min(rawDuration, maxDurationSec);

    const srcW = video.videoWidth || 720;
    const srcH = video.videoHeight || 1280;
    const shortSide = Math.min(srcW, srcH);
    const longSide = Math.max(srcW, srcH);
    const maxLongAxis = Math.round((maxShortAxis * 16) / 9);
    const scale = Math.min(1, maxShortAxis / Math.max(1, shortSide), maxLongAxis / Math.max(1, longSide));
    const width = Math.max(2, Math.round((srcW * scale) / 2) * 2);
    const height = Math.max(2, Math.round((srcH * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') {
      return blob;
    }

    const canvasStream = canvas.captureStream(fps);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        dest.stream.getAudioTracks().forEach((t) => combinedTracks.push(t));
      } else {
        video.muted = true;
      }
    } catch {
      video.muted = true;
    }

    const combinedStream = new MediaStream(combinedTracks);
    const mimeCandidates = [
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm',
      'video/mp4',
    ];
    const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond,
      audioBitsPerSecond,
      ...(selectedMime ? { mimeType: selectedMime } : {}),
    };
    const recorder = new MediaRecorder(combinedStream, recorderOptions);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const resultBlob = await new Promise<Blob>((resolve, reject) => {
      let finished = false;
      const cleanupTimers = () => {
        if (drawTimer !== null) {
          window.clearInterval(drawTimer);
          drawTimer = null;
        }
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      recorder.onstop = () => {
        cleanupTimers();
        if (finished) return;
        finished = true;
        const out = new Blob(chunks, {
          type: (recorder.mimeType || selectedMime || 'video/webm').split(';')[0],
        });
        resolve(out.size > 0 ? out : blob);
      };

      recorder.onerror = () => {
        cleanupTimers();
        if (finished) return;
        finished = true;
        reject(new Error('MediaRecorder compression error'));
      };

      const stopRecording = () => {
        if (finished) return;
        cleanupTimers();
        try {
          video.pause();
        } catch {
          // ignore
        }
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
      };

      const renderFrame = () => {
        if (finished) return;
        if (video.ended || video.currentTime >= effectiveDuration) {
          onProgress?.(99);
          stopRecording();
          return;
        }
        try {
          ctx.drawImage(video, 0, 0, width, height);
        } catch {
          // ignore draw frame glitch
        }
        const pct = Math.min(99, Math.max(1, Math.round((video.currentTime / effectiveDuration) * 100)));
        onProgress?.(pct);
      };

      video.onended = () => {
        onProgress?.(99);
        stopRecording();
      };

      recorder.start(400);
      video.currentTime = 0;
      void video.play().catch(() => {
        video.muted = true;
        void video.play().catch(stopRecording);
      });

      drawTimer = window.setInterval(renderFrame, Math.round(1000 / fps));
    });

    combinedTracks.forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });

    return resultBlob.size > 0 && (resultBlob.size < blob.size || maxShortAxis <= MAX_TV_VIDEO_DIMENSION)
      ? resultBlob
      : blob;
  } catch {
    return blob;
  } finally {
    if (drawTimer !== null) window.clearInterval(drawTimer);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
    URL.revokeObjectURL(srcUrl);
  }
}

export async function compressVideoToMaxBytes(
  blob: Blob,
  maxBytes = MAX_TV_VIDEO_BYTES,
  maxDurationSec = MAX_TV_DURATION_SEC,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const meta = await getVideoMetadata(blob);
  const shortSide = Math.min(meta.width, meta.height);
  const needsResolutionCap = shortSide > MAX_TV_VIDEO_DIMENSION;
  const needsSizeCap = blob.size > maxBytes;

  if (!needsSizeCap && !needsResolutionCap) {
    onProgress?.(100);
    return blob;
  }

  const durationSec = Math.min(Math.max(3, meta.durationSec), maxDurationSec);
  const targetBytes = Math.floor(maxBytes * 0.82); // Leave margin safely <= 10 MB
  const totalBitsPerSec = Math.floor((targetBytes * 8) / durationSec);
  const audioBps = totalBitsPerSec > 400_000 ? 64_000 : 48_000;
  const videoBps = Math.max(240_000, Math.min(1_500_000, totalBitsPerSec - audioBps));

  // Pass 1: Max 720p, <= 10 MB
  const firstPass = await transcodeVideoPass({
    blob,
    maxShortAxis: MAX_TV_VIDEO_DIMENSION,
    fps: 24,
    videoBitsPerSecond: videoBps,
    audioBitsPerSecond: audioBps,
    maxDurationSec,
    onProgress,
  });

  if (firstPass.size <= maxBytes) {
    onProgress?.(100);
    return firstPass;
  }

  // Pass 2: 480p fast cellular pass
  const secondPass = await transcodeVideoPass({
    blob: firstPass.size < blob.size ? firstPass : blob,
    maxShortAxis: 480,
    fps: 20,
    videoBitsPerSecond: Math.max(200_000, Math.floor(videoBps * 0.55)),
    audioBitsPerSecond: 48_000,
    maxDurationSec,
    onProgress,
  });

  if (secondPass.size <= maxBytes) {
    onProgress?.(100);
    return secondPass;
  }

  // Pass 3: 360p ultra-compact pass to guarantee <= 10 MB
  const thirdPass = await transcodeVideoPass({
    blob: secondPass.size < firstPass.size ? secondPass : firstPass,
    maxShortAxis: 360,
    fps: 16,
    videoBitsPerSecond: 180_000,
    audioBitsPerSecond: 32_000,
    maxDurationSec,
    onProgress,
  });

  onProgress?.(100);
  const candidates = [firstPass, secondPass, thirdPass].sort((a, b) => a.size - b.size);
  return candidates[0];
}

export function formatFileSizeMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${mb.toFixed(1)} MB` : `${mb.toFixed(2)} MB`;
}
