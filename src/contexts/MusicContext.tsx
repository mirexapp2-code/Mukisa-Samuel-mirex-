import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BUILTIN_MUSIC_CATALOG,
  type BuiltinMusicTrack,
} from '../data/ugandanMusicFallback';

export type MusicTrack = BuiltinMusicTrack;

export type MusicCategoryId =
  | 'all'
  | 'amapiano'
  | 'afrobeat'
  | 'uganda'
  | 'gospel'
  | 'playlist';

export type MusicSourceMode = 'saved' | 'online';

const PLAYLIST_STORAGE_KEY = 'mirex_music_playlist_v2';
const LAST_TRACK_STORAGE_KEY = 'mirex_music_last_track_v2';
const PREVIEW_MAX_SECONDS = 60;

function toHttpsUrl(url?: string): string {
  if (!url) return '';
  return url.trim().replace(/^http:\/\//i, 'https://');
}

function getTrackMaxSeconds(track: MusicTrack | null): number {
  if (track && track.durationSec > 0) {
    return track.durationSec;
  }
  return PREVIEW_MAX_SECONDS;
}

function readLastPlayedTrack(): MusicTrack | null {
  try {
    const raw = localStorage.getItem(LAST_TRACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MusicTrack;
    if (parsed && parsed.id) {
      const match = BUILTIN_MUSIC_CATALOG.find((t) => t.id === parsed.id);
      if (match) return match;
      if (parsed.previewUrl && parsed.previewUrl.startsWith('https://')) {
        return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastPlayedTrack(track: MusicTrack) {
  try {
    localStorage.setItem(LAST_TRACK_STORAGE_KEY, JSON.stringify(track));
  } catch {
    // Ignore localStorage quota errors
  }
}

function filterCatalogTracks(
  q: string,
  cat: MusicCategoryId,
  savedPlaylist: MusicTrack[]
): MusicTrack[] {
  const query = q.trim().toLowerCase();

  if (cat === 'playlist') {
    if (!query) return savedPlaylist;
    return savedPlaylist.filter(
      (s) =>
        s.title.toLowerCase().includes(query) ||
        s.artist.toLowerCase().includes(query) ||
        (s.album || '').toLowerCase().includes(query)
    );
  }

  // When user searches, filter all 300 built-in songs instantly with zero internet fetch
  if (query) {
    return BUILTIN_MUSIC_CATALOG.filter(
      (s) =>
        s.title.toLowerCase().includes(query) ||
        s.artist.toLowerCase().includes(query) ||
        (s.album || '').toLowerCase().includes(query) ||
        s.category.toLowerCase().includes(query)
    );
  }

  if (cat === 'all') {
    return BUILTIN_MUSIC_CATALOG;
  }

  return BUILTIN_MUSIC_CATALOG.filter((s) => s.category === cat);
}

interface ItunesResultItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

function mapItunesResults(results: ItunesResultItem[]): MusicTrack[] {
  const seen = new Set<string>();
  const mapped: MusicTrack[] = [];

  for (const item of results) {
    const preview = toHttpsUrl(item.previewUrl);
    const title = (item.trackName || '').trim();
    if (!preview || !preview.startsWith('https://') || !title) continue;

    const id = `itunes_${item.trackId || Math.random().toString(36).slice(2, 10)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const rawArtwork = toHttpsUrl(item.artworkUrl100);
    const coverUrl = rawArtwork
      ? rawArtwork.replace(/100x100bb/i, '300x300bb')
      : `https://picsum.photos/seed/${encodeURIComponent(title)}/300/300`;

    mapped.push({
      id,
      title,
      artist: (item.artistName || 'Unknown Artist').trim(),
      album: (item.collectionName || 'Online Preview').trim(),
      coverUrl,
      previewUrl: preview,
      durationSec: 30,
      category: 'online',
      source: 'itunes',
    });
  }

  return mapped;
}

async function fetchItunesViaProxyOrDirect(
  term: string,
  signal: AbortSignal
): Promise<MusicTrack[]> {
  const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&media=music&limit=20`;
  const corsProxyUrl = `https://corsproxy.io/?url=${encodeURIComponent(itunesUrl)}`;

  const endpoints = [corsProxyUrl, itunesUrl];

  for (const url of endpoints) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const timeoutController = new AbortController();
    const timer = window.setTimeout(() => timeoutController.abort(), 6500);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });

    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: timeoutController.signal,
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { results?: ItunesResultItem[] };
      if (Array.isArray(data?.results)) {
        return mapItunesResults(data.results);
      }
    } catch (err) {
      if (signal.aborted) throw err;
    } finally {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }
  }

  throw new Error('Online search unavailable');
}

interface MusicContextValue {
  tracks: MusicTrack[];
  onlineResults: MusicTrack[];
  onlineLoading: boolean;
  onlineFailed: boolean;
  sourceMode: MusicSourceMode;
  setSourceMode: (mode: MusicSourceMode) => void;
  totalSongsCount: number;
  playlist: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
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
  searchTracks: (q?: string, cat?: MusicCategoryId) => void;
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
  const [activeCategory, setActiveCategoryState] = useState<MusicCategoryId>('all');
  const [sourceMode, setSourceMode] = useState<MusicSourceMode>('saved');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlineResults, setOnlineResults] = useState<MusicTrack[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineFailed, setOnlineFailed] = useState(false);

  const [queue, setQueue] = useState<MusicTrack[]>(BUILTIN_MUSIC_CATALOG);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(
    () => readLastPlayedTrack() || BUILTIN_MUSIC_CATALOG[0]
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() =>
    getTrackMaxSeconds(readLastPlayedTrack() || BUILTIN_MUSIC_CATALOG[0])
  );
  const [volume, setVolumeState] = useState(0.85);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [miniOpen, setMiniOpen] = useState(false);
  const [fullOpen, setFullOpen] = useState(false);

  const tracks = useMemo(
    () => filterCatalogTracks(searchQuery, activeCategory, playlist),
    [activeCategory, playlist, searchQuery]
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const interruptedByRef = useRef<'call' | 'voice' | null>(null);
  const isPlayingRef = useRef(false);
  const currentTrackRef = useRef<MusicTrack | null>(currentTrack);
  const queueRef = useRef<MusicTrack[]>(queue);
  const tracksRef = useRef<MusicTrack[]>(tracks);
  const shuffleRef = useRef(false);
  const repeatRef = useRef(false);
  const consecutivePlayErrorsRef = useRef(0);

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
    tracksRef.current = tracks;
  }, [tracks]);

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

  // Search iTunes online whenever user types a query OR switches to Online mode
  useEffect(() => {
    const trimmed = searchQuery.trim();
    const defaultTermByCat: Record<MusicCategoryId, string> = {
      all: 'amapiano afrobeat',
      amapiano: 'amapiano',
      afrobeat: 'afrobeat',
      uganda: 'uganda afrobeat',
      gospel: 'gospel worship',
      playlist: 'afrobeat',
    };
    const effectiveTerm =
      trimmed || (sourceMode === 'online' ? defaultTermByCat[activeCategory] : '');

    if (!effectiveTerm) {
      setOnlineResults([]);
      setOnlineLoading(false);
      setOnlineFailed(false);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOnlineResults([]);
      setOnlineLoading(false);
      setOnlineFailed(true);
      return;
    }

    const controller = new AbortController();
    setOnlineLoading(true);
    setOnlineFailed(false);

    const debounce = window.setTimeout(() => {
      void fetchItunesViaProxyOrDirect(effectiveTerm, controller.signal)
        .then((items) => {
          if (controller.signal.aborted) return;
          setOnlineResults(items);
          setOnlineFailed(false);
          setOnlineLoading(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setOnlineResults([]);
          setOnlineFailed(true);
          setOnlineLoading(false);
        });
    }, 320);

    return () => {
      controller.abort();
      window.clearTimeout(debounce);
    };
  }, [searchQuery, sourceMode, activeCategory]);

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
      const nextQueue =
        sourceList && sourceList.length > 0
          ? sourceList
          : tracksRef.current.length > 0
            ? tracksRef.current
            : BUILTIN_MUSIC_CATALOG;
      setQueue(nextQueue);
      queueRef.current = nextQueue;

      interruptedByRef.current = null;
      currentTrackRef.current = track;
      setCurrentTrack(track);
      writeLastPlayedTrack(track);
      setMiniOpen(true);
      setCurrentTime(0);
      setDuration(getTrackMaxSeconds(track));

      if (audio.src !== track.previewUrl) {
        audio.src = track.previewUrl;
      } else {
        audio.currentTime = 0;
      }
      audio.volume = volume;
      window.dispatchEvent(new CustomEvent('mirex-music-playing'));
      void audio
        .play()
        .then(() => {
          consecutivePlayErrorsRef.current = 0;
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    },
    [ensureAudio, musicWhileChattingEnabled, onToggleMusicSetting, volume]
  );

  const stepTrack = useCallback(
    (dir: 1 | -1) => {
      const list =
        queueRef.current.length > 0
          ? queueRef.current
          : tracksRef.current.length > 0
            ? tracksRef.current
            : BUILTIN_MUSIC_CATALOG;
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
      const nextIdx = idx === -1 ? 0 : (idx + dir + list.length) % list.length;
      playTrack(list[nextIdx], list);
    },
    [playTrack]
  );

  // Wire global audio events once with per-track duration cap & seamless error skip
  useEffect(() => {
    const audio = ensureAudio();
    const onTime = () => {
      const cap = getTrackMaxSeconds(currentTrackRef.current);
      const sec = audio.currentTime || 0;
      if (sec >= cap) {
        if (repeatRef.current) {
          audio.currentTime = 0;
          setCurrentTime(0);
          void audio.play().catch(() => setIsPlaying(false));
        } else {
          stepTrack(1);
        }
        return;
      }
      setCurrentTime(sec);
    };
    const onMeta = () => {
      const cap = getTrackMaxSeconds(currentTrackRef.current);
      const realDur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.min(cap, Math.round(audio.duration))
          : cap;
      setDuration(realDur);
    };
    const onPlaying = () => {
      consecutivePlayErrorsRef.current = 0;
      setIsPlaying(true);
    };
    const onEnded = () => {
      if (repeatRef.current) {
        audio.currentTime = 0;
        setCurrentTime(0);
        void audio.play().catch(() => setIsPlaying(false));
      } else {
        stepTrack(1);
      }
    };
    const onAudioError = () => {
      const cur = currentTrackRef.current;
      if (!cur || !audio.src) return;
      consecutivePlayErrorsRef.current += 1;
      const list = queueRef.current.length > 0 ? queueRef.current : BUILTIN_MUSIC_CATALOG;
      if (consecutivePlayErrorsRef.current <= Math.min(5, list.length)) {
        stepTrack(1);
      } else {
        consecutivePlayErrorsRef.current = 0;
        setIsPlaying(false);
      }
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onAudioError);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);

    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onAudioError);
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
    (q = searchQuery, cat: MusicCategoryId = activeCategory) => {
      setSearchQuery(q);
      setActiveCategoryState(cat);
    },
    [activeCategory, searchQuery]
  );

  const setActiveCategory = useCallback((cat: MusicCategoryId) => {
    setActiveCategoryState(cat);
    if (cat !== 'playlist') {
      setSearchQuery('');
    }
  }, []);

  const togglePlayPause = useCallback(() => {
    const audio = ensureAudio();
    const fallbackPool =
      tracksRef.current.length > 0 ? tracksRef.current : BUILTIN_MUSIC_CATALOG;

    if (!currentTrackRef.current) {
      const first = fallbackPool[0] || BUILTIN_MUSIC_CATALOG[0];
      if (first) {
        playTrack(first, fallbackPool);
      }
      return;
    }

    if (isPlayingRef.current) {
      interruptedByRef.current = null;
      audio.pause();
    } else {
      interruptedByRef.current = null;
      if (!audio.src && currentTrackRef.current.previewUrl) {
        audio.src = currentTrackRef.current.previewUrl;
      }
      setMiniOpen(true);
      window.dispatchEvent(new CustomEvent('mirex-music-playing'));
      void audio.play().catch(() => {
        stepTrack(1);
      });
    }
  }, [ensureAudio, playTrack, stepTrack]);

  const seekTo = useCallback(
    (sec: number) => {
      const audio = ensureAudio();
      const cap = getTrackMaxSeconds(currentTrackRef.current);
      const target = Math.max(0, Math.min(sec, cap));
      audio.currentTime = target;
      setCurrentTime(target);
    },
    [ensureAudio]
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleInPlaylist = useCallback((track: MusicTrack) => {
    setPlaylist((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      return exists ? prev.filter((t) => t.id === track.id) : [track, ...prev];
    });
  }, []);

  const isInPlaylist = useCallback(
    (trackId: string) => playlist.some((t) => t.id === trackId),
    [playlist]
  );

  const openFullPlayer = useCallback(() => {
    setFullOpen(true);
  }, []);

  const closeFullPlayer = useCallback(() => {
    setFullOpen(false);
    if (currentTrackRef.current && musicWhileChattingEnabled) {
      setMiniOpen(true);
    }
  }, [musicWhileChattingEnabled]);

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
        onlineResults,
        onlineLoading,
        onlineFailed,
        sourceMode,
        setSourceMode,
        totalSongsCount: BUILTIN_MUSIC_CATALOG.length,
        playlist,
        currentTrack,
        isPlaying,
        isLoading: onlineLoading,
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
