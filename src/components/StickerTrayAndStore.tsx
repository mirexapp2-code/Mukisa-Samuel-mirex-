import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  FALLBACK_STICKER_PACKS,
  StickerItem,
  StickerPack,
  loadCustomStickers,
  loadFavoriteStickers,
  loadInstalledPackIds,
  saveCustomStickers,
  saveFavoriteStickers,
  saveInstalledPackIds,
} from '../lib/stickerCatalog';

interface StickerPickerOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSticker: (sticker: StickerItem) => void;
  onNotify?: (msg: string) => void;
}

export function useStickerCatalogState(onNotify?: (msg: string) => void) {
  const [packs, setPacks] = useState<StickerPack[]>(FALLBACK_STICKER_PACKS);
  const [installedIds, setInstalledIds] = useState<string[]>(loadInstalledPackIds);
  const [favorites, setFavorites] = useState<StickerItem[]>(loadFavoriteStickers);
  const [customStickers, setCustomStickers] = useState<StickerItem[]>(loadCustomStickers);

  useEffect(() => {
    let active = true;
    fetch('/api/stickers/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { packs?: StickerPack[] } | null) => {
        if (active && data && Array.isArray(data.packs) && data.packs.length > 0) {
          setPacks(data.packs);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const toggleInstallPack = (packId: string) => {
    setInstalledIds((prev) => {
      const exists = prev.includes(packId);
      const next = exists ? prev.filter((id) => id !== packId) : [...prev, packId];
      saveInstalledPackIds(next);
      onNotify?.(exists ? 'Sticker pack removed' : 'Sticker pack added to tray');
      return next;
    });
  };

  const toggleFavoriteSticker = (sticker: StickerItem) => {
    setFavorites((prev) => {
      const exists = prev.some((s) => s.id === sticker.id);
      const next = exists
        ? prev.filter((s) => s.id !== sticker.id)
        : [{ ...sticker }, ...prev];
      saveFavoriteStickers(next);
      onNotify?.(
        exists
          ? `Removed "${sticker.label}" from Favorites`
          : `Saved "${sticker.label}" to My Stickers`
      );
      return next;
    });
  };

  const addCustomSticker = (sticker: StickerItem) => {
    setCustomStickers((prev) => {
      const next = [sticker, ...prev].slice(0, 24);
      saveCustomStickers(next);
      return next;
    });
    onNotify?.('Custom sticker saved to My Stickers');
  };

  const deleteCustomSticker = (id: string) => {
    setCustomStickers((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveCustomStickers(next);
      return next;
    });
  };

  return {
    packs,
    installedIds,
    favorites,
    customStickers,
    toggleInstallPack,
    toggleFavoriteSticker,
    addCustomSticker,
    deleteCustomSticker,
  };
}

export const StickerPickerOverlay: React.FC<StickerPickerOverlayProps> = ({
  isOpen,
  onClose,
  onSelectSticker,
  onNotify,
}) => {
  const {
    packs,
    installedIds,
    favorites,
    customStickers,
    toggleInstallPack,
    toggleFavoriteSticker,
    addCustomSticker,
    deleteCustomSticker,
  } = useStickerCatalogState(onNotify);

  const [activePackId, setActivePackId] = useState<string>('football');
  const [searchQuery, setSearchQuery] = useState('');
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [showMakerModal, setShowMakerModal] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);

  const installedPacks = useMemo(
    () => packs.filter((p) => installedIds.includes(p.id) || p.defaultInstalled),
    [packs, installedIds]
  );

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);

  const myStickersList = useMemo(() => {
    const map = new Map<string, StickerItem>();
    for (const s of customStickers) map.set(s.id, s);
    for (const f of favorites) if (!map.has(f.id)) map.set(f.id, f);
    return Array.from(map.values());
  }, [customStickers, favorites]);

  const visibleStickers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const all = [...myStickersList, ...packs.flatMap((p) => p.stickers)];
      const dedup = new Map<string, StickerItem>();
      for (const s of all) {
        if (
          s.label.toLowerCase().includes(q) ||
          s.packName.toLowerCase().includes(q) ||
          s.emoji.includes(q)
        ) {
          dedup.set(s.id, s);
        }
      }
      return Array.from(dedup.values());
    }
    if (activePackId === 'my_stickers') {
      return myStickersList;
    }
    return installedPacks.find((p) => p.id === activePackId)?.stickers || installedPacks[0]?.stickers || [];
  }, [searchQuery, activePackId, myStickersList, packs, installedPacks]);

  if (!isOpen) return null;

  const startLongPress = (sticker: StickerItem) => {
    longPressedRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      toggleFavoriteSticker(sticker);
    }, 480);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <>
      <div className="mb-2 rounded-2xl border border-[#E9EDEF] dark:border-[#2A3942] bg-white dark:bg-[#202C33] shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150">
        {/* Top bar */}
        <div className="px-3 py-2 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center gap-2 bg-[#F6F8FA] dark:bg-[#111B21]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#667781] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search stickers (Arsenal, goal, funny, love...)"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowMakerModal(true)}
            className="px-2.5 py-1.5 rounded-lg bg-[#1DAA61] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 hover:brightness-105"
            title="Create Sticker from Photo"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Make</span>
          </button>
          <button
            type="button"
            onClick={() => setShowStoreModal(true)}
            className="w-8 h-8 rounded-lg bg-[#E9EDEF] dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center shrink-0 hover:opacity-80"
            title="Download More Sticker Packs"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-[#667781] hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-center shrink-0"
            title="Close stickers"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pack Tabs */}
        {!searchQuery.trim() && (
          <div className="flex items-center gap-1 px-2 py-1.5 overflow-x-auto border-b border-[#E9EDEF] dark:border-[#2A3942]">
            <button
              type="button"
              onClick={() => setActivePackId('my_stickers')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition ${
                activePackId === 'my_stickers'
                  ? 'bg-[#1DAA61] text-white'
                  : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F] dark:text-[#8696A0]'
              }`}
            >
              <Star className="w-3 h-3 fill-current" />
              My Stickers ({myStickersList.length})
            </button>
            {installedPacks.map((pack) => (
              <button
                key={pack.id}
                type="button"
                onClick={() => setActivePackId(pack.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition ${
                  activePackId === pack.id
                    ? 'bg-[#1DAA61] text-white'
                    : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F] dark:text-[#8696A0]'
                }`}
              >
                <span>{pack.badge}</span>
                <span>{pack.name.replace(' Stickers', '')}</span>
              </button>
            ))}
          </div>
        )}

        {/* Sticker Grid */}
        <div className="p-2.5 max-h-56 overflow-y-auto">
          {activePackId === 'my_stickers' && !searchQuery.trim() && (
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] text-[#667781]">
                Long-press any sticker to favorite, or create one from your photo.
              </span>
              <button
                type="button"
                onClick={() => setShowMakerModal(true)}
                className="text-[11px] font-bold text-[#1DAA61] hover:underline flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> New Photo Sticker
              </button>
            </div>
          )}

          {visibleStickers.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#667781]">
              {activePackId === 'my_stickers' ? (
                <div className="space-y-2">
                  <p>No favorite or custom stickers yet.</p>
                  <button
                    type="button"
                    onClick={() => setShowMakerModal(true)}
                    className="px-3 py-1.5 rounded-full bg-[#1DAA61] text-white font-bold text-xs inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" /> Create Sticker from Photo
                  </button>
                </div>
              ) : (
                'No stickers match your search.'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {visibleStickers.map((sticker) => {
                const isFav = favoriteIds.has(sticker.id);
                return (
                  <div
                    key={sticker.id}
                    className="group relative rounded-xl p-1.5 hover:bg-[#F0F2F5] dark:hover:bg-[#111B21] transition flex flex-col items-center cursor-pointer select-none"
                    onPointerDown={() => startLongPress(sticker)}
                    onPointerUp={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      toggleFavoriteSticker(sticker);
                    }}
                    onClick={() => {
                      if (longPressedRef.current) {
                        longPressedRef.current = false;
                        return;
                      }
                      onSelectSticker(sticker);
                    }}
                  >
                    <img
                      src={sticker.url}
                      alt={sticker.label}
                      className="w-16 h-16 object-contain drop-shadow-sm transition-transform group-hover:scale-110"
                      loading="lazy"
                    />
                    <span className="mt-1 text-[10px] font-medium text-[#54656F] dark:text-[#8696A0] truncate max-w-full">
                      {sticker.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (sticker.isCustom) {
                          deleteCustomSticker(sticker.id);
                        } else {
                          toggleFavoriteSticker(sticker);
                        }
                      }}
                      className={`absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center transition ${
                        isFav || sticker.isCustom
                          ? 'bg-amber-400 text-white opacity-100'
                          : 'bg-black/40 text-white opacity-0 group-hover:opacity-100'
                      }`}
                      title={sticker.isCustom ? 'Delete custom sticker' : 'Favorite sticker'}
                    >
                      {sticker.isCustom ? (
                        <Trash2 className="w-3 h-3" />
                      ) : (
                        <Star className={`w-3 h-3 ${isFav ? 'fill-current' : ''}`} />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticker Store Modal */}
      {showStoreModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-[#1DAA61]" />
                <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                  Mirex Sticker Store
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStoreModal(false)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#667781]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-[65vh] overflow-y-auto space-y-2.5">
              {packs.map((pack) => {
                const isInstalled = installedIds.includes(pack.id) || Boolean(pack.defaultInstalled);
                return (
                  <div
                    key={pack.id}
                    className="p-3 rounded-xl border border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#111B21] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-lg">{pack.badge}</span>
                        <span className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {pack.name}
                        </span>
                      </div>
                      <p className="text-xs text-[#667781] mt-0.5">
                        {pack.stickers.length} stickers • Animated & HD
                      </p>
                      <div className="flex items-center gap-1.5 mt-2">
                        {pack.stickers.slice(0, 4).map((st) => (
                          <img
                            key={st.id}
                            src={st.url}
                            alt={st.label}
                            className="w-9 h-9 object-contain"
                          />
                        ))}
                      </div>
                    </div>
                    {pack.defaultInstalled ? (
                      <span className="px-3 py-1.5 rounded-full bg-[#1DAA61]/15 text-[#1DAA61] text-xs font-bold flex items-center gap-1 shrink-0">
                        <Check className="w-3.5 h-3.5" /> Built-in
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleInstallPack(pack.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition ${
                          isInstalled
                            ? 'bg-[#E9EDEF] dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF]'
                            : 'bg-[#1DAA61] text-white'
                        }`}
                      >
                        {isInstalled ? 'Added ✓' : 'Download'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Photo-to-Sticker Maker Modal */}
      {showMakerModal && (
        <PhotoStickerMakerModal
          onClose={() => setShowMakerModal(false)}
          onSave={(sticker) => {
            addCustomSticker(sticker);
            setActivePackId('my_stickers');
            setShowMakerModal(false);
          }}
        />
      )}
    </>
  );
};

interface PhotoStickerMakerModalProps {
  onClose: () => void;
  onSave: (sticker: StickerItem) => void;
}

const PhotoStickerMakerModal: React.FC<PhotoStickerMakerModalProps> = ({
  onClose,
  onSave,
}) => {
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [shape, setShape] = useState<'circle' | 'rounded'>('circle');
  const [ringColor, setRingColor] = useState<string>('#25D366');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!sourceUrl) {
      setPreviewUrl('');
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      if (shape === 'circle') {
        ctx.arc(size / 2, size / 2, size / 2 - 10, 0, Math.PI * 2);
      } else {
        const r = 42;
        const pad = 10;
        const w = size - pad * 2;
        ctx.moveTo(pad + r, pad);
        ctx.arcTo(pad + w, pad, pad + w, pad + w, r);
        ctx.arcTo(pad + w, pad + w, pad, pad + w, r);
        ctx.arcTo(pad, pad + w, pad, pad, r);
        ctx.arcTo(pad, pad, pad + w, pad, r);
      }
      ctx.closePath();
      ctx.clip();

      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 10, 10, size - 20, size - 20);
      ctx.restore();

      // White + Color Sticker Die-cut Border
      ctx.beginPath();
      if (shape === 'circle') {
        ctx.arc(size / 2, size / 2, size / 2 - 10, 0, Math.PI * 2);
      } else {
        const r = 42;
        const pad = 10;
        const w = size - pad * 2;
        ctx.moveTo(pad + r, pad);
        ctx.arcTo(pad + w, pad, pad + w, pad + w, r);
        ctx.arcTo(pad + w, pad + w, pad, pad + w, r);
        ctx.arcTo(pad, pad + w, pad, pad, r);
        ctx.arcTo(pad, pad, pad + w, pad, r);
      }
      ctx.lineWidth = 8;
      ctx.strokeStyle = ringColor;
      ctx.stroke();

      if (caption.trim()) {
        const text = caption.trim().slice(0, 18).toUpperCase();
        ctx.font = '900 24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#111B21';
        ctx.strokeText(text, size / 2, size - 28);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(text, size / 2, size - 28);
      }

      setPreviewUrl(canvas.toDataURL('image/webp', 0.82));
    };
    img.src = sourceUrl;
  }, [sourceUrl, caption, shape, ringColor]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between">
          <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
            Create Sticker from Photo
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#667781]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFile}
          />
          <div className="flex flex-col items-center justify-center py-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21]">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Sticker preview"
                className="w-36 h-36 object-contain drop-shadow-md"
              />
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-4 py-8 flex flex-col items-center gap-2 text-[#54656F] dark:text-[#8696A0]"
              >
                <Camera className="w-9 h-9 text-[#1DAA61]" />
                <span className="text-xs font-bold">Tap to pick your photo</span>
              </button>
            )}
          </div>

          {sourceUrl && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-1.5 rounded-lg border border-[#E9EDEF] dark:border-[#2A3942] text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]"
            >
              Change Photo
            </button>
          )}

          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={18}
            placeholder="Optional sticker text (e.g. GOOOAL!, BOSS!)"
            className="w-full px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShape('circle')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  shape === 'circle'
                    ? 'bg-[#1DAA61] text-white'
                    : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F]'
                }`}
              >
                Circle
              </button>
              <button
                type="button"
                onClick={() => setShape('rounded')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  shape === 'rounded'
                    ? 'bg-[#1DAA61] text-white'
                    : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F]'
                }`}
              >
                Square
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              {['#25D366', '#E8C469', '#EF4444', '#FFFFFF'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setRingColor(c)}
                  className={`w-5 h-5 rounded-full border-2 ${
                    ringColor === c ? 'border-[#111B21] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!previewUrl}
            onClick={() => {
              if (!previewUrl) return;
              onSave({
                id: `custom_${Date.now()}`,
                packId: 'my_stickers',
                packName: 'My Stickers',
                label: caption.trim() || 'My Sticker',
                emoji: '⭐',
                motion: 'bounce',
                url: previewUrl,
                isCustom: true,
              });
            }}
            className="w-full py-2.5 rounded-xl bg-[#1DAA61] disabled:opacity-40 text-white font-bold text-sm"
          >
            Save to My Stickers
          </button>
        </div>
      </div>
    </div>
  );
};
