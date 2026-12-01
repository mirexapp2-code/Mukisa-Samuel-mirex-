import { useEffect, useState } from 'react';

export const MAX_TV_VIDEO_MB = 100;
export const MAX_TV_VIDEO_BYTES = MAX_TV_VIDEO_MB * 1024 * 1024;
export const MAX_TV_DURATION_SEC = 180; // 3 minutes

const IDB_NAME = 'mirex_tv_media_db';
const IDB_VERSION = 1;
const IDB_STORE = 'videos';
const IDB_PREFIX = 'idb://';
const CACHE_KEY_PREFIX = 'url_cache_';

const memoryUrlCache = new Map<string, string>();
const warmingUrls = new Set<string>();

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
    // Even if IndexedDB quota/privacy blocks persistence, the cached ObjectURL works for this session.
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
  if (!url || url.startsWith(IDB_PREFIX)) return;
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

async function transcodeVideoPass(params: {
  blob: Blob;
  maxDimension: number;
  fps: number;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  maxDurationSec: number;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  const {
    blob,
    maxDimension,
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
    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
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

    // Route video audio silently through AudioContext into the recording stream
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

      recorder.start(500);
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

    return resultBlob.size > 0 && resultBlob.size < blob.size ? resultBlob : blob;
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
  if (blob.size <= maxBytes) {
    onProgress?.(100);
    return blob;
  }

  // Estimate duration quickly to compute target bitrate safely under maxBytes
  let durationSec = 90;
  try {
    const tmpUrl = URL.createObjectURL(blob);
    const tmpVid = document.createElement('video');
    tmpVid.preload = 'metadata';
    tmpVid.src = tmpUrl;
    await new Promise<void>((resolve) => {
      const t = window.setTimeout(() => resolve(), 4000);
      tmpVid.onloadedmetadata = () => {
        window.clearTimeout(t);
        if (Number.isFinite(tmpVid.duration) && tmpVid.duration > 0) {
          durationSec = Math.min(tmpVid.duration, maxDurationSec);
        }
        resolve();
      };
      tmpVid.onerror = () => {
        window.clearTimeout(t);
        resolve();
      };
    });
    URL.revokeObjectURL(tmpUrl);
  } catch {
    // fallback duration estimate
  }

  const targetBytes = Math.floor(maxBytes * 0.85);
  const totalBitsPerSec = Math.floor((targetBytes * 8) / Math.max(5, durationSec));
  const audioBps = totalBitsPerSec > 450_000 ? 96_000 : 64_000;
  const videoBps = Math.max(220_000, Math.min(2_800_000, totalBitsPerSec - audioBps));

  const firstPass = await transcodeVideoPass({
    blob,
    maxDimension: 720,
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

  // Second compact pass if still over maxBytes
  const secondPass = await transcodeVideoPass({
    blob: firstPass.size < blob.size ? firstPass : blob,
    maxDimension: 480,
    fps: 18,
    videoBitsPerSecond: Math.max(180_000, Math.floor(videoBps * 0.55)),
    audioBitsPerSecond: 48_000,
    maxDurationSec,
    onProgress,
  });

  onProgress?.(100);
  return secondPass.size < firstPass.size ? secondPass : firstPass;
}

export function formatFileSizeMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${mb.toFixed(1)} MB` : `${mb.toFixed(2)} MB`;
}
