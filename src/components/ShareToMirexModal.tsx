import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Film,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type {
  Conversation,
  DiscoverableGroup,
  IncomingSharePayload,
  MirexTVVideo,
} from '../types/mirex';
import { extractVideoThumbnail } from '../hooks/useMirexTV';
import { compressImageFile } from '../lib/mediaUtils';

interface ShareToMirexModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'outgoing' | 'incoming';
  outgoingVideo?: MirexTVVideo | null;
  incomingPayload?: IncomingSharePayload | null;
  conversations: Conversation[];
  officialGroups: DiscoverableGroup[];
  communityGroups: DiscoverableGroup[];
  onSendToGroup: (groupOrConvId: string, text: string, mediaUrl?: string) => Promise<void>;
  onSendToDirectChat: (convId: string, text: string, mediaUrl?: string) => Promise<void>;
  onPostToStatus: (input: {
    type: 'image' | 'text';
    mediaUrl?: string;
    caption: string;
    bgColor?: string;
  }) => Promise<void>;
  onOpenMirexTVUpload?: (file: File | null, caption: string) => void;
  onNotify: (msg: string) => void;
}

export function ShareToMirexModal({
  open,
  onClose,
  mode,
  outgoingVideo,
  incomingPayload,
  conversations,
  officialGroups,
  communityGroups,
  onSendToGroup,
  onSendToDirectChat,
  onPostToStatus,
  onOpenMirexTVUpload,
  onNotify,
}: ShareToMirexModalProps) {
  const [targetPicker, setTargetPicker] = useState<'menu' | 'group' | 'chat'>('menu');
  const [busy, setBusy] = useState(false);

  const directChats = useMemo(
    () =>
      conversations.filter(
        (c) => c.type === 'direct' && !c.id.startsWith('sys_') && c.creatorId !== 'mirex_official'
      ),
    [conversations]
  );

  const groupTargets = useMemo(() => {
    const byId = new Map<string, { id: string; title: string; subtitle: string }>();
    [...officialGroups, ...communityGroups].forEach((g) => {
      byId.set(g.conversationId || g.id, {
        id: g.conversationId || g.id,
        title: g.title,
        subtitle: g.category === 'official' ? 'Official Group' : 'Community Group',
      });
    });
    conversations
      .filter((c) => c.type === 'group')
      .forEach((c) => {
        if (!byId.has(c.id)) {
          byId.set(c.id, { id: c.id, title: c.title, subtitle: 'Joined Group' });
        }
      });
    return Array.from(byId.values());
  }, [communityGroups, conversations, officialGroups]);

  if (!open) return null;

  const buildShareText = (): string => {
    if (mode === 'outgoing' && outgoingVideo) {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const link = `${origin}/?tv=${encodeURIComponent(outgoingVideo.id)}`;
      return `🎬 ${outgoingVideo.creatorName} on Mirex Vibes: "${outgoingVideo.caption || 'Watch this video!'}"\n${link}`;
    }
    if (incomingPayload) {
      return [incomingPayload.title, incomingPayload.text, incomingPayload.url]
        .filter(Boolean)
        .join('\n')
        .trim();
    }
    return '';
  };

  const resolveOutgoingOrIncomingImage = async (): Promise<string | undefined> => {
    if (mode === 'outgoing' && outgoingVideo) {
      return outgoingVideo.thumbnailUrl || undefined;
    }
    if (incomingPayload?.file) {
      if (incomingPayload.file.type.startsWith('image/')) {
        return compressImageFile(incomingPayload.file, 960, 0.8);
      }
      if (incomingPayload.file.type.startsWith('video/')) {
        const thumb = await extractVideoThumbnail(incomingPayload.file);
        return thumb || undefined;
      }
    }
    return undefined;
  };

  const handleShareExternal = async (platform: 'whatsapp' | 'facebook' | 'tiktok' | 'instagram' | 'copy' | 'native') => {
    const shareText = buildShareText();
    const shareUrl =
      mode === 'outgoing' && outgoingVideo
        ? `${window.location.origin}/?tv=${encodeURIComponent(outgoingVideo.id)}`
        : incomingPayload?.url || window.location.origin;

    if (platform === 'copy') {
      await navigator.clipboard?.writeText(shareText).catch(() => {});
      onNotify('Link copied! Paste anywhere.');
      return;
    }
    if (platform === 'native' && navigator.share) {
      try {
        await navigator.share({ title: 'Mirex Vibes', text: shareText, url: shareUrl });
        return;
      } catch {
        return;
      }
    }
    if (platform === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
      return;
    }
    if (platform === 'facebook') {
      window.open(
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(shareText)}`,
        '_blank',
        'noopener,noreferrer'
      );
      return;
    }
    if (platform === 'tiktok' || platform === 'instagram') {
      await navigator.clipboard?.writeText(shareText).catch(() => {});
      if (navigator.share) {
        try {
          await navigator.share({ title: 'Share on Mirex Vibes', text: shareText, url: shareUrl });
          return;
        } catch {
          // fallback below
        }
      }
      onNotify(
        `Copied video link for ${platform === 'tiktok' ? 'TikTok' : 'Instagram'}! Paste in your post or story.`
      );
    }
  };

  const handleSendDestination = async (destType: 'group' | 'chat', targetId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const text = buildShareText() || 'Shared via Mirex';
      const thumb = await resolveOutgoingOrIncomingImage();
      if (destType === 'group') {
        await onSendToGroup(targetId, text, thumb);
      } else {
        await onSendToDirectChat(targetId, text, thumb);
      }
      setTargetPicker('menu');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handlePostStatus = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const caption = buildShareText() || 'Shared on Mirex';
      const thumb = await resolveOutgoingOrIncomingImage();
      await onPostToStatus({
        type: thumb ? 'image' : 'text',
        mediaUrl: thumb,
        caption: caption.slice(0, 240),
        bgColor: '#075E54',
      });
      onNotify('Shared to your 24h Status!');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#12161B] text-white rounded-t-3xl sm:rounded-2xl border border-white/10 shadow-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-sm">
              {mode === 'incoming'
                ? 'Share to Mirex'
                : targetPicker === 'group'
                  ? 'Send to Mirex Group'
                  : targetPicker === 'chat'
                    ? 'Send to 1-1 Chat'
                    : 'Share Video'}
            </h3>
            <p className="text-[11px] text-white/60">
              {mode === 'incoming'
                ? 'Choose where to send the shared video, photo, or link'
                : 'Share inside Mirex or to external apps'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (targetPicker !== 'menu') {
                setTargetPicker('menu');
              } else {
                onClose();
              }
            }}
            className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {mode === 'incoming' && incomingPayload && (
            <div className="p-3 rounded-2xl bg-black/40 border border-white/10 space-y-2">
              {incomingPayload.previewUrl && incomingPayload.mimeType.startsWith('video/') && (
                <video
                  src={incomingPayload.previewUrl}
                  controls
                  className="w-full max-h-44 rounded-xl bg-black"
                />
              )}
              {incomingPayload.previewUrl && incomingPayload.mimeType.startsWith('image/') && (
                <img
                  src={incomingPayload.previewUrl}
                  alt="Shared media"
                  className="w-full max-h-44 object-cover rounded-xl"
                />
              )}
              {(incomingPayload.title || incomingPayload.text || incomingPayload.url) && (
                <p className="text-xs text-white/80 break-words">
                  {[incomingPayload.title, incomingPayload.text, incomingPayload.url]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          )}

          {targetPicker === 'menu' ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTargetPicker('group')}
                  className="p-3.5 rounded-2xl bg-white/8 hover:bg-white/12 border border-white/10 flex items-center gap-3 text-left cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-full bg-[#25D366]/20 text-[#25D366] flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold">Mirex Group</p>
                    <p className="text-[11px] text-white/60 truncate">Official &amp; Community</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetPicker('chat')}
                  className="p-3.5 rounded-2xl bg-white/8 hover:bg-white/12 border border-white/10 flex items-center gap-3 text-left cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold">1-1 Chat</p>
                    <p className="text-[11px] text-white/60 truncate">Send to a friend</p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePostStatus()}
                  className="p-3.5 rounded-2xl bg-white/8 hover:bg-white/12 border border-white/10 flex items-center gap-3 text-left cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold">Mirex Status</p>
                    <p className="text-[11px] text-white/60 truncate">24h story update</p>
                  </div>
                </button>

                {mode === 'incoming' && onOpenMirexTVUpload && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenMirexTVUpload(
                        incomingPayload?.file && incomingPayload.file.type.startsWith('video/')
                          ? incomingPayload.file
                          : null,
                        buildShareText()
                      );
                      onClose();
                    }}
                    className="p-3.5 rounded-2xl bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/40 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-full bg-[#25D366] text-[#052814] flex items-center justify-center shrink-0">
                      <Film className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#25D366]">Mirex Vibes</p>
                      <p className="text-[11px] text-white/75 truncate">Post to video feed</p>
                    </div>
                  </button>
                )}
              </div>

              {mode === 'outgoing' && (
                <div className="space-y-2 pt-1 border-t border-white/10">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                    Share to Other Apps
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleShareExternal('whatsapp')}
                      className="py-2.5 px-2 rounded-xl bg-[#25D366]/15 border border-[#25D366]/30 text-xs font-bold text-[#25D366] cursor-pointer"
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareExternal('tiktok')}
                      className="py-2.5 px-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold cursor-pointer"
                    >
                      TikTok
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareExternal('instagram')}
                      className="py-2.5 px-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-bold text-rose-300 cursor-pointer"
                    >
                      Instagram
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareExternal('facebook')}
                      className="py-2.5 px-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-xs font-bold text-sky-300 cursor-pointer"
                    >
                      Facebook
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareExternal('copy')}
                      className="py-2.5 px-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </button>
                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                      <button
                        type="button"
                        onClick={() => void handleShareExternal('native')}
                        className="py-2.5 px-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>More</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : targetPicker === 'group' ? (
            <div className="space-y-1.5">
              {groupTargets.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendDestination('group', grp.id)}
                  className="w-full p-3 rounded-xl bg-white/6 hover:bg-white/12 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{grp.title}</p>
                    <p className="text-[11px] text-white/55">{grp.subtitle}</p>
                  </div>
                  <Send className="w-4 h-4 text-[#25D366] shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {directChats.length === 0 ? (
                <p className="text-xs text-white/60 text-center py-6">
                  No 1-on-1 chats yet. Start a chat in Chats tab first.
                </p>
              ) : (
                directChats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSendDestination('chat', c.id)}
                    className="w-full p-3 rounded-xl bg-white/6 hover:bg-white/12 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <span className="text-sm font-bold truncate">{c.title}</span>
                    <Send className="w-4 h-4 text-[#25D366] shrink-0" />
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
