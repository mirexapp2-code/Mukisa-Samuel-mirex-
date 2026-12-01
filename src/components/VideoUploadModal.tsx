import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Film,
  Loader2,
  Music,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Square,
  Type as TypeIcon,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BUILTIN_MUSIC_CATALOG, type BuiltinMusicTrack } from '../data/ugandanMusicFallback';
import type { DiscoverableGroup } from '../types/mirex';
import { extractVideoThumbnail } from '../hooks/useMirexTV';
import {
  formatFileSizeMB,
  MAX_TV_DURATION_SEC,
  MAX_TV_VIDEO_BYTES,
  MAX_TV_VIDEO_MB,
} from '../lib/videoMedia';

interface VideoUploadModalProps {
  open: boolean;
  onClose: () => void;
  officialGroups: DiscoverableGroup[];
  communityGroups: DiscoverableGroup[];
  initialVideoFile?: File | null;
  initialCaption?: string;
  initialMusicTrack?: BuiltinMusicTrack | null;
  onPublish: (input: {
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
  }) => Promise<void>;
  onAlsoPostStatus?: (input: {
    type: 'image' | 'text';
    mediaUrl?: string;
    caption: string;
    bgColor?: string;
  }) => Promise<void>;
}

const DURATION_OPTIONS: Array<{ sec: 15 | 30 | 60 | 180; label: string }> = [
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '1m' },
  { sec: 180, label: '3m' },
];

const VIDEO_FILTERS: Array<{ id: string; label: string; css: string }> = [
  { id: 'normal', label: 'Normal', css: 'none' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.45) contrast(1.08)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.24) saturate(1.25) brightness(1.04)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(15deg) saturate(1.15) contrast(1.06)' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.2)' },
  { id: 'cinema', label: 'Cinema', css: 'contrast(1.22) brightness(0.92) saturate(0.9)' },
];

const OVERLAY_COLORS = ['#FFFFFF', '#25D366', '#F59E0B', '#F43F5E', '#38BDF8'];

const QUICK_HASHTAGS = [
  '#MirexProm',
  '#ChicagoEmpire',
  '#Arsenal',
  '#ManUnited',
  '#Liverpool',
  '#32GangEmpire',
  '#KillerRoadEmpire',
  '#BusamagaTurfEmpire',
  '#Uganda',
];

export function VideoUploadModal({
  open,
  onClose,
  officialGroups,
  communityGroups,
  initialVideoFile = null,
  initialCaption = '',
  initialMusicTrack = null,
  onPublish,
  onAlsoPostStatus,
}: VideoUploadModalProps) {
  const [step, setStep] = useState<'source' | 'edit'>('source');
  const [durationLimitSec, setDurationLimitSec] = useState<15 | 30 | 60 | 180>(30);
  const [recording, setRecording] = useState(false);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [mediaBlob, setMediaBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [videoDurationSec, setVideoDurationSec] = useState<number>(30);

  const [caption, setCaption] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [filterCss, setFilterCss] = useState('none');
  const [playbackRate, setPlaybackRate] = useState(1);
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#FFFFFF');
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(30);
  const [alsoPostStatus, setAlsoPostStatus] = useState(false);

  const [selectedMusic, setSelectedMusic] = useState<BuiltinMusicTrack | null>(null);
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [musicQuery, setMusicQuery] = useState('');
  const [previewMusicMuted, setPreviewMusicMuted] = useState(false);

  const [activeEditorTool, setActiveEditorTool] = useState<
    'none' | 'filters' | 'speed' | 'text' | 'trim'
  >('none');
  const [publishing, setPublishing] = useState(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recordTimerRef = useRef<number | null>(null);

  const allGroups = useMemo(
    () => [...officialGroups, ...communityGroups],
    [communityGroups, officialGroups]
  );

  const stopCameraStream = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraReady(false);
    setRecording(false);
  };

  useEffect(() => {
    if (!open) {
      stopCameraStream();
      if (musicAudioRef.current) {
        musicAudioRef.current.pause();
      }
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setMediaBlob(null);
      setPreviewUrl('');
      setStep('source');
      setCaption('');
      setOverlayText('');
      setFilterCss('none');
      setPlaybackRate(1);
      setSelectedMusic(null);
      setMusicPickerOpen(false);
      setActiveEditorTool('none');
      setAlsoPostStatus(false);
      setErrorMsg(null);
      setUploadProgressLabel('');
      setPublishing(false);
      return;
    }

    if (initialMusicTrack) {
      setSelectedMusic(initialMusicTrack);
      setPreviewMusicMuted(false);
    }
    if (initialVideoFile) {
      const url = URL.createObjectURL(initialVideoFile);
      setMediaBlob(initialVideoFile);
      setPreviewUrl(url);
      setCaption(initialCaption || '');
      setStep('edit');
    } else if (initialCaption) {
      setCaption(initialCaption);
    }
  }, [open, initialVideoFile, initialCaption, initialMusicTrack]);

  // Sync camera stream when on source step
  useEffect(() => {
    if (!open || step !== 'source') {
      stopCameraStream();
      return;
    }
    let cancelled = false;
    setCameraError(null);
    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera recording is unavailable here. Pick a video from Gallery.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          await liveVideoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError('Camera permission denied or no camera detected. Use Pick from Gallery.');
        }
      }
    };
    void startCamera();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [open, step, facingMode]);

  // Sync preview video playbackRate and selected music
  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, step, previewUrl]);

  useEffect(() => {
    if (!open || step !== 'edit' || !selectedMusic?.previewUrl || previewMusicMuted) {
      musicAudioRef.current?.pause();
      return;
    }
    const audio = musicAudioRef.current;
    if (!audio) return;
    if (audio.src !== selectedMusic.previewUrl) {
      audio.src = selectedMusic.previewUrl;
    }
    audio.loop = true;
    audio.volume = 0.7;
    void audio.play().catch(() => {});
  }, [open, step, selectedMusic, previewMusicMuted]);

  const startRecording = () => {
    if (!mediaStreamRef.current || recording) return;
    setErrorMsg(null);
    chunksRef.current = [];
    const preferredTypes = [
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    try {
      const rec = mimeType
        ? new MediaRecorder(mediaStreamRef.current, { mimeType })
        : new MediaRecorder(mediaStreamRef.current);
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };
      rec.onstop = () => {
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setRecording(false);
        const blobType = rec.mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (blob.size > 0) {
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          const url = URL.createObjectURL(blob);
          setMediaBlob(blob);
          setPreviewUrl(url);
          setStep('edit');
        }
      };
      rec.start(250);
      setRecording(true);
      setRecordElapsed(0);
      const startedAt = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - startedAt) / 1000);
        setRecordElapsed(sec);
        if (sec >= durationLimitSec) {
          stopRecording();
        }
      }, 250);
    } catch {
      setErrorMsg('Could not start video recorder on this browser. Pick a video from Gallery.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleGalleryFile = (file?: File | null) => {
    if (!file) return;
    const isVideoMime =
      file.type.startsWith('video/') ||
      /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test(file.name || '');
    if (!isVideoMime) {
      setErrorMsg('Please select a video file (MP4, WebM, MOV, 3GP, MKV).');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);
    setMediaBlob(file);
    setPreviewUrl(url);
    setErrorMsg(null);
    setStep('edit');
  };

  const filteredSongs = useMemo(() => {
    const q = musicQuery.trim().toLowerCase();
    const list = q
      ? BUILTIN_MUSIC_CATALOG.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q)
        )
      : BUILTIN_MUSIC_CATALOG;
    return list.slice(0, 40);
  }, [musicQuery]);

  const handleSubmitPublish = async () => {
    if (!mediaBlob || publishing) return;
    setErrorMsg(null);
    setPublishing(true);
    setUploadProgressLabel(
      mediaBlob.size > MAX_TV_VIDEO_BYTES
        ? 'Compressing to 720p (max 10 MB)...'
        : 'Optimizing for fast streaming...'
    );
    try {
      const grp = allGroups.find((g) => g.id === selectedGroupId);
      await onPublish({
        mediaBlob,
        caption,
        groupId: grp ? grp.id : '',
        groupTitle: grp ? grp.title : '',
        durationLimitSec,
        filterCss,
        playbackRate,
        overlayText,
        overlayColor,
        musicTrackId: selectedMusic?.id || '',
        musicTitle: selectedMusic?.title || '',
        musicArtist: selectedMusic?.artist || '',
        musicPreviewUrl: selectedMusic?.previewUrl || '',
        trimStartSec,
        trimEndSec,
        onProgress: (stage, pct) => {
          if (stage === 'compressing') {
            setUploadProgressLabel(`Compressing <=720p · 10 MB... ${pct}%`);
          } else if (stage === 'uploading') {
            setUploadProgressLabel(`Uploading to CDN... ${pct}%`);
          } else {
            setUploadProgressLabel('Saving to Mirex Vibes...');
          }
        },
      });

      if (alsoPostStatus && onAlsoPostStatus) {
        const thumb = await extractVideoThumbnail(mediaBlob);
        if (thumb) {
          await onAlsoPostStatus({
            type: 'image',
            mediaUrl: thumb,
            caption: caption.trim() || 'Posted a new video on Mirex Vibes!',
          });
        } else {
          await onAlsoPostStatus({
            type: 'text',
            caption: caption.trim() || 'Just uploaded a new video on Mirex Vibes!',
            bgColor: '#075E54',
          });
        }
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish video.');
    } finally {
      setPublishing(false);
      setUploadProgressLabel('');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#090B0E] text-white flex flex-col">
      <audio ref={musicAudioRef} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          handleGalleryFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Studio Header */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 shrink-0 bg-[#0D1116]">
        <button
          type="button"
          onClick={step === 'edit' ? () => setStep('source') : onClose}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
          aria-label="Close video studio"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center">
          <p className="text-sm font-extrabold tracking-tight">
            {step === 'source' ? 'Record or Pick Video' : 'Edit & Post to Mirex Vibes'}
          </p>
          <p className="text-[11px] text-white/60">
            Max {DURATION_OPTIONS.find((d) => d.sec === durationLimitSec)?.label} · Max 720p · {MAX_TV_VIDEO_MB} MB
          </p>
        </div>

        {step === 'edit' ? (
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handleSubmitPublish()}
            className="px-4 h-10 rounded-full bg-[#25D366] text-[#052814] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{publishing ? 'Posting...' : 'Post'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
            title="Flip Camera"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        )}
      </div>

      {step === 'source' ? (
        <div className="flex-1 relative flex flex-col justify-between overflow-hidden bg-black">
          <video
            ref={liveVideoRef}
            muted
            playsInline
            autoPlay
            className="absolute inset-0 w-full h-full object-cover"
          />

          {!cameraReady && (
            <div className="relative z-10 m-auto max-w-xs p-5 rounded-2xl bg-[#12161B]/90 border border-white/10 text-center space-y-3">
              <Camera className="w-9 h-9 text-[#25D366] mx-auto" />
              <p className="text-xs text-white/80">
                {cameraError || 'Starting camera... or pick any video from your phone gallery.'}
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 rounded-xl bg-[#25D366] text-[#052814] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Pick Video from Gallery
              </button>
            </div>
          )}

          {/* Duration selector */}
          <div className="relative z-10 pt-4 flex justify-center">
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  disabled={recording}
                  onClick={() => {
                    setDurationLimitSec(opt.sec);
                    setTrimEndSec(opt.sec);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    durationLimitSec === opt.sec
                      ? 'bg-white text-black'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="relative z-10 mx-4 px-3 py-2 rounded-xl bg-rose-500/85 text-xs font-semibold text-white text-center">
              {errorMsg}
            </div>
          )}

          {/* Bottom Capture Controls */}
          <div className="relative z-10 pb-8 pt-4 px-6 bg-gradient-to-t from-black/90 via-black/40 to-transparent flex items-center justify-between">
            <button
              type="button"
              disabled={recording}
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-1 text-white/90 hover:text-white cursor-pointer disabled:opacity-40"
            >
              <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
                <Film className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold">Gallery</span>
            </button>

            <div className="flex flex-col items-center gap-2">
              {recording && (
                <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-[11px] font-bold tabular-nums">
                  {recordElapsed}s / {durationLimitSec}s
                </span>
              )}
              <button
                type="button"
                disabled={!cameraReady && !recording}
                onClick={() => (recording ? stopRecording() : startRecording())}
                className={`w-20 h-20 rounded-full border-4 border-white flex items-center justify-center cursor-pointer transition-transform ${
                  recording ? 'scale-105 bg-black/30' : 'bg-white/15 hover:scale-105'
                } disabled:opacity-40`}
                aria-label={recording ? 'Stop recording' : 'Start recording'}
              >
                {recording ? (
                  <Square className="w-7 h-7 text-rose-500 fill-rose-500" />
                ) : (
                  <span className="w-14 h-14 rounded-full bg-rose-500" />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMusicPickerOpen(true)}
              className="flex flex-col items-center gap-1 text-white/90 hover:text-white cursor-pointer"
            >
              <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
                <Music className="w-5 h-5 text-[#25D366]" />
              </span>
              <span className="text-[11px] font-semibold truncate max-w-[68px]">
                {selectedMusic ? selectedMusic.title : 'Add Music'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        /* Editor & Caption Step */
        <div className="flex-1 overflow-y-auto bg-[#090B0E] p-4 space-y-4">
          <div className="max-w-lg mx-auto space-y-4">
            {/* Preview Card + Overlay */}
            <div className="relative rounded-2xl overflow-hidden bg-black border border-white/10 aspect-[9/14] max-h-[380px] mx-auto">
              <video
                ref={previewVideoRef}
                src={previewUrl}
                controls
                loop
                playsInline
                muted={Boolean(selectedMusic) && !previewMusicMuted}
                style={{ filter: filterCss }}
                onLoadedMetadata={(e) => {
                  const rawDur = Number(e.currentTarget.duration || 30);
                  const bounded = Math.max(1, Math.min(MAX_TV_DURATION_SEC, Math.round(rawDur)));
                  setVideoDurationSec(bounded);
                  setTrimStartSec(0);
                  setTrimEndSec(bounded);
                  if (bounded > durationLimitSec) {
                    const nextTier: 15 | 30 | 60 | 180 =
                      bounded <= 15 ? 15 : bounded <= 30 ? 30 : bounded <= 60 ? 60 : 180;
                    setDurationLimitSec(nextTier);
                  }
                }}
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  if (trimEndSec > trimStartSec && el.currentTime >= trimEndSec) {
                    el.currentTime = trimStartSec;
                  }
                }}
                className="w-full h-full object-cover"
              />
              {overlayText.trim() && (
                <div
                  className="pointer-events-none absolute inset-x-4 top-1/3 text-center px-3 py-1.5 rounded-xl bg-black/45 backdrop-blur-xs font-extrabold text-lg drop-shadow"
                  style={{ color: overlayColor }}
                >
                  {overlayText}
                </div>
              )}
              {selectedMusic && (
                <button
                  type="button"
                  onClick={() => setPreviewMusicMuted((m) => !m)}
                  className="absolute top-3 left-3 px-3 py-1.5 rounded-full bg-black/70 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {previewMusicMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#25D366]" />
                  )}
                  <span className="truncate max-w-[160px]">
                    🎵 {selectedMusic.title}
                  </span>
                </button>
              )}
            </div>

            {/* Editor Toolbar */}
            <div className="grid grid-cols-5 gap-1.5">
              <button
                type="button"
                onClick={() => setMusicPickerOpen(true)}
                className={`py-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  selectedMusic
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 bg-[#12161B] text-white/80'
                }`}
              >
                <Music className="w-4 h-4" />
                <span>Music</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveEditorTool((t) => (t === 'text' ? 'none' : 'text'))}
                className={`py-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  activeEditorTool === 'text' || overlayText
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 bg-[#12161B] text-white/80'
                }`}
              >
                <TypeIcon className="w-4 h-4" />
                <span>Text</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveEditorTool((t) => (t === 'filters' ? 'none' : 'filters'))}
                className={`py-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  activeEditorTool === 'filters' || filterCss !== 'none'
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 bg-[#12161B] text-white/80'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Filters</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveEditorTool((t) => (t === 'speed' ? 'none' : 'speed'))}
                className={`py-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  activeEditorTool === 'speed' || playbackRate !== 1
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 bg-[#12161B] text-white/80'
                }`}
              >
                <span className="text-xs font-extrabold">{playbackRate}x</span>
                <span>Speed</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveEditorTool((t) => (t === 'trim' ? 'none' : 'trim'))}
                className={`py-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  activeEditorTool === 'trim'
                    ? 'border-[#25D366] bg-[#25D366]/15 text-[#25D366]'
                    : 'border-white/10 bg-[#12161B] text-white/80'
                }`}
              >
                <Scissors className="w-4 h-4" />
                <span>Trim</span>
              </button>
            </div>

            {/* Active Tool Drawer */}
            {activeEditorTool === 'filters' && (
              <div className="p-3 rounded-2xl bg-[#12161B] border border-white/10 flex items-center gap-2 overflow-x-auto">
                {VIDEO_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterCss(f.css)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                      filterCss === f.css
                        ? 'bg-[#25D366] text-[#052814]'
                        : 'bg-white/8 text-white/80'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}

            {activeEditorTool === 'speed' && (
              <div className="p-3 rounded-2xl bg-[#12161B] border border-white/10 flex items-center justify-between gap-2">
                {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackRate(spd)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      playbackRate === spd
                        ? 'bg-[#25D366] text-[#052814]'
                        : 'bg-white/8 text-white/80'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            )}

            {activeEditorTool === 'text' && (
              <div className="p-3 rounded-2xl bg-[#12161B] border border-white/10 space-y-2.5">
                <input
                  type="text"
                  maxLength={140}
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="Write text to appear on video..."
                  className="w-full px-3 h-10 rounded-xl bg-black/50 border border-white/10 text-sm text-white focus:outline-none focus:border-[#25D366]"
                />
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/60">Color:</span>
                  {OVERLAY_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setOverlayColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        overlayColor === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {activeEditorTool === 'trim' && (
              <div className="p-3 rounded-2xl bg-[#12161B] border border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>Start: {trimStartSec}s</span>
                  <span>End: {trimEndSec}s (Max {videoDurationSec}s)</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, trimEndSec - 1)}
                  value={trimStartSec}
                  onChange={(e) => setTrimStartSec(Number(e.target.value))}
                  className="w-full accent-[#25D366]"
                />
                <input
                  type="range"
                  min={Math.min(videoDurationSec, trimStartSec + 1)}
                  max={videoDurationSec}
                  value={trimEndSec}
                  onChange={(e) => setTrimEndSec(Number(e.target.value))}
                  className="w-full accent-[#25D366]"
                />
              </div>
            )}

            {/* Caption + Hashtags */}
            <div className="space-y-2">
              <textarea
                rows={3}
                maxLength={400}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a caption & #hashtags like #MirexProm #ChicagoEmpire #Arsenal..."
                className="w-full p-3 rounded-2xl bg-[#12161B] border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#25D366]"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {QUICK_HASHTAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setCaption((prev) =>
                        prev.includes(tag) ? prev : `${prev.trim()} ${tag}`.trim()
                      )
                    }
                    className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-[#25D366]/20 text-[11px] font-semibold text-white/85 shrink-0 cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Group Tagging (Official 7 Groups + Community Groups) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-white/80">
                Link to Official or Community Group (Official 7 Groups show first in Feed)
              </label>
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#12161B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#25D366]"
              >
                <option value="">General Mirex Vibes Feed</option>
                {officialGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    ⭐ {g.title} (Official)
                  </option>
                ))}
                {communityGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    👥 {g.title} (Community)
                  </option>
                ))}
              </select>
            </div>

            {/* Also Post to Status */}
            {onAlsoPostStatus && (
              <label className="flex items-center justify-between p-3 rounded-2xl bg-[#12161B] border border-white/10 cursor-pointer">
                <span className="text-xs font-semibold text-white/90">
                  Also post highlight to my 24h Status
                </span>
                <input
                  type="checkbox"
                  checked={alsoPostStatus}
                  onChange={(e) => setAlsoPostStatus(e.target.checked)}
                  className="w-4 h-4 accent-[#25D366]"
                />
              </label>
            )}

            {mediaBlob && (
              <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-[11.5px] text-white/80 flex items-center justify-between gap-2">
                <span>
                  Size: <strong className="text-white">{formatFileSizeMB(mediaBlob.size)}</strong> (Max 720p · {MAX_TV_VIDEO_MB} MB)
                </span>
                {mediaBlob.size > MAX_TV_VIDEO_BYTES ? (
                  <span className="text-amber-300 font-bold">
                    Auto-compresses &le;{MAX_TV_VIDEO_MB} MB
                  </span>
                ) : (
                  <span className="text-[#25D366] font-bold">
                    Fast mobile-ready size
                  </span>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={publishing}
              onClick={() => void handleSubmitPublish()}
              className="w-full py-3.5 rounded-2xl bg-[#25D366] hover:brightness-95 text-[#052814] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{publishing ? uploadProgressLabel || 'Uploading Video...' : 'Post to Mirex Vibes'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Music Picker Modal */}
      {musicPickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMusicPickerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12161B] border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[82vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h4 className="font-bold text-sm">Add Sound from Mirex Music</h4>
              <button
                type="button"
                onClick={() => setMusicPickerOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 border-b border-white/10 flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 px-3 h-10 rounded-xl bg-black/50 border border-white/10">
                <Search className="w-4 h-4 text-white/50" />
                <input
                  type="text"
                  value={musicQuery}
                  onChange={(e) => setMusicQuery(e.target.value)}
                  placeholder="Search Ugandan hits, Afrobeat, Amapiano..."
                  className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                />
              </div>
              {selectedMusic && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMusic(null);
                    setMusicPickerOpen(false);
                  }}
                  className="px-3 h-10 rounded-xl bg-rose-500/20 text-rose-300 text-xs font-bold cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/5">
              {filteredSongs.map((track) => {
                const chosen = selectedMusic?.id === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      setSelectedMusic(track);
                      setPreviewMusicMuted(false);
                      setMusicPickerOpen(false);
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/5 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{track.title}</p>
                      <p className="text-xs text-white/60 truncate">
                        {track.artist} · {track.category}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                        chosen
                          ? 'bg-[#25D366] text-[#052814]'
                          : 'bg-white/10 text-white'
                      }`}
                    >
                      {chosen ? 'Selected' : 'Use'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
