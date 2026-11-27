import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl: string;
  previewUrl: string;
  durationSec: number;
  category?: string;
}

export type MusicCategoryId =
  | 'uganda'
  | 'afrobeat'
  | 'gospel'
  | 'amapiano'
  | 'oldschool'
  | 'playlist';

const PLAYLIST_STORAGE_KEY = 'mirex_music_playlist_v1';

interface MusicContextValue {
  tracks: MusicTrack[];
  playlist: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  activeCategory: MusicCategoryId;
  searchQuery: string;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: boolean;
  miniOpen: boolean;
  fullOpen: boolean;
  musicWhileChatting: boolean;
  setMusicWhileChatting: (enabled: boolean) => void;
  setActiveCategory: (cat: MusicCategoryId) => void;
  setSearchQuery: (q: string) => void;
  searchTracks: (q?: string, cat?: MusicCategoryId) => Promise<void>;
  playTrack: (track: MusicTrack, sourceList?: MusicTrack[]) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  toggleInPlaylist: (track: MusicTrack) => void;
  isInPlaylist: (trackId: string) => boolean;
  openFullPlayer: () => void;
  closeFullPlayer: () => void;
  closeMiniPlayer: () => void;
}

const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({
  children,
  musicWhileChattingEnabled = true,
  onToggleMusicSetting,
}: {
  children: ReactNode;
  musicWhileChattingEnabled?: boolean;
  onToggleMusicSetting?: (enabled: boolean) => void;
}) {
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [playlist, setPlaylist] = useState<MusicTrack[]>(() => {
    try {
      const raw = localStorage.getItem(PLAYLIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as MusicTrack[]) : [];
    } catch {
      return [];
    }
  });
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategoryState] = useState<MusicCategoryId>('uganda');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [miniOpen, setMiniOpen] = useState(false);
  const [fullOpen, setFullOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const interruptedByRef = useRef<'call' | 'voice' | null>(null);
  const isPlayingRef = useRef(false);
  const currentTrackRef = useRef<MusicTrack | null>(null);
  const queueRef = useRef<MusicTrack[]>([]);
  const shuffleRef = useRef(false);
  const repeatRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);

  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(playlist));
    } catch {
      // Ignore storage limits
    }
  }, [playlist]);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.volume = volume;
      audioRef.current = audio;
    }
    return audioRef.current;
  }, [volume]);

  const playTrack = useCallback(
    (track: MusicTrack, sourceList?: MusicTrack[]) => {
      if (!musicWhileChattingEnabled) {
        onToggleMusicSetting?.(true);
      }
      const audio = ensureAudio();
      if (sourceList && sourceList.length > 0) {
        setQueue(sourceList);
      } else if (queueRef.current.length === 0) {
        setQueue(tracks.length > 0 ? tracks : [track]);
      }

      interruptedByRef.current = null;
      setCurrentTrack(track);
      setMiniOpen(true);
      setCurrentTime(0);
      setDuration(track.durationSec || 30);

      if (audio.src !== track.previewUrl) {
        audio.src = track.previewUrl;
      }
      audio.volume = volume;
      window.dispatchEvent(new CustomEvent('mirex-music-playing'));
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setError(null);
        })
        .catch(() => {
          setIsPlaying(false);
          setError('Tap Play to start audio playback.');
        });
    },
    [ensureAudio, musicWhileChattingEnabled, onToggleMusicSetting, tracks, volume]
  );

  const stepTrack = useCallback(
    (dir: 1 | -1) => {
      const list = queueRef.current.length > 0 ? queueRef.current : tracks;
      if (list.length === 0) return;
      const cur = currentTrackRef.current;
      if (!cur) {
        playTrack(list[0], list);
        return;
      }
      if (shuffleRef.current && list.length > 1) {
        const candidates = list.filter((t) => t.id !== cur.id);
        const pick = candidates[Math.floor(Math.random() * candidates.length)] || list[0];
        playTrack(pick, list);
        return;
      }
      const idx = list.findIndex((t) => t.id === cur.id);
      const nextIdx =
        idx === -1 ? 0 : (idx + dir + list.length) % list.length;
      playTrack(list[nextIdx], list);
    },
    [playTrack, tracks]
  );

  // Wire global audio events once
  useEffect(() => {
    const audio = ensureAudio();
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onMeta = () => {
      if (audio.duration && Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      if (repeatRef.current) {
        audio.currentTime = 0;
        void audio.play().catch(() => setIsPlaying(false));
      } else {
        stepTrack(1);
      }
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);

    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
    };
  }, [ensureAudio, stepTrack]);

  // Pause automatically during incoming/active calls or voice message playback
  useEffect(() => {
    const handleCallAudio = (e: Event) => {
      const active = Boolean((e as CustomEvent<{ active?: boolean }>).detail?.active);
      const audio = audioRef.current;
      if (!audio) return;
      if (active) {
        if (isPlayingRef.current) {
          interruptedByRef.current = 'call';
          audio.pause();
        }
      } else if (interruptedByRef.current === 'call' && currentTrackRef.current) {
        interruptedByRef.current = null;
        void audio.play().catch(() => {});
      }
    };

    const handleVoiceAudio = (e: Event) => {
      const playing = Boolean((e as CustomEvent<{ playing?: boolean }>).detail?.playing);
      const audio = audioRef.current;
      if (!audio) return;
      if (playing) {
        if (isPlayingRef.current) {
          interruptedByRef.current = 'voice';
          audio.pause();
        }
      } else if (interruptedByRef.current === 'voice' && currentTrackRef.current) {
        interruptedByRef.current = null;
        void audio.play().catch(() => {});
      }
    };

    window.addEventListener('mirex-call-audio-state', handleCallAudio);
    window.addEventListener('mirex-voice-audio-state', handleVoiceAudio);
    return () => {
      window.removeEventListener('mirex-call-audio-state', handleCallAudio);
      window.removeEventListener('mirex-voice-audio-state', handleVoiceAudio);
    };
  }, []);

  // If setting turned OFF while open, stop music cleanly
  useEffect(() => {
    if (!musicWhileChattingEnabled && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      setMiniOpen(false);
      setFullOpen(false);
    }
  }, [musicWhileChattingEnabled]);

  const searchTracks = useCallback(
    async (q = searchQuery, cat: MusicCategoryId = activeCategory) => {
      if (cat === 'playlist') {
        setError(null);
        return;
      }
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        params.set('category', cat);
        const res = await fetch(`/api/music/search?${params.toString()}`);
        const data = (await res.json()) as { tracks?: MusicTrack[]; error?: string };
        if (!res.ok) {
          setError(data.error || 'Could not load tracks.');
        } else {
          setTracks(Array.isArray(data.tracks) ? data.tracks : []);
        }
      } catch {
        setError('Offline or unable to reach music catalog.');
      } finally {
        setIsLoading(false);
      }
    },
    [activeCategory, searchQuery]
  );

  const setActiveCategory = useCallback(
    (cat: MusicCategoryId) => {
      setActiveCategoryState(cat);
      if (cat !== 'playlist') {
        void searchTracks('', cat);
      }
    },
    [searchTracks]
  );

  const togglePlayPause = useCallback(() => {
    const audio = ensureAudio();
    if (!currentTrackRef.current) {
      const first = (activeCategory === 'playlist' ? playlist : tracks)[0];
      if (first) playTrack(first, activeCategory === 'playlist' ? playlist : tracks);
      return;
    }
    if (isPlayingRef.current) {
      interruptedByRef.current = null;
      audio.pause();
    } else {
      interruptedByRef.current = null;
      window.dispatchEvent(new CustomEvent('mirex-music-playing'));
      void audio.play().catch(() => {});
    }
  }, [activeCategory, ensureAudio, playTrack, playlist, tracks]);

  const seekTo = useCallback(
    (sec: number) => {
      const audio = ensureAudio();
      audio.currentTime = Math.max(0, Math.min(sec, duration || 30));
      setCurrentTime(audio.currentTime);
    },
    [duration, ensureAudio]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setVolumeState(clamped);
      if (audioRef.current) {
        audioRef.current.volume = clamped;
      }
    },
    []
  );

  const toggleInPlaylist = useCallback((track: MusicTrack) => {
    setPlaylist((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      return exists ? prev.filter((t) => t.id !== track.id) : [track, ...prev];
    });
  }, []);

  const isInPlaylist = useCallback(
    (trackId: string) => playlist.some((t) => t.id === trackId),
    [playlist]
  );

  const openFullPlayer = useCallback(() => {
    setFullOpen(true);
    if (tracks.length === 0 && activeCategory !== 'playlist') {
      void searchTracks(searchQuery, activeCategory);
    }
  }, [activeCategory, searchQuery, searchTracks, tracks.length]);

  const closeFullPlayer = useCallback(() => setFullOpen(false), []);

  const closeMiniPlayer = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    interruptedByRef.current = null;
    setIsPlaying(false);
    setMiniOpen(false);
    setFullOpen(false);
  }, []);

  return (
    <MusicContext.Provider
      value={{
        tracks,
        playlist,
        currentTrack,
        isPlaying,
        isLoading,
        error,
        activeCategory,
        searchQuery,
        currentTime,
        duration,
        volume,
        shuffle,
        repeat,
        miniOpen,
        fullOpen,
        musicWhileChatting: musicWhileChattingEnabled,
        setMusicWhileChatting: (v) => onToggleMusicSetting?.(v),
        setActiveCategory,
        setSearchQuery,
        searchTracks,
        playTrack,
        togglePlayPause,
        nextTrack: () => stepTrack(1),
        prevTrack: () => stepTrack(-1),
        seekTo,
        setVolume,
        toggleShuffle: () => setShuffle((s) => !s),
        toggleRepeat: () => setRepeat((r) => !r),
        toggleInPlaylist,
        isInPlaylist,
        openFullPlayer,
        closeFullPlayer,
        closeMiniPlayer,
      }}
    >
      {children}
    </MusicContext.Provider>
  );
}

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) {
    throw new Error('useMusic must be used inside MusicProvider');
  }
  return ctx;
}
