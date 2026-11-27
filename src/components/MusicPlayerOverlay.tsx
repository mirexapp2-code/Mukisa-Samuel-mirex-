import {
  Check,
  Disc3,
  ListMusic,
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
  X,
} from 'lucide-react';
import { useMusic, type MusicCategoryId } from '../contexts/MusicContext';

function formatTrackTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const CATEGORIES: Array<{ id: MusicCategoryId; label: string }> = [
  { id: 'uganda', label: 'Trending in Uganda' },
  { id: 'afrobeat', label: 'Afrobeat' },
  { id: 'gospel', label: 'Gospel' },
  { id: 'amapiano', label: 'Amapiano' },
  { id: 'oldschool', label: 'Old School' },
  { id: 'playlist', label: 'My Playlist' },
];

export function MusicPlayerOverlay({ hasActiveChat }: { hasActiveChat: boolean }) {
  const {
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
    setActiveCategory,
    setSearchQuery,
    searchTracks,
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
    openFullPlayer,
    closeFullPlayer,
    closeMiniPlayer,
  } = useMusic();

  const displayedTracks = activeCategory === 'playlist' ? playlist : tracks;

  return (
    <>
      {/* Non-blocking Floating Mini Player (Height 60px, sits cleanly above composer/bottom bar) */}
      {miniOpen && currentTrack && !fullOpen && (
        <div
          className={`fixed left-2 right-2 sm:left-auto sm:right-4 sm:w-[370px] z-40 h-[60px] rounded-2xl bg-[#111B21]/95 dark:bg-[#1F2C34]/95 text-white shadow-2xl border border-[#E8C469]/35 backdrop-blur-md px-2.5 flex items-center gap-2.5 pointer-events-auto ${
            hasActiveChat ? 'bottom-[70px] lg:bottom-4' : 'bottom-[70px] lg:bottom-4'
          }`}
        >
          <button
            type="button"
            onClick={openFullPlayer}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            {currentTrack.coverUrl ? (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                className={`w-10 h-10 rounded-xl object-cover shrink-0 ${
                  isPlaying ? 'ring-2 ring-[#25D366]' : ''
                }`}
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#005C4B] flex items-center justify-center shrink-0">
                <Disc3 className={`w-5 h-5 text-[#25D366] ${isPlaying ? 'animate-spin' : ''}`} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate leading-tight">
                {currentTrack.title}
              </p>
              <p className="text-[11px] text-white/70 truncate leading-tight mt-0.5">
                {currentTrack.artist}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause music' : 'Play music'}
            className="w-9 h-9 rounded-full bg-[#25D366] text-[#053322] flex items-center justify-center shrink-0 hover:brightness-105 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next song"
            className="w-8 h-8 rounded-full hover:bg-white/10 text-white/90 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={closeMiniPlayer}
            aria-label="Close music player"
            className="w-8 h-8 rounded-full hover:bg-white/10 text-white/70 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Full Music Player Modal */}
      {fullOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mirex Music Player"
          onClick={closeFullPlayer}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-[#0B141A] text-white sm:rounded-3xl rounded-t-3xl shadow-2xl border border-white/10 overflow-hidden flex flex-col max-h-[92vh]"
          >
            {/* Header */}
            <div className="px-4 py-3.5 bg-[#111B21] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-full bg-[#25D366]/15 text-[#25D366] flex items-center justify-center shrink-0">
                  <Music className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-bold text-sm leading-tight">Mirex Music</h2>
                  <p className="text-[11px] text-[#8696A0] truncate">
                    Keep music playing while you chat
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeFullPlayer}
                aria-label="Minimize music player"
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Now Playing Deck */}
            <div className="p-4 bg-gradient-to-b from-[#132229] to-[#0B141A] border-b border-white/10 space-y-3 shrink-0">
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
                  <p className="text-xs text-[#8696A0] truncate mt-0.5">
                    {currentTrack
                      ? currentTrack.artist
                      : 'Music stays paused until you press Play'}
                  </p>

                  {currentTrack && (
                    <div className="mt-2 space-y-1">
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, Math.round(duration))}
                        value={Math.min(Math.round(currentTime), Math.round(duration || 30))}
                        onChange={(e) => seekTo(Number(e.target.value))}
                        aria-label="Seek audio position"
                        className="w-full accent-[#25D366] h-1.5 cursor-pointer"
                      />
                      <div className="flex items-center justify-between text-[11px] text-[#8696A0] tabular-nums">
                        <span>{formatTrackTime(currentTime)}</span>
                        <span>{formatTrackTime(duration)}</span>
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
                      shuffle ? 'text-[#25D366] bg-[#25D366]/15' : 'text-[#8696A0] hover:bg-white/10'
                    }`}
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={prevTrack}
                    aria-label="Previous song"
                    className="p-2 rounded-full text-white hover:bg-white/10 cursor-pointer"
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
                    className="p-2 rounded-full text-white hover:bg-white/10 cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleRepeat}
                    aria-label="Toggle repeat"
                    className={`p-2 rounded-full transition-colors cursor-pointer ${
                      repeat ? 'text-[#25D366] bg-[#25D366]/15' : 'text-[#8696A0] hover:bg-white/10'
                    }`}
                  >
                    <Repeat className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 w-24 shrink-0">
                  <Volume2 className="w-3.5 h-3.5 text-[#8696A0] shrink-0" />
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

            {/* Search Bar + Category Pills */}
            <div className="p-3 bg-[#111B21] border-b border-white/10 space-y-2.5 shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void searchTracks(searchQuery, activeCategory === 'playlist' ? 'uganda' : activeCategory);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-[#8696A0] absolute left-3 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search songs..."
                    className="w-full h-9 pl-9 pr-3 rounded-full bg-[#202C33] text-sm text-white placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]/50"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 h-9 rounded-full bg-[#25D366] text-[#053322] text-xs font-bold hover:brightness-105 cursor-pointer shrink-0"
                >
                  Search
                </button>
              </form>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {CATEGORIES.map((cat) => {
                  const active = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                        active
                          ? 'bg-[#25D366] text-[#053322]'
                          : 'bg-[#202C33] text-[#AEBAC1] hover:bg-[#2A3942]'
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
            </div>

            {/* Track List */}
            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] min-h-[220px]">
              {isLoading ? (
                <div className="py-12 text-center text-xs text-[#8696A0]">
                  Loading songs...
                </div>
              ) : error ? (
                <div className="py-10 px-6 text-center space-y-2">
                  <p className="text-xs text-rose-400">{error}</p>
                  <button
                    type="button"
                    onClick={() => void searchTracks(searchQuery, activeCategory)}
                    className="px-4 py-1.5 rounded-full bg-[#25D366] text-[#053322] text-xs font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : displayedTracks.length === 0 ? (
                <div className="py-12 px-6 text-center text-xs text-[#8696A0]">
                  {activeCategory === 'playlist'
                    ? 'Your playlist is empty. Tap + on any song to save it here.'
                    : 'No songs found. Try searching an artist or song title.'}
                </div>
              ) : (
                displayedTracks.map((trk) => {
                  const active = currentTrack?.id === trk.id;
                  const saved = isInPlaylist(trk.id);
                  return (
                    <div
                      key={trk.id}
                      className={`px-3.5 py-2.5 flex items-center gap-3 ${
                        active ? 'bg-[#005C4B]/35' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (active) {
                            togglePlayPause();
                          } else {
                            playTrack(trk, displayedTracks);
                          }
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-[#202C33] shrink-0">
                          {trk.coverUrl && (
                            <img
                              src={trk.coverUrl}
                              alt={trk.title}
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
                              active ? 'text-[#25D366]' : 'text-white'
                            }`}
                          >
                            {trk.title}
                          </p>
                          <p className="text-xs text-[#8696A0] truncate">
                            {trk.artist} · {formatTrackTime(trk.durationSec)}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleInPlaylist(trk)}
                        aria-label={saved ? 'Remove from My Playlist' : 'Add to My Playlist'}
                        title={saved ? 'Saved in My Playlist' : 'Add to My Playlist'}
                        className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                          saved
                            ? 'bg-[#25D366]/20 text-[#25D366]'
                            : 'bg-white/10 text-white/80 hover:bg-white/15'
                        }`}
                      >
                        {saved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        <span>{saved ? 'Saved' : 'Playlist'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
