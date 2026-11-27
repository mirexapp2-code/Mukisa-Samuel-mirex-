import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Image as ImageIcon, Send, Sparkles, X } from 'lucide-react';
import { compressImageFile, formatChatTime } from '../lib/mediaUtils';
import type { Conversation, PhotoItem } from '../types/mirex';

interface PhotosViewProps {
  photos: PhotoItem[];
  conversations: Conversation[];
  onUploadPhoto: (mediaUrl: string, caption: string) => void;
  onShareToStatus: (mediaUrl: string, caption: string) => Promise<void>;
  onSendToConversation: (convId: string, mediaUrl: string, caption: string) => Promise<void>;
  onOpenLightbox: (url: string, caption: string) => void;
  onBack?: () => void;
}

export function PhotosView({
  photos,
  conversations,
  onUploadPhoto,
  onShareToStatus,
  onSendToConversation,
  onOpenLightbox,
  onBack,
}: PhotosViewProps) {
  const [filter, setFilter] = useState<'all' | 'chat' | 'group' | 'status'>('all');
  const [forwardPhoto, setForwardPhoto] = useState<PhotoItem | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return photos;
    return photos.filter((p) => p.source === filter);
  }, [filter, photos]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 1200, 260000);
    onUploadPhoto(compressed, file.name.replace(/\.[^.]+$/, ''));
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleUpload}
        className="hidden"
      />

      <div className="px-4 py-3 bg-[#008069] dark:bg-[#182924] text-white border-b border-black/10 dark:border-white/5 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="p-1.5 -ml-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h2 className="font-bold text-lg">
                Photos
              </h2>
              <p className="text-xs text-[#D9FDD3]/85">
                Shared media across chats, groups &amp; status updates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] text-[#053322] text-xs font-bold hover:bg-[#3CE17A] transition-colors cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4" />
            Add Photo
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(['all', 'chat', 'group', 'status'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab
                  ? 'bg-white text-[#075E54]'
                  : 'bg-black/15 text-[#D9FDD3]/90 hover:bg-white/15'
              }`}
            >
              {tab === 'all'
                ? 'All Media'
                : tab === 'chat'
                  ? 'Chats'
                  : tab === 'group'
                    ? 'Groups'
                    : 'Status'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#00A884]/12 text-[#00A884] flex items-center justify-center mx-auto">
              <ImageIcon className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
              No photos here yet
            </p>
            <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
              Upload a photo or share images inside any chat or status update.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filtered.map((photo) => (
              <div
                key={photo.id}
                className="group relative aspect-square rounded-xl overflow-hidden bg-[#F0F2F5] dark:bg-[#202C33]"
              >
                <button
                  type="button"
                  onClick={() => onOpenLightbox(photo.mediaUrl, photo.caption)}
                  className="w-full h-full block cursor-pointer"
                >
                  <img
                    src={photo.mediaUrl}
                    alt={photo.caption || photo.sourceTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </button>

                <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white flex items-end justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium truncate">
                      {photo.sourceTitle}
                    </p>
                    <p className="text-[10px] text-white/75 truncate">
                      {formatChatTime(photo.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForwardPhoto(photo)}
                    aria-label="Share or forward photo"
                    className="p-1.5 rounded-full bg-white/20 hover:bg-[#00A884] text-white shrink-0 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Share / Forward Photo Sheet */}
      {forwardPhoto && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-black/5 dark:border-white/5 flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Share Photo
              </h3>
              <button
                type="button"
                onClick={() => setForwardPhoto(null)}
                className="p-1 rounded-full text-[#54656F] dark:text-[#8696A0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2 max-h-80 overflow-y-auto">
              <button
                type="button"
                onClick={async () => {
                  await onShareToStatus(
                    forwardPhoto.mediaUrl,
                    forwardPhoto.caption
                  );
                  setForwardPhoto(null);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[#00A884]/10 text-[#008069] dark:text-[#00A884] text-sm font-semibold hover:bg-[#00A884]/20 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Post to My Status
              </button>

              <p className="px-2 pt-2 text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                Send to a Chat or Group
              </p>
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={async () => {
                    await onSendToConversation(
                      conv.id,
                      forwardPhoto.mediaUrl,
                      forwardPhoto.caption
                    );
                    setForwardPhoto(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-left cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {conv.title}
                  </span>
                  <Send className="w-3.5 h-3.5 text-[#00A884] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
