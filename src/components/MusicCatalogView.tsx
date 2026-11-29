import {
  Check,
  Disc3,
  Globe,
  HardDrive,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';
import {
  useMusic,
  type MusicCategoryId,
  type MusicTrack,
} from '../contexts/MusicContext';

function formatTrackTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const CATEGORIES: Array<{ id: MusicCategoryId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'amapiano', label: 'Amapiano' },
  { id: 'afrobeat', label: 'Afrobeat' },
  { id: 'uganda', label: 'Ugandan' },
  { id: 'gospel', label: 'Gospel' },
  { id: 'playlist', label: 'My Playlist' },
];

export function MusicCatalogView({ onOpenProfile }: { onOpenProfile?: () => void }) {
  const {
    tracks,
    onlineResults,
    onlineLoading,
    onlineFailed,
    sourceMode,
    setSourceMode,
    totalSongsCount,
    playlist,
    currentTrack,
    isPlaying,
    activeCategory,
    searchQuery,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    setActiveCategory,
    setSearchQuery,
    playTrack,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleShuffle,
    toggleRepeat,
    toggleInPlaylist,
    isInPlaylist,
  } = useMusic();

  const hasQuery = searchQuery.trim().length > 0;
  const displayedSavedTracks = tracks;
  const maxDuration = Math.max(1, Math.round(duration || currentTrack?.durationSec || 60));
  const clampedTime = Math.min(Math.round(currentTime), maxDuration);
  const combinedQueue =
    sourceMode === 'online'
      ? onlineResults.length > 0
        ? onlineResults
        : displayedSavedTracks
      : [...displayedSavedTracks, ...onlineResults];

  const renderTrackRow = (trk: MusicTrack, queueSource: MusicTrack[], showPlayButton = false) => {
    const active = currentTrack?.id === trk.id;
    const saved = isInPlaylist(trk.id);
    const isOnline = trk.source === 'itunes';

    return (
      <div
        key={trk.id}
        className={`px-3.5 py-2.5 flex items-center gap-3 ${
          active ? 'bg-[#005C4B]/35' : 'hover:bg-black/5 dark:hover:bg-white/[0.04]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (active) {
              togglePlayPause();
            } else {
              playTrack(trk, queueSource);
            }
          }}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-[#202C33] shrink-0">
            {trk.coverUrl && (
              <img
                src={trk.coverUrl}
                alt={trk.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
            <span
              className={`absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity ${
                active ? 'opacity-100' : 'opacity-0 hover:opacity-100'
              }`}
            >
              {active && isPlaying ? (
                <Pause className="w-4 h-4 text-[#25D366] fill-current" />
              ) : (
                <Play className="w-4 h-4 text-white fill-current ml-0.5" />
              )}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p
              className={`text-sm font-semibold truncate ${
                active ? 'text-[#25D366]' : 'text-[#111B21] dark:text-white'
              }`}
            >
              {trk.title}
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
              {trk.artist} · {isOnline ? '30s Preview' : formatTrackTime(trk.durationSec)}
            </p>
          </div>
        </button>

        {showPlayButton && (
          <button
            type="button"
            onClick={() => {
              if (active) {
                togglePlayPause();
              } else {
                playTrack(trk, queueSource);
              }
            }}
            aria-label={active && isPlaying ? `Pause ${trk.title}` : `Play ${trk.title}`}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
              active && isPlaying
                ? 'bg-[#25D366] text-[#053322]'
                : 'bg-[#25D366]/15 text-[#1DAA61] dark:text-[#25D366] hover:bg-[#25D366]/25'
            }`}
          >
            {active && isPlaying ? (
              <>
                <Pause className="w-3 h-3 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => toggleInPlaylist(trk)}
          aria-label={saved ? 'Remove from My Playlist' : 'Add to My Playlist'}
          title={saved ? 'Saved in My Playlist' : 'Add to My Playlist'}
          className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
            saved
              ? 'bg-[#25D366]/20 text-[#1DAA61] dark:text-[#25D366]'
              : 'bg-black/5 dark:bg-white/10 text-[#54656F] dark:text-white/80 hover:bg-black/10 dark:hover:bg-white/15'
          }`}
        >
          {saved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          <span>{saved ? 'Saved' : 'Playlist'}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="h-full w-full flex flex-col bg-[#F0F2F5] dark:bg-[#0B141A] text-[#111B21] dark:text-white overflow-hidden">
      {/* Header with "300 Songs" at top */}
      <div className="px-4 py-3.5 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-2xl bg-[#25D366]/15 text-[#1DAA61] dark:text-[#25D366] flex items-center justify-center shrink-0">
            <Music className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-base leading-tight">Mirex Music</h1>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#25D366]/15 text-[#1DAA61] dark:text-[#25D366]">
                {totalSongsCount} Songs
              </span>
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
              {totalSongsCount} saved built-in tracks + online search
            </p>
          </div>
        </div>

        {onOpenProfile && (
          <button
            type="button"
            onClick={onOpenProfile}
            className="px-3 py-1.5 rounded-xl bg-black/5 dark:bg-white/10 text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
          >
            Profile
          </button>
        )}
      </div>

      {/* Now Playing Deck */}
      <div className="p-4 bg-gradient-to-b from-[#F7F8FA] to-[#EFEAE2] dark:from-[#132229] dark:to-[#0B141A] border-b border-black/8 dark:border-white/10 space-y-3 shrink-0">
        <div className="flex items-center gap-3.5">
          {currentTrack?.coverUrl ? (
            <img
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover shadow-lg shrink-0"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-[#1F2C34] flex items-center justify-center shrink-0">
              <Disc3
                className={`w-9 h-9 text-[#25D366] ${isPlaying ? 'animate-spin' : ''}`}
              />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="font-bold text-base truncate">
              {currentTrack ? currentTrack.title : 'Pick any song below'}
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate mt-0.5">
              {currentTrack ? currentTrack.artist : 'Tap Play to listen'}
            </p>

            {currentTrack && (
              <div className="mt-2 space-y-1">
                <input
                  type="range"
                  min={0}
                  max={maxDuration}
                  value={clampedTime}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Seek audio position"
                  className="w-full accent-[#25D366] h-1.5 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696A0] tabular-nums">
                  <span>{formatTrackTime(currentTime)}</span>
                  <span>{formatTrackTime(maxDuration)}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main Controls + Volume */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Toggle shuffle"
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                shuffle ? 'text-[#25D366] bg-[#25D366]/15' : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={prevTrack}
              aria-label="Previous song"
              className="p-2 rounded-full text-[#111B21] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-full bg-[#25D366] text-[#053322] flex items-center justify-center shadow-lg hover:brightness-105 cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next song"
              className="p-2 rounded-full text-[#111B21] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleRepeat}
              aria-label="Toggle repeat"
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                repeat ? 'text-[#25D366] bg-[#25D366]/15' : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 w-24 shrink-0">
            <Volume2 className="w-3.5 h-3.5 text-[#667781] dark:text-[#8696A0] shrink-0" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Music volume"
              className="w-full accent-[#25D366] h-1 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Search Bar + [Saved Songs | Online] Toggle + Category Tabs */}
      <div className="p-3 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 space-y-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 text-[#667781] dark:text-[#8696A0] absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${totalSongsCount} saved songs & online...`}
              className="w-full h-9 pl-9 pr-3 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-white placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]/50"
            />
          </div>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-3 h-9 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-xs text-[#111B21] dark:text-white/80 hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] cursor-pointer shrink-0"
            >
              Clear
            </button>
          )}
        </div>

        {/* [Saved Songs | Online] Toggle */}
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Music source mode"
            className="inline-flex p-0.5 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] border border-black/5 dark:border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'saved'}
              onClick={() => setSourceMode('saved')}
              className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                sourceMode === 'saved'
                  ? 'bg-[#25D366] text-[#053322]'
                  : 'text-[#54656F] dark:text-[#AEBAC1] hover:text-[#111B21] dark:hover:text-white'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Saved Songs</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'online'}
              onClick={() => setSourceMode('online')}
              className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                sourceMode === 'online'
                  ? 'bg-[#25D366] text-[#053322]'
                  : 'text-[#54656F] dark:text-[#AEBAC1] hover:text-[#111B21] dark:hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Online</span>
            </button>
          </div>

          {onlineFailed && (
            <span className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
              Showing saved songs - check internet for more
            </span>
          )}
        </div>

        {sourceMode === 'saved' && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {CATEGORIES.map((cat) => {
              const active = !hasQuery && activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#25D366] text-[#053322]'
                      : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942]'
                  }`}
                >
                  {cat.id === 'playlist' && <ListMusic className="w-3.5 h-3.5" />}
                  <span>
                    {cat.label}
                    {cat.id === 'playlist' ? ` (${playlist.length})` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Track List: Saved Songs first + Online Results below (or Online view) */}
      <div className="flex-1 overflow-y-auto min-h-[220px]">
        {sourceMode === 'online' ? (
          <div>
            <div className="px-4 py-2 bg-[#F0F2F5] dark:bg-[#111B21]/70 border-b border-black/5 dark:border-white/[0.06] flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#1DAA61] dark:text-[#25D366] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                <span>Online Results</span>
              </p>
              {onlineLoading && (
                <span className="text-[11px] text-[#667781] dark:text-[#8696A0] inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Searching...
                </span>
              )}
            </div>

            {onlineLoading && onlineResults.length === 0 ? (
              <div className="py-8 px-6 text-center text-xs text-[#667781] dark:text-[#8696A0] flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" />
                <span>Searching online music...</span>
              </div>
            ) : onlineFailed || onlineResults.length === 0 ? (
              <div>
                <div className="px-4 py-2.5 bg-black/5 dark:bg-[#111B21]/40 border-b border-black/5 dark:border-white/[0.06] text-xs text-[#667781] dark:text-[#8696A0]">
                  {onlineFailed
                    ? 'Showing saved songs - check internet for more'
                    : 'No online previews matched — showing saved songs'}
                </div>
                <div className="divide-y divide-black/5 dark:divide-white/[0.06]">
                  {displayedSavedTracks.map((trk) =>
                    renderTrackRow(trk, displayedSavedTracks, true)
                  )}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-black/5 dark:divide-white/[0.06]">
                {onlineResults.map((trk) => renderTrackRow(trk, onlineResults, true))}
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* 1. Saved Songs First */}
            {hasQuery && (
              <div className="px-4 py-2 bg-[#F0F2F5] dark:bg-[#111B21]/70 border-b border-black/5 dark:border-white/[0.06] flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                  Saved Songs ({displayedSavedTracks.length})
                </p>
              </div>
            )}

            {displayedSavedTracks.length === 0 && !hasQuery ? (
              <div className="py-12 px-6 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                {activeCategory === 'playlist'
                  ? 'Your playlist is empty. Tap + on any song to save it here.'
                  : 'No matching saved songs found.'}
              </div>
            ) : displayedSavedTracks.length === 0 && hasQuery ? (
              <div className="py-4 px-4 text-xs text-[#667781] dark:text-[#8696A0] border-b border-black/5 dark:border-white/[0.06]">
                No saved songs match &ldquo;{searchQuery.trim()}&rdquo;
              </div>
            ) : (
              <div className="divide-y divide-black/5 dark:divide-white/[0.06]">
                {displayedSavedTracks.map((trk) => renderTrackRow(trk, combinedQueue))}
              </div>
            )}

            {/* 2. Online Results Below when user searches */}
            {hasQuery && (
              <div>
                <div className="px-4 py-2 bg-white/90 dark:bg-[#111B21]/90 border-y border-black/8 dark:border-white/[0.08] flex items-center justify-between sticky top-0 z-10">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#1DAA61] dark:text-[#25D366] flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Online Results ({onlineResults.length})</span>
                  </p>
                  {onlineLoading && (
                    <span className="text-[11px] text-[#667781] dark:text-[#8696A0] inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Searching...
                    </span>
                  )}
                </div>

                {onlineLoading && onlineResults.length === 0 ? (
                  <div className="py-6 px-4 text-center text-xs text-[#667781] dark:text-[#8696A0] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" />
                    <span>Searching online results...</span>
                  </div>
                ) : onlineFailed ? (
                  <div className="py-4 px-4 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                    Showing saved songs - check internet for more
                  </div>
                ) : onlineResults.length === 0 ? (
                  <div className="py-4 px-4 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                    No additional online previews found
                  </div>
                ) : (
                  <div className="divide-y divide-black/5 dark:divide-white/[0.06]">
                    {onlineResults.map((trk) => renderTrackRow(trk, combinedQueue, true))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
