import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BadgeCheck,
  Ban,
  Bell,
  BellOff,
  Camera,
  Check,
  CheckCheck,
  Crown,
  Download,
  Image as ImageIcon,
  LogIn,
  Mail,
  Moon,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  Search,
  Sparkles,
  Star,
  Sun,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { findTeamGroupByTitle } from '../data/footballData';
import { formatChatTime, isProfileOnline, resolveVisiblePhoto } from '../lib/mediaUtils';
import type {
  AppTheme,
  Contact,
  Conversation,
  ConversationMember,
  Message,
  PromCrown,
  StarredMessageItem,
  UserPublic,
} from '../types/mirex';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Avatar } from './Avatar';

interface ChatListPaneProps {
  conversations: Conversation[];
  activeConvId: string | null;
  currentUid: string;
  contacts: Contact[];
  peerProfiles: Record<string, UserPublic>;
  messagesByConv?: Record<string, Message[]>;
  membersByConv?: Record<string, ConversationMember[]>;
  starredMessages: StarredMessageItem[];
  archivedConvIdSet?: Set<string>;
  pinnedConvIdSet?: Set<string>;
  mutedConvIdSet?: Set<string>;
  blockedUidSet?: Set<string>;
  typingUsersByConv?: Record<string, Array<{ uid: string; displayName: string }>>;
  draftsByConv?: Record<string, string>;
  isCloudMode: boolean;
  isGuest?: boolean;
  userDisplayName?: string;
  theme: AppTheme;
  readReceipts?: boolean;
  onSelectConv: (convId: string) => void;
  onMarkUnread?: (convId: string) => void;
  onToggleArchive?: (convId: string) => void;
  onTogglePin?: (convId: string) => void;
  onToggleMute?: (convId: string) => void;
  onBulkPin?: (convIds: string[], pin: boolean) => void;
  onBulkMute?: (convIds: string[], mute: boolean) => void;
  onBlockUser?: (uid: string, name?: string) => void;
  onDeleteConversations?: (convIds: string[]) => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenInvite: () => void;
  onOpenMirexAI: (initialPrompt?: string) => void;
  onOpenProfile: () => void;
  onOpenPhotos: () => void;
  onQuickCameraPhoto: (file: File) => void;
  onToggleTheme: () => void;
  onSignIn: () => void;
  activePromCrowns?: PromCrown[];
  onOpenPromModal?: () => void;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim();
  if (!trimmed || !text) return <>{text}</>;
  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return <>{text}</>;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + trimmed.length);
  const after = text.slice(idx + trimmed.length);
  return (
    <>
      {before}
      <span className="font-semibold text-[#1DAA61]">{match}</span>
      {after}
    </>
  );
}

export function ChatListPane({
  conversations,
  activeConvId,
  currentUid,
  contacts,
  peerProfiles,
  messagesByConv,
  membersByConv,
  starredMessages,
  archivedConvIdSet,
  pinnedConvIdSet,
  mutedConvIdSet,
  blockedUidSet,
  typingUsersByConv,
  draftsByConv,
  isCloudMode,
  isGuest = false,
  userDisplayName = '',
  theme,
  readReceipts = true,
  onSelectConv,
  onMarkUnread,
  onToggleArchive,
  onTogglePin,
  onToggleMute,
  onBulkPin,
  onBulkMute,
  onBlockUser,
  onDeleteConversations,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenInvite,
  onOpenMirexAI,
  onOpenProfile,
  onOpenPhotos,
  onQuickCameraPhoto,
  onToggleTheme,
  onSignIn,
  activePromCrowns = [],
  onOpenPromModal,
}: ChatListPaneProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'favorites' | 'groups'>('all');
  const [showStarredView, setShowStarredView] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<Set<string>>(new Set());
  const [rowMenuConvId, setRowMenuConvId] = useState<string | null>(null);
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[] | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const rowLongPressRef = useRef<number | null>(null);
  const rowLongPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const rowLongPressTriggeredRef = useRef(false);
  const { isInstallable, install } = usePWAInstall();
  const [lastAiPreview, setLastAiPreview] = useState<{
    text: string;
    createdAt: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('mirex_ai_thread_v1');
      if (!raw) return null;
      const arr = JSON.parse(raw) as Array<{ text?: string; createdAt?: number }>;
      const last = [...arr].reverse().find((m) => m?.text?.trim());
      return last?.text
        ? { text: last.text, createdAt: last.createdAt || Date.now() }
        : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const refresh = () => {
      try {
        const raw = localStorage.getItem('mirex_ai_thread_v1');
        if (!raw) {
          setLastAiPreview(null);
          return;
        }
        const arr = JSON.parse(raw) as Array<{ text?: string; createdAt?: number }>;
        const last = [...arr].reverse().find((m) => m?.text?.trim());
        setLastAiPreview(
          last?.text ? { text: last.text, createdAt: last.createdAt || Date.now() } : null
        );
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('mirex-ai-updated', refresh);
    return () => window.removeEventListener('mirex-ai-updated', refresh);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const contactUids = useMemo(
    () => new Set(contacts.map((c) => c.linkedUid).filter(Boolean)),
    [contacts]
  );

  const contactByLinkedUid = useMemo(() => {
    const map: Record<string, Contact> = {};
    for (const c of contacts) {
      if (c.linkedUid) map[c.linkedUid] = c;
    }
    return map;
  }, [contacts]);

  const trimmedQuery = searchQuery.trim();
  const lowerQuery = trimmedQuery.toLowerCase();

  const archivedConversations = useMemo(
    () => conversations.filter((c) => archivedConvIdSet?.has(c.id)),
    [archivedConvIdSet, conversations]
  );

  const archivedUnreadCount = useMemo(
    () =>
      archivedConversations.reduce(
        (acc, c) => acc + (c.unreadCount || 0),
        0
      ),
    [archivedConversations]
  );

  const unreadChatCount = useMemo(
    () =>
      conversations.filter(
        (c) => !archivedConvIdSet?.has(c.id) && (c.unreadCount || 0) > 0
      ).length,
    [archivedConvIdSet, conversations]
  );

  const filteredResults = useMemo(() => {
    const results: Array<{
      conv: Conversation;
      matchedMessage: Message | null;
      matchedContactName: string | null;
      isArchived: boolean;
    }> = [];

    for (const conv of conversations) {
      const isArchived = Boolean(archivedConvIdSet?.has(conv.id));

      if (showArchived) {
        if (!isArchived) continue;
      } else if (!lowerQuery && isArchived) {
        continue;
      }

      if (!showArchived && !lowerQuery) {
        if (chatFilter === 'unread' && (conv.unreadCount || 0) <= 0) continue;
        if (chatFilter === 'groups' && conv.type !== 'group') continue;
        if (chatFilter === 'favorites') {
          const isFavContact = conv.participantIds.some(
            (pid) => pid !== currentUid && Boolean(contactByLinkedUid[pid]?.isFavorite)
          );
          const isPinned = Boolean(pinnedConvIdSet?.has(conv.id));
          if (!isFavContact && !isPinned) continue;
        }
      }

      if (!lowerQuery) {
        results.push({ conv, matchedMessage: null, matchedContactName: null, isArchived });
        continue;
      }

      const titleMatch = conv.title.toLowerCase().includes(lowerQuery);
      const lastMsgMatch = conv.lastMessageText.toLowerCase().includes(lowerQuery);
      const draftMatch = (draftsByConv?.[conv.id] || '').toLowerCase().includes(lowerQuery);

      let matchedContactName: string | null = null;
      for (const uid of conv.participantIds) {
        if (uid === currentUid) continue;
        const contact = contactByLinkedUid[uid];
        const profile = peerProfiles[uid];
        const candidates = [
          contact?.name,
          contact?.phone,
          contact?.email,
          profile?.displayName,
        ].filter((v): v is string => Boolean(v));
        if (candidates.some((v) => v.toLowerCase().includes(lowerQuery))) {
          matchedContactName = contact?.name || profile?.displayName || null;
          break;
        }
      }
      if (!matchedContactName && membersByConv?.[conv.id]) {
        const memMatch = membersByConv[conv.id].find(
          (m) => m.uid !== currentUid && m.displayName.toLowerCase().includes(lowerQuery)
        );
        if (memMatch) matchedContactName = memMatch.displayName;
      }

      let matchedMessage: Message | null = null;
      const convMsgs = messagesByConv?.[conv.id] || [];
      for (let i = convMsgs.length - 1; i >= 0; i -= 1) {
        const m = convMsgs[i];
        if (
          m.text.toLowerCase().includes(lowerQuery) ||
          m.senderName.toLowerCase().includes(lowerQuery)
        ) {
          matchedMessage = m;
          break;
        }
      }

      if (titleMatch || lastMsgMatch || draftMatch || matchedContactName || matchedMessage) {
        results.push({ conv, matchedMessage, matchedContactName, isArchived });
      }
    }

    return results;
  }, [
    archivedConvIdSet,
    chatFilter,
    contactByLinkedUid,
    conversations,
    currentUid,
    draftsByConv,
    lowerQuery,
    membersByConv,
    messagesByConv,
    peerProfiles,
    pinnedConvIdSet,
    showArchived,
  ]);

  const filteredStarred = useMemo(() => {
    if (!lowerQuery) return starredMessages;
    return starredMessages.filter(
      (sm) =>
        sm.text.toLowerCase().includes(lowerQuery) ||
        sm.senderName.toLowerCase().includes(lowerQuery) ||
        sm.conversationTitle.toLowerCase().includes(lowerQuery)
    );
  }, [lowerQuery, starredMessages]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21] relative">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onQuickCameraPhoto(file);
        }}
        className="hidden"
      />

      {/* Top Bar OR Multi-Select Action Bar */}
      {selectedConvIds.size > 0 ? (
        <header
          aria-label="Selected chats actions"
          className="h-[56px] px-3 bg-[#008069] dark:bg-[#202C33] text-white border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedConvIds(new Set())}
              aria-label="Clear selected chats"
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="font-semibold text-[16px] tabular-nums">
              {selectedConvIds.size} selected
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {(() => {
              const ids = Array.from(selectedConvIds);
              const allPinned = ids.every((id) => pinnedConvIdSet?.has(id));
              const allMuted = ids.every((id) => mutedConvIdSet?.has(id));
              return (
                <>
                  {(onBulkPin || onTogglePin) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onBulkPin) {
                          onBulkPin(ids, !allPinned);
                        } else if (onTogglePin) {
                          ids.forEach((id) => onTogglePin(id));
                        }
                        setSelectedConvIds(new Set());
                      }}
                      title={allPinned ? 'Unpin selected' : 'Pin selected'}
                      aria-label={allPinned ? 'Unpin selected' : 'Pin selected'}
                      className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                    >
                      {allPinned ? <PinOff className="w-5 h-5" /> : <Pin className="w-5 h-5" />}
                    </button>
                  )}
                  {(onBulkMute || onToggleMute) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onBulkMute) {
                          onBulkMute(ids, !allMuted);
                        } else if (onToggleMute) {
                          ids.forEach((id) => onToggleMute(id));
                        }
                        setSelectedConvIds(new Set());
                      }}
                      title={allMuted ? 'Unmute selected' : 'Mute selected'}
                      aria-label={allMuted ? 'Unmute selected' : 'Mute selected'}
                      className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                    >
                      {allMuted ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
                    </button>
                  )}
                  {onToggleArchive && (
                    <button
                      type="button"
                      onClick={() => {
                        ids.forEach((id) => onToggleArchive(id));
                        setSelectedConvIds(new Set());
                      }}
                      title="Archive selected"
                      aria-label="Archive selected"
                      className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                    >
                      <Archive className="w-5 h-5" />
                    </button>
                  )}
                  {onDeleteConversations && (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmIds(ids)}
                      title="Delete selected chats"
                      aria-label="Delete selected chats"
                      className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-rose-500/40 cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </header>
      ) : showArchived ? (
        <header className="h-[56px] px-3 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowArchived(false)}
            aria-label="Back to chats"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-bold text-[19px] text-[#111B21] dark:text-[#E9EDEF] leading-tight">
              Archived
            </h1>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              {archivedConversations.length}{' '}
              {archivedConversations.length === 1 ? 'chat' : 'chats'}
            </p>
          </div>
        </header>
      ) : showStarredView ? (
        <header className="h-[56px] px-3 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowStarredView(false)}
            aria-label="Back to chats"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-bold text-[19px] text-[#111B21] dark:text-[#E9EDEF]">
            Starred messages
          </h1>
        </header>
      ) : (
        <header className="h-[56px] px-4 bg-white dark:bg-[#111B21] flex items-center justify-between gap-2 shrink-0">
          <h1 className="font-bold text-[24px] tracking-tight text-[#1DAA61] dark:text-[#25D366]">
            Mirex
          </h1>

          <div className="flex items-center gap-1 relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => onOpenMirexAI()}
              aria-label="Open Meta AI"
              title="Meta AI"
              className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#7C3AED] p-[2.5px] flex items-center justify-center shadow-xs hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <span className="w-full h-full rounded-full bg-white dark:bg-[#111B21] flex items-center justify-center">
                <span className="w-3 h-3 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#25D366]" />
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenNewChat}
              aria-label="Contacts"
              title="Contacts"
              className="h-9 px-3 rounded-full bg-[#E7FCE3] dark:bg-[#005C4B]/70 hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Contacts</span>
            </button>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              aria-label="Open camera"
              title="Camera"
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <Camera className="w-[20px] h-[20px]" />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="More options"
              aria-expanded={menuOpen}
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <MoreVertical className="w-[20px] h-[20px]" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-12 z-40 w-56 py-1.5 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenNewGroup();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Users className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  New group
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenNewChat();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  Contacts
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowStarredView(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Star className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  Starred messages
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenPhotos();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  Photos &amp; Media
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMirexAI();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-[#1DAA61]" />
                  Ask Mirex AI
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleTheme();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#54656F]" />
                  )}
                  {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                </button>
                <div className="my-1 border-t border-black/6 dark:border-white/10" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <User className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  Profile &amp; Settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    if (isInstallable) {
                      void install();
                    } else {
                      onOpenProfile();
                    }
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#1DAA61]" />
                  {isInstallable ? 'Install Mirex on Phone' : 'Install App & Palm Store'}
                </button>
                {!isCloudMode && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignIn();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-semibold text-[#1DAA61] dark:text-[#25D366] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    Sign in with Google
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
      )}

      {/* Search Bar: Rounded grey bar "Ask Meta AI or Search" */}
      {!showArchived && !showStarredView && (
        <div className="px-4 pb-2 pt-0.5 bg-white dark:bg-[#111B21] shrink-0 space-y-2">
          <div className="relative flex items-center bg-[#F0F2F5] dark:bg-[#202C33] rounded-full h-11 px-3.5 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenMirexAI(trimmedQuery || undefined)}
              aria-label="Open Meta AI"
              title="Ask Meta AI"
              className="w-6 h-6 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#7C3AED] p-[2px] shrink-0 cursor-pointer hover:scale-105 transition-transform"
            >
              <span className="w-full h-full rounded-full bg-[#F0F2F5] dark:bg-[#202C33] flex items-center justify-center">
                <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-tr from-[#0064E0] to-[#00C853]" />
              </span>
            </button>
            <Search className="w-4 h-4 text-[#667781] dark:text-[#8696A0] shrink-0 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  setSearchQuery('');
                } else if (
                  e.key === 'Enter' &&
                  trimmedQuery &&
                  (trimmedQuery.startsWith('?') ||
                    trimmedQuery.startsWith('@') ||
                    filteredResults.length === 0)
                ) {
                  e.preventDefault();
                  onOpenMirexAI(trimmedQuery.replace(/^[?@]\s*/, ''));
                }
              }}
              aria-label="Ask Meta AI or Search"
              placeholder="Ask Meta AI or Search"
              className="flex-1 min-w-0 bg-transparent text-[15px] text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-1 text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!trimmedQuery && (
            <div className="flex items-center gap-2 overflow-x-auto pt-0.5 pb-0.5 no-scrollbar">
              {(
                [
                  { id: 'all', label: 'All' },
                  {
                    id: 'unread',
                    label: unreadChatCount > 0 ? `Unread ${unreadChatCount}` : 'Unread',
                  },
                  { id: 'favorites', label: 'Favorites' },
                  { id: 'groups', label: 'Groups' },
                ] as const
              ).map((pill) => {
                const active = chatFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setChatFilter(pill.id)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#D8FDD2] dark:bg-[#0A332C] text-[#008069] dark:text-[#25D366]'
                        : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0] hover:bg-[#E9EDEF] dark:hover:bg-[#2A3942]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          )}

          {trimmedQuery && (
            <button
              type="button"
              onClick={() => onOpenMirexAI(trimmedQuery)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#EEF6FF] dark:bg-[#132538] text-left hover:bg-[#DCEEFF] dark:hover:bg-[#1A3550] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-4 h-4 text-[#0064E0] dark:text-[#38BDF8] shrink-0" />
                <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                  Ask Meta AI: &ldquo;{trimmedQuery}&rdquo;
                </span>
              </div>
              <span className="text-xs font-semibold text-[#0064E0] dark:text-[#38BDF8] shrink-0">
                Ask
              </span>
            </button>
          )}
        </div>
      )}

      {/* Top Guest / Sign in to save chats bar */}
      {!isCloudMode && !showArchived && !showStarredView && !trimmedQuery && (
        <div className="mx-4 mb-1.5 px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isGuest && userDisplayName ? (
              <>
                <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {userDisplayName}
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/18 text-amber-800 dark:text-amber-300 border border-amber-500/25 text-[10px] font-bold uppercase tracking-wide shrink-0">
                  Guest
                </span>
              </>
            ) : (
              <span className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate">
                Sign in with Google or Phone to chat live
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-3 py-1 rounded-full bg-[#25D366] text-[#053322] text-xs font-bold shrink-0 hover:brightness-95 cursor-pointer"
          >
            Sign in to save chats
          </button>
        </div>
      )}

      {/* Chat Stream List */}
      <div className="flex-1 overflow-y-auto pb-20">
        {/* Prom King / Queen Spotlight Strip ON TOP of Chat List */}
        {!showArchived && !showStarredView && !trimmedQuery && (
          <div className="mx-3 mt-1.5 mb-1.5 p-2.5 rounded-2xl bg-gradient-to-r from-amber-500/12 via-yellow-400/10 to-amber-500/12 border border-amber-500/30">
            {activePromCrowns.length === 0 ? (
              <div className="flex items-center justify-between gap-2 text-xs text-[#54656F] dark:text-[#E9EDEF]">
                <button
                  type="button"
                  onClick={() => onOpenPromModal?.()}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 flex items-center justify-center shrink-0 shadow-[0_0_10px_rgba(245,158,11,0.5)]">
                    <Crown className="w-4 h-4 text-[#451A03]" />
                  </span>
                  <p className="text-[11.5px] font-semibold leading-snug">
                    No Prom King/Queen yet - Be the first to pay 5000/= and wear the crown 👑
                  </p>
                </button>
                {onOpenPromModal && (
                  <button
                    type="button"
                    onClick={onOpenPromModal}
                    className="px-2.5 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-[#451A03] text-[10.5px] font-black shadow-[0_0_10px_rgba(245,158,11,0.55)] hover:brightness-105 shrink-0 cursor-pointer"
                  >
                    PAY 5000/=
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    <Crown className="w-3.5 h-3.5 text-amber-500 drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]" />
                    <span>Prom Kings &amp; Queens of the Week</span>
                  </div>
                  {onOpenPromModal && (
                    <button
                      type="button"
                      onClick={onOpenPromModal}
                      className="px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-[#451A03] text-[10px] font-black shadow-xs hover:brightness-105 shrink-0 cursor-pointer"
                    >
                      Wear Crown 👑
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {activePromCrowns.map((crown) => (
                    <button
                      key={crown.id}
                      type="button"
                      onClick={() => onSelectConv(crown.conversationId)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#182229] border border-amber-400/45 shadow-xs hover:border-amber-500 shrink-0 cursor-pointer text-left"
                    >
                      <Avatar
                        name={crown.winnerName}
                        photoUrl={crown.winnerPhotoUrl}
                        size="xs"
                      />
                      <div className="min-w-0 max-w-[140px]">
                        <p className="text-[11.5px] font-extrabold text-amber-700 dark:text-amber-300 truncate flex items-center gap-1">
                          <span aria-hidden="true">👑</span>
                          <span className="truncate">{crown.winnerName}</span>
                        </p>
                        <p className="text-[10px] text-[#667781] dark:text-[#8696A0] truncate">
                          {crown.role === 'queen' ? 'Prom Queen' : 'Prom King'} · {crown.conversationTitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Archived Row (always accessible on Chats Home matching Screen 1) */}
        {!showArchived && !showStarredView && !trimmedQuery && (
          <button
            type="button"
            onClick={() => setShowArchived(true)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-12 h-10 flex items-center justify-center shrink-0 text-[#54656F] dark:text-[#AEBAC1]">
                <Archive className="w-5 h-5" />
              </div>
              <span className="font-semibold text-[15.5px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                Archived
              </span>
            </div>
            {(archivedUnreadCount > 0 || archivedConversations.length > 0) && (
              <span className="text-xs font-semibold text-[#1DAA61] dark:text-[#25D366] tabular-nums shrink-0 pr-1">
                {archivedUnreadCount > 0 ? archivedUnreadCount : archivedConversations.length}
              </span>
            )}
          </button>
        )}

        {/* Pinned Top "Ask Meta AI" Row — Auto-opens inside Mirex */}
        {!showArchived &&
          !showStarredView &&
          (!trimmedQuery ||
            'meta ai'.includes(lowerQuery) ||
            'mirex ai'.includes(lowerQuery) ||
            'ask meta ai'.includes(lowerQuery) ||
            'ai'.includes(lowerQuery)) && (
            <button
              type="button"
              onClick={() => onOpenMirexAI()}
              className="w-full flex items-center gap-3.5 px-4 py-3 text-left hover:bg-[#F5F8FF] dark:hover:bg-[#16222E] transition-colors cursor-pointer min-h-[72px] border-b border-black/5 dark:border-white/5"
            >
              <div className="relative shrink-0">
                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#7C3AED] p-[3px] shadow-xs">
                  <div className="w-full h-full rounded-full bg-white dark:bg-[#111B21] flex items-center justify-center">
                    <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#25D366]" />
                  </div>
                </div>
                <span
                  aria-label="Online"
                  className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#00C853] ring-2 ring-white dark:ring-[#111B21]"
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-[16px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                      Ask Meta AI
                    </span>
                    <BadgeCheck
                      aria-label="Meta AI Inside Mirex"
                      className="w-4 h-4 text-[#0064E0] dark:text-[#38BDF8] shrink-0"
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] tabular-nums shrink-0">
                    {lastAiPreview ? formatChatTime(lastAiPreview.createdAt) : 'Inside Mirex'}
                  </span>
                </div>
                <p className="text-[14px] text-[#667781] dark:text-[#8696A0] truncate mt-0.5">
                  {lastAiPreview
                    ? lastAiPreview.text
                    : 'Tap to open Meta AI instantly inside Mirex'}
                </p>
              </div>
            </button>
          )}

        {showStarredView ? (
          filteredStarred.length === 0 ? (
            <div className="px-6 py-16 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                <Star className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                No starred messages yet
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                Tap and star any message inside a chat to save it here.
              </p>
            </div>
          ) : (
            filteredStarred.map((sm) => (
              <button
                key={sm.id}
                type="button"
                onClick={() => {
                  setShowStarredView(false);
                  onSelectConv(sm.conversationId);
                }}
                className="w-full px-4 py-3 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors cursor-pointer space-y-1 border-b border-black/[0.04] dark:border-white/[0.04]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1DAA61] truncate">
                    {sm.senderName} · {sm.conversationTitle}
                  </span>
                  <span className="text-[11px] text-[#667781] dark:text-[#8696A0] tabular-nums shrink-0">
                    {formatChatTime(sm.createdAt)}
                  </span>
                </div>
                <p className="text-sm text-[#111B21] dark:text-[#E9EDEF] line-clamp-2">
                  {sm.text || (sm.type === 'image' ? 'Photo' : 'Voice note')}
                </p>
              </button>
            ))
          )
        ) : filteredResults.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
              {showArchived
                ? 'No archived chats'
                : trimmedQuery
                  ? 'No matching chats or messages'
                  : 'No conversations yet'}
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              {showArchived
                ? 'Archive any chat from inside its options to keep it tucked away here.'
                : trimmedQuery
                  ? `No contacts or messages matched "${trimmedQuery}".`
                  : 'Tap the + button below to message a contact or invite friends.'}
            </p>
            {!showArchived && !trimmedQuery && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={onOpenNewChat}
                  className="px-4 py-2 rounded-full bg-[#25D366] text-[#053322] text-xs font-bold cursor-pointer"
                >
                  Start Chat
                </button>
                <button
                  type="button"
                  onClick={onOpenInvite}
                  className="px-4 py-2 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold cursor-pointer"
                >
                  Invite Friends
                </button>
              </div>
            )}
          </div>
        ) : (
          filteredResults.map(({ conv, matchedMessage, matchedContactName, isArchived }) => {
            const matchedTeam =
              conv.type === 'group' ? findTeamGroupByTitle(conv.title) : undefined;
            const isActive = conv.id === activeConvId;
            const peerUid =
              conv.type === 'direct'
                ? conv.participantIds.find((id) => id !== currentUid) || ''
                : '';
            const peerProfile = peerUid ? peerProfiles[peerUid] : undefined;
            const isPeerContact = peerUid ? contactUids.has(peerUid) : false;
            const displayPhoto =
              conv.type === 'group'
                ? conv.photoUrl
                : resolveVisiblePhoto(peerProfile, false, isPeerContact) || conv.photoUrl;
            const isOutgoingLast = conv.lastMessageSenderId === currentUid;
            const previewTime = matchedMessage?.createdAt || conv.lastMessageAt;
            const unreadCount = conv.unreadCount || 0;
            const isPinned = Boolean(pinnedConvIdSet?.has(conv.id));
            const isMuted = Boolean(mutedConvIdSet?.has(conv.id));
            const isBlockedPeer = Boolean(peerUid && blockedUidSet?.has(peerUid));
            const isSelected = selectedConvIds.has(conv.id);
            const isRowMenuOpen = rowMenuConvId === conv.id;
            const convMembers = membersByConv?.[conv.id] || [];
            const otherMembers = convMembers.filter((m) => m.uid !== currentUid);
            const latestPeerReadAt =
              otherMembers.length > 0
                ? Math.max(...otherMembers.map((m) => m.updatedAt || 0))
                : 0;
            const isLastReviewed =
              otherMembers.length > 0
                ? readReceipts && latestPeerReadAt >= conv.lastMessageAt
                : readReceipts;

            const toggleRowSelected = (cid: string) => {
              setSelectedConvIds((prev) => {
                const next = new Set(prev);
                if (next.has(cid)) next.delete(cid);
                else next.add(cid);
                return next;
              });
            };

            return (
              <div
                key={conv.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setRowMenuConvId((prev) => (prev === conv.id ? null : conv.id));
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  if (rowLongPressRef.current !== null) {
                    window.clearTimeout(rowLongPressRef.current);
                  }
                  rowLongPressTriggeredRef.current = false;
                  rowLongPressStartRef.current = { x: e.clientX, y: e.clientY };
                  rowLongPressRef.current = window.setTimeout(() => {
                    rowLongPressTriggeredRef.current = true;
                    setRowMenuConvId(null);
                    setSelectedConvIds((prev) => {
                      const next = new Set(prev);
                      next.add(conv.id);
                      return next;
                    });
                  }, 450);
                }}
                onPointerMove={(e) => {
                  if (rowLongPressStartRef.current) {
                    const dx = Math.abs(e.clientX - rowLongPressStartRef.current.x);
                    const dy = Math.abs(e.clientY - rowLongPressStartRef.current.y);
                    if (dx > 10 || dy > 10) {
                      if (rowLongPressRef.current !== null) {
                        window.clearTimeout(rowLongPressRef.current);
                        rowLongPressRef.current = null;
                      }
                      rowLongPressStartRef.current = null;
                    }
                  }
                }}
                onPointerUp={() => {
                  if (rowLongPressRef.current !== null) {
                    window.clearTimeout(rowLongPressRef.current);
                    rowLongPressRef.current = null;
                  }
                  rowLongPressStartRef.current = null;
                }}
                onPointerCancel={() => {
                  if (rowLongPressRef.current !== null) {
                    window.clearTimeout(rowLongPressRef.current);
                    rowLongPressRef.current = null;
                  }
                  rowLongPressStartRef.current = null;
                }}
                className={`group relative flex items-center transition-colors ${
                  isSelected
                    ? 'bg-[#D8FDD2]/65 dark:bg-[#005C4B]/45'
                    : isActive
                      ? 'bg-[#F0F2F5] dark:bg-[#202C33]'
                      : 'hover:bg-[#F5F6F6] dark:hover:bg-[#182229]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (rowLongPressTriggeredRef.current) {
                      rowLongPressTriggeredRef.current = false;
                      return;
                    }
                    if (rowMenuConvId) {
                      setRowMenuConvId(null);
                      return;
                    }
                    if (selectedConvIds.size > 0) {
                      toggleRowSelected(conv.id);
                      return;
                    }
                    onSelectConv(conv.id);
                  }}
                  className="flex-1 min-w-0 flex items-center gap-3.5 px-4 py-3 text-left cursor-pointer min-h-[72px]"
                >
                  <div className="relative shrink-0">
                    <Avatar
                      name={conv.title}
                      photoUrl={displayPhoto}
                      isGroup={conv.type === 'group'}
                      isOnline={!isBlockedPeer && isProfileOnline(peerProfile)}
                      size={matchedTeam ? 'lg' : 'md'}
                    />
                    {isSelected && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#00A884] text-white border-2 border-white dark:border-[#111B21] flex items-center justify-center shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[16px] text-[#111B21] dark:text-[#E9EDEF] truncate ${
                            unreadCount > 0 || conv.type === 'group'
                              ? 'font-bold'
                              : 'font-semibold'
                          }`}
                        >
                          <HighlightMatch text={conv.title} query={trimmedQuery} />
                        </span>
                        {activePromCrowns.some((c) => c.conversationId === conv.id) && (
                          <span
                            title="Has active Prom King / Queen"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/18 text-amber-600 dark:text-amber-300 text-[10px] font-bold shrink-0 shadow-[0_0_8px_rgba(245,158,11,0.35)]"
                          >
                            <Crown className="w-3 h-3 text-amber-500" />
                          </span>
                        )}
                        {(conv.id.startsWith('sys_') || conv.creatorId === 'mirex_official') && (
                          <BadgeCheck
                            aria-label="Verified Mirex official account"
                            className="w-4 h-4 text-[#1DAA61] dark:text-[#25D366] shrink-0"
                          />
                        )}
                        {isArchived && !showArchived && (
                          <span className="text-[11px] font-medium text-[#1DAA61] shrink-0">
                            · Archived
                          </span>
                        )}
                        {isBlockedPeer && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-600 dark:text-rose-400 shrink-0">
                            Blocked
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isPinned && (
                          <Pin className="w-3.5 h-3.5 text-[#54656F] dark:text-[#8696A0] rotate-45" />
                        )}
                        {isMuted && (
                          <BellOff className="w-3.5 h-3.5 text-[#54656F] dark:text-[#8696A0]" />
                        )}
                        <span
                          className={`text-[12px] tabular-nums ${
                            unreadCount > 0
                              ? 'text-[#1DAA61] dark:text-[#25D366] font-bold'
                              : 'text-[#667781] dark:text-[#8696A0]'
                          }`}
                        >
                          {formatChatTime(previewTime)}
                        </span>
                      </div>
                    </div>

                    {matchedTeam && (
                      <p className="text-xs font-semibold text-[#008069] dark:text-[#25D366] truncate mt-0.5">
                        {matchedTeam.label} · {conv.participantIds.length} {conv.participantIds.length === 1 ? 'member' : 'members'}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      {(() => {
                        if (trimmedQuery && matchedMessage) {
                          const isMatchedOutgoing = matchedMessage.senderId === currentUid;
                          const isMatchedReviewed =
                            otherMembers.length > 0
                              ? readReceipts && latestPeerReadAt >= matchedMessage.createdAt
                              : readReceipts;
                          const prefix =
                            conv.type === 'group' && !isMatchedOutgoing
                              ? `${matchedMessage.senderName}: `
                              : '';
                          return (
                            <div className="flex items-center gap-1 min-w-0">
                              {isMatchedOutgoing && (
                                <CheckCheck
                                  aria-label={isMatchedReviewed ? 'Read' : 'Sent, not yet reviewed'}
                                  className={`w-4 h-4 shrink-0 ${
                                    isMatchedReviewed
                                      ? 'text-[#53BDEB]'
                                      : 'text-[#667781] dark:text-[#8696A0]'
                                  }`}
                                />
                              )}
                              <span className="text-[14px] text-[#667781] dark:text-[#8696A0] truncate">
                                {prefix}
                                <HighlightMatch
                                  text={matchedMessage.text || matchedMessage.senderName}
                                  query={trimmedQuery}
                                />
                              </span>
                            </div>
                          );
                        }

                        if (
                          trimmedQuery &&
                          matchedContactName &&
                          !conv.title.toLowerCase().includes(lowerQuery)
                        ) {
                          return (
                            <span className="text-[14px] text-[#667781] dark:text-[#8696A0] truncate">
                              Contact: <HighlightMatch text={matchedContactName} query={trimmedQuery} />
                            </span>
                          );
                        }

                        const activeTypers = typingUsersByConv?.[conv.id] || [];
                        if (activeTypers.length > 0) {
                          const typingText =
                            conv.type === 'group'
                              ? `${activeTypers[0].displayName} is typing...`
                              : 'typing...';
                          return (
                            <span className="text-[14px] font-medium text-[#1DAA61] truncate">
                              {typingText}
                            </span>
                          );
                        }

                        const draftPreview = (draftsByConv?.[conv.id] || '').trim();
                        if (draftPreview) {
                          return (
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-[14px] font-medium text-[#1DAA61] shrink-0">
                                Draft:
                              </span>
                              <span className="text-[14px] text-[#667781] dark:text-[#8696A0] truncate">
                                <HighlightMatch text={draftPreview} query={trimmedQuery} />
                              </span>
                            </div>
                          );
                        }

                        return (
                          <div className="flex items-center gap-1 min-w-0">
                            {isOutgoingLast && (
                              <span
                                title={isLastReviewed ? 'Read' : 'Sent · Not yet reviewed'}
                                className="inline-flex items-center shrink-0"
                              >
                                <CheckCheck
                                  aria-label={isLastReviewed ? 'Read' : 'Sent, not yet reviewed'}
                                  className={`w-4 h-4 ${
                                    isLastReviewed
                                      ? 'text-[#53BDEB]'
                                      : 'text-[#667781] dark:text-[#8696A0]'
                                  }`}
                                />
                              </span>
                            )}
                            <span
                              className={`text-[14px] truncate ${
                                unreadCount > 0
                                  ? 'text-[#111B21] dark:text-[#E9EDEF] font-bold'
                                  : 'text-[#667781] dark:text-[#8696A0]'
                              }`}
                            >
                              <HighlightMatch
                                text={conv.lastMessageText || 'Tap to message'}
                                query={trimmedQuery}
                              />
                            </span>
                          </div>
                        );
                      })()}

                      {unreadCount > 0 ? (
                        <span
                          aria-label={`${unreadCount} unread ${
                            unreadCount === 1 ? 'message' : 'messages'
                          }`}
                          title={`${unreadCount} unread ${
                            unreadCount === 1 ? 'message' : 'messages'
                          }`}
                          className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#1DAA61] dark:bg-[#25D366] text-white text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0"
                        >
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>

                {onMarkUnread && unreadCount === 0 && !showArchived && !trimmedQuery && (
                  <button
                    type="button"
                    onClick={() => onMarkUnread(conv.id)}
                    title="Mark as unread"
                    aria-label={`Mark ${conv.title} as unread`}
                    className="hidden lg:group-hover:flex mr-2 p-2 rounded-full text-[#667781] dark:text-[#8696A0] hover:text-[#1DAA61] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                  </button>
                )}

                {onToggleArchive && (showArchived || trimmedQuery) && (
                  <button
                    type="button"
                    onClick={() => onToggleArchive(conv.id)}
                    title={isArchived ? 'Unarchive chat' : 'Archive chat'}
                    aria-label={isArchived ? `Unarchive ${conv.title}` : `Archive ${conv.title}`}
                    className="mr-3 p-2 rounded-full text-[#667781] dark:text-[#8696A0] hover:text-[#1DAA61] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                  >
                    {isArchived ? (
                      <ArchiveRestore className="w-4 h-4" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>
                )}

                {selectedConvIds.size === 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRowMenuConvId((prev) => (prev === conv.id ? null : conv.id));
                    }}
                    aria-label={`Options for ${conv.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 mr-2 p-1.5 rounded-full text-[#667781] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer transition-opacity"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                )}

                {isRowMenuOpen && (
                  <div
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-3 top-12 z-40 w-48 py-1.5 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10"
                  >
                    {onTogglePin && (
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          onTogglePin(conv.id);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                      >
                        {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                        {isPinned ? 'Unpin chat' : 'Pin chat'}
                      </button>
                    )}
                    {onToggleMute && (
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          onToggleMute(conv.id);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                      >
                        {isMuted ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                        {isMuted ? 'Unmute notifications' : 'Mute notifications'}
                      </button>
                    )}
                    {onToggleArchive && (
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          onToggleArchive(conv.id);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                      >
                        {isArchived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                        {isArchived ? 'Unarchive chat' : 'Archive chat'}
                      </button>
                    )}
                    {onMarkUnread && unreadCount === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          onMarkUnread(conv.id);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Mail className="w-4 h-4" />
                        Mark as unread
                      </button>
                    )}
                    {conv.type === 'direct' && peerUid && onBlockUser && !isBlockedPeer && (
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          onBlockUser(peerUid, conv.title);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                        Block contact
                      </button>
                    )}
                    {onDeleteConversations && (
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          setDeleteConfirmIds([conv.id]);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete chat
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Delete Chat(s) Confirmation Modal */}
      {deleteConfirmIds && deleteConfirmIds.length > 0 && onDeleteConversations && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete chat confirmation"
          onClick={() => setDeleteConfirmIds(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  Delete {deleteConfirmIds.length}{' '}
                  {deleteConfirmIds.length === 1 ? 'chat' : 'chats'}?
                </h3>
                <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                  Messages in {deleteConfirmIds.length === 1 ? 'this chat' : 'these chats'} will be removed from your Mirex chat list.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmIds(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteConversations(deleteConfirmIds);
                  setDeleteConfirmIds(null);
                  setSelectedConvIds(new Set());
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Meta AI Circle + Green + Button Bottom-Right */}
      <div className="absolute bottom-4 right-4 z-10 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => onOpenMirexAI()}
          aria-label="Ask Meta AI"
          title="Ask Meta AI"
          className="w-11 h-11 rounded-2xl bg-white dark:bg-[#233138] border border-black/8 dark:border-white/10 shadow-md flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
        >
          <span className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#7C3AED] p-[2.5px] flex items-center justify-center">
            <span className="w-full h-full rounded-full bg-white dark:bg-[#233138]" />
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenNewChat}
          aria-label="New chat and contacts"
          className="w-14 h-14 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white shadow-lg shadow-[#25D366]/35 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
        >
          <Plus className="w-7 h-7 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
}
