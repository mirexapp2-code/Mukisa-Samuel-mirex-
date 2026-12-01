import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Heart,
  Image as ImageIcon,
  Lock,
  Megaphone,
  MessageSquare,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  compressImageFile,
  formatChatTime,
  formatRelativeStatusTime,
} from '../lib/mediaUtils';
import { useResolvedMediaUrl } from '../lib/videoMedia';
import {
  findTeamGroupByTitle,
  PINNED_OFFICIAL_TEAM_IDS,
  TEAM_CHAT_GROUPS,
} from '../data/footballData';
import type {
  Channel,
  ChannelPost,
  Contact,
  Conversation,
  DiscoverableGroup,
  Message,
  PhotoItem,
  StatusUpdate,
  UserPublic,
} from '../types/mirex';
import { Avatar } from './Avatar';
import { TeamLogoAvatar } from './TeamLogoAvatar';

function ResolvedInlineVideo({ rawSrc }: { rawSrc: string }) {
  const src = useResolvedMediaUrl(rawSrc);
  return (
    <video
      controls
      playsInline
      preload="auto"
      src={src || undefined}
      className="w-full max-h-56 bg-black"
    />
  );
}

interface StatusViewProps {
  statuses: StatusUpdate[];
  channels: Channel[];
  channelPostsById: Record<string, ChannelPost[]>;
  activeChannelId: string | null;
  onSelectChannel: (id: string | null) => void;
  currentUid: string;
  userPublic: UserPublic;
  contacts: Contact[];
  photos?: PhotoItem[];
  officialGroups?: DiscoverableGroup[];
  communityGroups?: DiscoverableGroup[];
  conversations?: Conversation[];
  messagesByConv?: Record<string, Message[]>;
  onJoinDiscoverableGroup?: (group: DiscoverableGroup) => Promise<void>;
  onCreateCommunityGroup?: (input: {
    title: string;
    description: string;
    photoUrl: string;
  }) => Promise<void>;
  onCreateStatus: (input: {
    type: 'image' | 'text';
    mediaUrl?: string;
    caption: string;
    bgColor?: string;
    privacyMode: 'contacts' | 'except' | 'only';
    excludedIds?: string[];
    includedIds?: string[];
  }) => Promise<void>;
  onDeleteStatus?: (statusId: string) => Promise<void>;
  onMarkViewed: (statusId: string) => Promise<void>;
  onCreateChannel: (input: {
    title: string;
    description: string;
    photoUrl?: string;
  }) => Promise<string>;
  onToggleFollowChannel: (channel: Channel) => Promise<void>;
  onPostToChannel: (channelId: string, text: string) => Promise<void>;
  onOpenProfile?: () => void;
  onReplyStatus?: (authorId: string, authorName: string, text: string) => Promise<void>;
  mirexTVOpen?: boolean;
  onOpenMirexTV?: (open: boolean) => void;
  mirexTVVideoCount?: number;
}

const TEXT_STATUS_COLORS = [
  '#075E54',
  '#1DAA61',
  '#1F2C34',
  '#4A3B7C',
  '#9C4146',
  '#275D8A',
];

export function StatusView({
  statuses,
  channels,
  channelPostsById,
  activeChannelId,
  onSelectChannel,
  currentUid,
  userPublic,
  contacts,
  photos = [],
  officialGroups = [],
  communityGroups = [],
  conversations = [],
  messagesByConv = {},
  onJoinDiscoverableGroup,
  onCreateCommunityGroup,
  onCreateStatus,
  onDeleteStatus,
  onMarkViewed,
  onCreateChannel,
  onToggleFollowChannel,
  onPostToChannel,
  onOpenProfile,
  onReplyStatus,
  mirexTVOpen = false,
  onOpenMirexTV,
  mirexTVVideoCount = 0,
}: StatusViewProps) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [replying, setReplying] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [composerMode, setComposerMode] = useState<'none' | 'text' | 'image'>('none');
  const [showGalleryPicker, setShowGalleryPicker] = useState(false);
  const [replaceStatusOnPost, setReplaceStatusOnPost] = useState(false);
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(TEXT_STATUS_COLORS[0]);
  const [pendingImage, setPendingImage] = useState('');
  const [statusPrivacyMode, setStatusPrivacyMode] = useState<'contacts' | 'except' | 'only'>('contacts');
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [showPrivacyConfigModal, setShowPrivacyConfigModal] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupLogo, setNewGroupLogo] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [joiningGroupId, setJoiningGroupId] = useState<string | null>(null);
  const [showMoreClubs, setShowMoreClubs] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showViewed, setShowViewed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chTitle, setChTitle] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [postText, setPostText] = useState('');
  const [storyProgress, setStoryProgress] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [viewerToast, setViewerToast] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const groupLogoInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const swipeTouchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const panTouchStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const lastTapRef = useRef(0);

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

  const lowerQ = searchQuery.trim().toLowerCase();

  const myStatuses = useMemo(
    () => statuses.filter((s) => s.authorId === currentUid),
    [currentUid, statuses]
  );

  const recentUpdates = useMemo(
    () =>
      statuses.filter(
        (s) =>
          s.authorId !== currentUid &&
          !s.viewerIds.includes(currentUid) &&
          (!lowerQ ||
            s.authorName.toLowerCase().includes(lowerQ) ||
            s.caption.toLowerCase().includes(lowerQ))
      ),
    [currentUid, lowerQ, statuses]
  );

  const viewedUpdates = useMemo(
    () =>
      statuses.filter(
        (s) =>
          s.authorId !== currentUid &&
          s.viewerIds.includes(currentUid) &&
          (!lowerQ ||
            s.authorName.toLowerCase().includes(lowerQ) ||
            s.caption.toLowerCase().includes(lowerQ))
      ),
    [currentUid, lowerQ, statuses]
  );

  const filteredChannels = useMemo(
    () =>
      channels.filter(
        (c) =>
          !lowerQ ||
          c.title.toLowerCase().includes(lowerQ) ||
          c.description.toLowerCase().includes(lowerQ)
      ),
    [channels, lowerQ]
  );

  const pinnedIdSet = useMemo(
    () => new Set<string>(PINNED_OFFICIAL_TEAM_IDS.map((tid) => `official_${tid}`)),
    []
  );

  const baseOfficialGroups = useMemo<DiscoverableGroup[]>(() => {
    if (officialGroups.length > 0) return officialGroups;
    return TEAM_CHAT_GROUPS.map((team) => ({
      id: `official_${team.id}`,
      conversationId: `official_${team.id}`,
      title: team.name,
      description: team.description,
      photoUrl: '',
      category: 'official',
      groupKind: team.kind === 'empire' ? 'empire' : 'football',
      teamId: team.id,
      creatorId: 'mirex_official',
      creatorName: 'Mirex Founder',
      memberIds: [],
      createdAt: 0,
      updatedAt: 0,
    }));
  }, [officialGroups]);

  const filteredOfficialGroups = useMemo(
    () =>
      baseOfficialGroups.filter(
        (g) =>
          !lowerQ ||
          g.title.toLowerCase().includes(lowerQ) ||
          g.description.toLowerCase().includes(lowerQ)
      ),
    [baseOfficialGroups, lowerQ]
  );

  const pinnedFootballGroups = useMemo(
    () =>
      filteredOfficialGroups.filter(
        (g) => pinnedIdSet.has(g.id) && g.groupKind !== 'empire'
      ),
    [filteredOfficialGroups, pinnedIdSet]
  );

  const pinnedEmpireGroups = useMemo(
    () =>
      filteredOfficialGroups.filter(
        (g) => pinnedIdSet.has(g.id) && g.groupKind === 'empire'
      ),
    [filteredOfficialGroups, pinnedIdSet]
  );

  const otherOfficialGroups = useMemo(
    () => filteredOfficialGroups.filter((g) => !pinnedIdSet.has(g.id)),
    [filteredOfficialGroups, pinnedIdSet]
  );

  const filteredCommunityGroups = useMemo(
    () =>
      communityGroups.filter(
        (g) =>
          !lowerQ ||
          g.title.toLowerCase().includes(lowerQ) ||
          g.description.toLowerCase().includes(lowerQ)
      ),
    [communityGroups, lowerQ]
  );

  const joinedConvIdSet = useMemo(
    () => new Set(conversations.filter((c) => c.type === 'group').map((c) => c.id)),
    [conversations]
  );

  const videoFeedEntries = useMemo(() => {
    const pinnedSeven = [...pinnedFootballGroups, ...pinnedEmpireGroups];
    const items: Array<{
      id: string;
      group: DiscoverableGroup;
      isPinnedOfficial: boolean;
      videoTitle: string;
      mediaUrl: string;
      senderName: string;
      createdAt: number;
    }> = [];

    pinnedSeven.forEach((grp) => {
      const msgs = messagesByConv[grp.conversationId] || [];
      const vids = msgs.filter(
        (m) =>
          !m.deletedForEveryone &&
          (m.text.startsWith('__VIDEO__:') ||
            (m.mediaUrl && m.mediaUrl.startsWith('data:video/')))
      );
      if (vids.length > 0) {
        vids
          .slice()
          .sort((a, b) => b.createdAt - a.createdAt)
          .forEach((m) => {
            const label = m.text.startsWith('__VIDEO__:')
              ? m.text.slice('__VIDEO__:'.length).split('|')[0]
              : 'Video clip';
            items.push({
              id: m.id,
              group: grp,
              isPinnedOfficial: true,
              videoTitle: label,
              mediaUrl: m.mediaUrl,
              senderName: m.senderName,
              createdAt: m.createdAt,
            });
          });
      }
    });

    const pinnedConvSet = new Set(pinnedSeven.map((g) => g.conversationId));
    conversations
      .filter((c) => c.type === 'group' && !pinnedConvSet.has(c.id))
      .forEach((c) => {
        const msgs = messagesByConv[c.id] || [];
        msgs
          .filter(
            (m) =>
              !m.deletedForEveryone &&
              (m.text.startsWith('__VIDEO__:') ||
                (m.mediaUrl && m.mediaUrl.startsWith('data:video/')))
          )
          .forEach((m) => {
            const label = m.text.startsWith('__VIDEO__:')
              ? m.text.slice('__VIDEO__:'.length).split('|')[0]
              : 'Video clip';
            items.push({
              id: m.id,
              group: {
                id: c.id,
                conversationId: c.id,
                title: c.title,
                description: c.description || '',
                photoUrl: c.photoUrl || '',
                category: 'community',
                groupKind: 'community',
                creatorId: c.creatorId,
                memberIds: c.participantIds,
                createdAt: c.createdAt,
                updatedAt: c.updatedAt,
              },
              isPinnedOfficial: false,
              videoTitle: label,
              mediaUrl: m.mediaUrl,
              senderName: m.senderName,
              createdAt: m.createdAt,
            });
          });
      });

    return items;
  }, [conversations, messagesByConv, pinnedEmpireGroups, pinnedFootballGroups]);

  const orderedForViewer = useMemo(
    () => [...myStatuses, ...recentUpdates, ...viewedUpdates],
    [myStatuses, recentUpdates, viewedUpdates]
  );

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || null,
    [activeChannelId, channels]
  );

  const openViewerFor = (statusId: string) => {
    const idx = orderedForViewer.findIndex((s) => s.id === statusId);
    if (idx >= 0) {
      setViewerIndex(idx);
      void onMarkViewed(statusId);
    }
  };

  const activeStory =
    viewerIndex !== null ? orderedForViewer[viewerIndex] : null;

  useEffect(() => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setStoryProgress(0);
    setReplying(false);
    setReplyText('');
  }, [viewerIndex]);

  useEffect(() => {
    if (viewerIndex === null || !activeStory || replying || zoomScale > 1.05) return;
    const durationMs = 5500;
    const tickMs = 50;
    const step = (tickMs / durationMs) * 100;
    const timer = window.setInterval(() => {
      setStoryProgress((prev) => {
        if (prev + step >= 100) {
          if (viewerIndex < orderedForViewer.length - 1) {
            const nextIdx = viewerIndex + 1;
            setViewerIndex(nextIdx);
            void onMarkViewed(orderedForViewer[nextIdx].id);
          } else {
            setViewerIndex(null);
          }
          return 0;
        }
        return prev + step;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [viewerIndex, activeStory, replying, zoomScale, orderedForViewer, onMarkViewed]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 1920, 335000);
    setShowGalleryPicker(false);
    setPendingImage(compressed);
    setComposerMode('image');
  };

  const handleSubmitStatus = async () => {
    if (composerMode === 'text' && !caption.trim()) return;
    if (composerMode === 'image' && !pendingImage) return;

    if (replaceStatusOnPost && onDeleteStatus && myStatuses.length > 0) {
      await Promise.all(myStatuses.map((s) => onDeleteStatus(s.id)));
    }

    await onCreateStatus({
      type: composerMode === 'image' ? 'image' : 'text',
      mediaUrl: composerMode === 'image' ? pendingImage : '',
      caption: caption.trim(),
      bgColor,
      privacyMode: statusPrivacyMode,
      excludedIds,
      includedIds,
    });

    setComposerMode('none');
    setReplaceStatusOnPost(false);
    setCaption('');
    setPendingImage('');
  };

  const handleCreateChannelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chTitle.trim()) return;
    await onCreateChannel({
      title: chTitle.trim(),
      description: chDesc.trim(),
    });
    setChTitle('');
    setChDesc('');
    setShowCreateChannel(false);
  };

  // Channel Feed View
  if (activeChannel) {
    const posts = channelPostsById[activeChannel.id] || [];
    const isCreator = activeChannel.creatorId === currentUid;
    const isFollowing = activeChannel.followerIds.includes(currentUid);

    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
        <div className="px-3 h-[56px] bg-white dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSelectChannel(null)}
              aria-label="Back to updates"
              className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Avatar name={activeChannel.title} photoUrl={activeChannel.photoUrl} size="sm" />
            <div className="min-w-0">
              <h3 className="font-semibold text-sm truncate">
                {activeChannel.title}
              </h3>
              <p className="text-xs text-[#667781] dark:text-[#8696A0] tabular-nums">
                {activeChannel.followerIds.length} follower
                {activeChannel.followerIds.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {!isCreator && (
            <button
              type="button"
              onClick={() => void onToggleFollowChannel(activeChannel)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                isFollowing
                  ? 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF]'
                  : 'bg-[#D8FDD2] text-[#053322]'
              }`}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto mirex-wallpaper p-4 space-y-3">
          <div className="bg-white/95 dark:bg-[#202C33]/95 rounded-xl p-3 text-center text-xs text-[#54656F] dark:text-[#8696A0] border border-black/5">
            {activeChannel.description || 'Public broadcast channel on Mirex'}
          </div>

          {posts.map((post) => (
            <div
              key={post.id}
              className="bg-white dark:bg-[#202C33] rounded-2xl p-3.5 shadow-xs space-y-2 max-w-md border border-black/5 dark:border-white/5"
            >
              {post.mediaUrl && (
                <img
                  src={post.mediaUrl}
                  alt={post.text}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-64 object-cover rounded-xl"
                />
              )}
              <p className="text-sm text-[#111B21] dark:text-[#E9EDEF] whitespace-pre-wrap">
                {post.text}
              </p>
              <p className="text-[11px] text-[#667781] dark:text-[#8696A0] text-right tabular-nums">
                {formatChatTime(post.createdAt)}
              </p>
            </div>
          ))}
        </div>

        {isCreator && (
          <div className="p-3 bg-[#F0F2F5] dark:bg-[#0B141A] border-t border-black/8 dark:border-white/10 flex items-center gap-2">
            <input
              type="text"
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && postText.trim()) {
                  void onPostToChannel(activeChannel.id, postText);
                  setPostText('');
                }
              }}
              placeholder="Broadcast an update to followers..."
              className="flex-1 h-10 px-4 rounded-full bg-white dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!postText.trim()) return;
                void onPostToChannel(activeChannel.id, postText);
                setPostText('');
              }}
              aria-label="Send channel post"
              className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center hover:brightness-95 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21] relative">
      {/* Device Photo Gallery Input */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleImagePick}
        className="hidden"
      />
      {/* Device Camera Input */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleImagePick}
        className="hidden"
      />

      {/* Top Bar: Updates + Search + 3-dots */}
      <header className="h-[56px] px-4 bg-white dark:bg-[#111B21] flex items-center justify-between gap-2 shrink-0">
        <h1 className="font-bold text-[22px] text-[#111B21] dark:text-[#E9EDEF]">
          Updates
        </h1>

        <div className="flex items-center gap-0.5 relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => {
              setShowSearch((v) => !v);
              setSearchQuery('');
            }}
            aria-label="Search updates"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <Search className="w-[22px] h-[22px]" />
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Updates menu"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <MoreVertical className="w-[22px] h-[22px]" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-12 z-40 w-48 py-1.5 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setShowPrivacyConfigModal(true);
                }}
                className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
              >
                <Lock className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                Status privacy
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setShowCreateChannel(true);
                }}
                className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
              >
                <Megaphone className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                Create channel
              </button>
              {onOpenProfile && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  Settings
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Segmented Tab Switcher: Updates | Videos · Mirex TV */}
      {onOpenMirexTV && (
        <div className="px-4 pb-2.5 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F0F2F5] dark:bg-[#202C33]">
            <button
              type="button"
              onClick={() => onOpenMirexTV(false)}
              className={`h-9 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                !mirexTVOpen
                  ? 'bg-white dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] shadow-xs'
                  : 'text-[#667781] dark:text-[#8696A0]'
              }`}
            >
              Updates
            </button>
            <button
              type="button"
              onClick={() => onOpenMirexTV(true)}
              className={`h-9 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mirexTVOpen
                  ? 'bg-[#090B0E] text-[#25D366] shadow-xs'
                  : 'text-[#111B21] dark:text-[#E9EDEF] hover:text-[#008069] dark:hover:text-[#25D366]'
              }`}
            >
              <Video className="w-3.5 h-3.5 text-[#25D366]" />
              <span>Mirex Vibes</span>
              {mirexTVVideoCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#25D366] text-[#052814] text-[10px] font-extrabold leading-none">
                  {mirexTVVideoCount}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {showSearch && (
        <div className="px-4 pb-2.5 shrink-0">
          <div className="flex items-center gap-2 px-3.5 h-10 rounded-full bg-[#F0F2F5] dark:bg-[#202C33]">
            <Search className="w-4 h-4 text-[#667781] shrink-0" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search status & channels..."
              className="flex-1 bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-[#667781] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto pb-28">
        {/* Section: Status + Lock icon on right */}
        <div className="px-4 pt-2 pb-1 flex items-center justify-between">
          <h2 className="font-bold text-[18px] text-[#111B21] dark:text-[#E9EDEF]">
            Status
          </h2>
          <button
            type="button"
            onClick={() => setShowPrivacyConfigModal(true)}
            aria-label="Status privacy settings"
            title="Status privacy"
            className="p-2 rounded-full text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
          </button>
        </div>

        {/* My Status Row */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (myStatuses.length > 0) {
                openViewerFor(myStatuses[0].id);
              } else {
                setReplaceStatusOnPost(false);
                setShowGalleryPicker(true);
              }
            }}
            className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
          >
            <div className="relative">
              <Avatar
                name={userPublic.displayName}
                photoUrl={userPublic.photoUrl}
                size="md"
                ring={myStatuses.length > 0 ? 'unseen' : 'none'}
              />
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  setReplaceStatusOnPost(false);
                  setShowGalleryPicker(true);
                }}
                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#25D366] text-white border-2 border-white dark:border-[#111B21] flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[16px] text-[#111B21] dark:text-[#E9EDEF]">
                My status
              </p>
              <p className="text-[13.5px] text-[#667781] dark:text-[#8696A0] truncate">
                {myStatuses.length > 0
                  ? `${myStatuses.length} update${myStatuses.length > 1 ? 's' : ''} · ${formatRelativeStatusTime(myStatuses[0].createdAt)}`
                  : 'Tap to pick from gallery · Disappears after 24h'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setReplaceStatusOnPost(myStatuses.length > 0);
              setShowGalleryPicker(true);
            }}
            aria-label="Open gallery to change status"
            title="Choose from gallery"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] shrink-0 cursor-pointer transition-colors"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#1DAA61]" />
            <span>{myStatuses.length > 0 ? 'Change' : 'Gallery'}</span>
          </button>
        </div>

        {/* Recent Updates */}
        {recentUpdates.length > 0 && (
          <div className="pt-2">
            <p className="px-4 py-1.5 text-[13px] font-semibold text-[#667781] dark:text-[#8696A0]">
              Recent updates
            </p>
            {recentUpdates.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => openViewerFor(st.id)}
                className="w-full flex items-center gap-3.5 px-4 py-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer transition-colors"
              >
                <Avatar
                  name={st.authorName}
                  photoUrl={st.authorPhotoUrl}
                  size="md"
                  ring="unseen"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[16px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {st.authorName}
                  </p>
                  <p className="text-[13.5px] text-[#667781] dark:text-[#8696A0] truncate">
                    {formatRelativeStatusTime(st.createdAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Collapsible Viewed Updates ("View X more") */}
        {viewedUpdates.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowViewed((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-[13px] font-semibold text-[#667781] dark:text-[#8696A0] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
            >
              <span>
                {showViewed
                  ? 'Viewed updates'
                  : `View ${viewedUpdates.length} more`}
              </span>
              {showViewed ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showViewed &&
              viewedUpdates.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => openViewerFor(st.id)}
                  className="w-full flex items-center gap-3.5 px-4 py-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer transition-colors"
                >
                  <Avatar
                    name={st.authorName}
                    photoUrl={st.authorPhotoUrl}
                    size="md"
                    ring="seen"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[16px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {st.authorName}
                    </p>
                    <p className="text-[13.5px] text-[#667781] dark:text-[#8696A0] truncate">
                      {formatRelativeStatusTime(st.createdAt)}
                    </p>
                  </div>
                </button>
              ))}
          </div>
        )}

        {/* Groups to Join — Directly Under Status */}
        <div className="mt-3 pt-3 border-t border-black/6 dark:border-white/8 space-y-4">
          <div className="px-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-[18px] text-[#111B21] dark:text-[#E9EDEF] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#00A884]" />
                <span>Official Groups</span>
              </h2>
              <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                Legalized by Founder — Pinned Official Football &amp; Empire Groups
              </p>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D8FDD2] dark:bg-[#0A332C] text-[#008069] dark:text-[#25D366] text-[10px] font-extrabold uppercase shrink-0">
              <ShieldCheck className="w-3 h-3" />
              Official
            </span>
          </div>

          {/* 1. FOOTBALL OFFICIAL GROUPS (Pinned at Top) */}
          <div className="space-y-1">
            <div className="px-4 py-1 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#008069] dark:text-[#25D366]">
              <span>⚽ Football Official Groups</span>
            </div>
            {pinnedFootballGroups.map((group) => {
              const matchedTeam =
                TEAM_CHAT_GROUPS.find((t) => t.id === group.teamId) ||
                findTeamGroupByTitle(group.title);
              const isJoined =
                group.memberIds.includes(currentUid) ||
                joinedConvIdSet.has(group.conversationId);
              const memberCount = group.memberIds.length;
              return (
                <div
                  key={group.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {matchedTeam ? (
                      <TeamLogoAvatar team={matchedTeam} size="md" />
                    ) : (
                      <Avatar name={group.title} photoUrl={group.photoUrl} isGroup size="md" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {group.title}
                      </p>
                      <p className="text-[12px] text-[#667781] dark:text-[#8696A0] truncate">
                        {group.description}
                      </p>
                      <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] tabular-nums">
                        {memberCount} {memberCount === 1 ? 'member' : 'members'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={joiningGroupId === group.id}
                    onClick={async () => {
                      if (!onJoinDiscoverableGroup) return;
                      setJoiningGroupId(group.id);
                      try {
                        await onJoinDiscoverableGroup(group);
                      } finally {
                        setJoiningGroupId(null);
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                      isJoined
                        ? 'bg-[#F0F2F5] dark:bg-[#2A3942] text-[#008069] dark:text-[#25D366]'
                        : 'bg-[#25D366] text-[#053322] hover:brightness-95'
                    }`}
                  >
                    {joiningGroupId === group.id
                      ? 'Opening...'
                      : isJoined
                        ? 'Joined - Open Chat'
                        : 'Join'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* 2. EMPIRE OFFICIAL GROUPS (Pinned at Top) */}
          <div className="space-y-1">
            <div className="px-4 py-1 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              <span>👑 Empire Official Groups</span>
            </div>
            {pinnedEmpireGroups.map((group) => {
              const matchedTeam =
                TEAM_CHAT_GROUPS.find((t) => t.id === group.teamId) ||
                findTeamGroupByTitle(group.title);
              const isJoined =
                group.memberIds.includes(currentUid) ||
                joinedConvIdSet.has(group.conversationId);
              const memberCount = group.memberIds.length;
              return (
                <div
                  key={group.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {matchedTeam ? (
                      <TeamLogoAvatar team={matchedTeam} size="md" />
                    ) : (
                      <Avatar name={group.title} photoUrl={group.photoUrl} isGroup size="md" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="font-bold text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {group.title}
                        </p>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold uppercase shrink-0">
                          Empire
                        </span>
                      </div>
                      <p className="text-[12px] text-[#667781] dark:text-[#8696A0] truncate">
                        {group.description}
                      </p>
                      <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] tabular-nums">
                        {memberCount} {memberCount === 1 ? 'member' : 'members'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={joiningGroupId === group.id}
                    onClick={async () => {
                      if (!onJoinDiscoverableGroup) return;
                      setJoiningGroupId(group.id);
                      try {
                        await onJoinDiscoverableGroup(group);
                      } finally {
                        setJoiningGroupId(null);
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                      isJoined
                        ? 'bg-[#F0F2F5] dark:bg-[#2A3942] text-[#008069] dark:text-[#25D366]'
                        : 'bg-[#25D366] text-[#053322] hover:brightness-95'
                    }`}
                  >
                    {joiningGroupId === group.id
                      ? 'Opening...'
                      : isJoined
                        ? 'Joined - Open Chat'
                        : 'Join'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Other Official Clubs (collapsible below the 7 pinned Official Groups) */}
          {otherOfficialGroups.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowMoreClubs((v) => !v)}
                className="w-full px-4 py-2 flex items-center justify-between text-xs font-bold text-[#54656F] dark:text-[#8696A0] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
              >
                <span>More Official Football Clubs ({otherOfficialGroups.length})</span>
                {showMoreClubs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showMoreClubs &&
                otherOfficialGroups.map((group) => {
                  const matchedTeam =
                    TEAM_CHAT_GROUPS.find((t) => t.id === group.teamId) ||
                    findTeamGroupByTitle(group.title);
                  const isJoined =
                    group.memberIds.includes(currentUid) ||
                    joinedConvIdSet.has(group.conversationId);
                  const memberCount = group.memberIds.length;
                  return (
                    <div
                      key={group.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {matchedTeam ? (
                          <TeamLogoAvatar team={matchedTeam} size="md" />
                        ) : (
                          <Avatar name={group.title} photoUrl={group.photoUrl} isGroup size="md" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {group.title}
                          </p>
                          <p className="text-[12px] text-[#667781] dark:text-[#8696A0] truncate">
                            {group.description}
                          </p>
                          <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] tabular-nums">
                            {memberCount} {memberCount === 1 ? 'member' : 'members'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={joiningGroupId === group.id}
                        onClick={async () => {
                          if (!onJoinDiscoverableGroup) return;
                          setJoiningGroupId(group.id);
                          try {
                            await onJoinDiscoverableGroup(group);
                          } finally {
                            setJoiningGroupId(null);
                          }
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                          isJoined
                            ? 'bg-[#F0F2F5] dark:bg-[#2A3942] text-[#008069] dark:text-[#25D366]'
                            : 'bg-[#25D366] text-[#053322] hover:brightness-95'
                        }`}
                      >
                        {joiningGroupId === group.id
                          ? 'Opening...'
                          : isJoined
                            ? 'Joined - Open Chat'
                            : 'Join'}
                      </button>
                    </div>
                  );
                })}
            </div>
          )}

          {/* SEPARATE SECTION BELOW OFFICIAL GROUPS: Community Groups */}
          <div className="pt-3 border-t border-black/6 dark:border-white/8 space-y-2">
            <div className="px-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-[18px] text-[#111B21] dark:text-[#E9EDEF]">
                  Community Groups
                </h2>
                <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                  Groups created by Mirex users ({filteredCommunityGroups.length})
                </p>
              </div>
              {onCreateCommunityGroup && (
                <button
                  type="button"
                  onClick={() => setShowCreateGroupModal(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#25D366] text-[#053322] text-xs font-bold hover:brightness-95 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Group
                </button>
              )}
            </div>

            {filteredCommunityGroups.length === 0 ? (
              <div className="mx-4 my-1 p-3.5 rounded-2xl bg-[#F6F8FA] dark:bg-[#1B272E] border border-black/6 dark:border-white/10 text-center space-y-2">
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                  No community groups yet. Create your own public group!
                </p>
              </div>
            ) : (
              filteredCommunityGroups.map((group) => {
                const isJoined =
                  group.memberIds.includes(currentUid) ||
                  joinedConvIdSet.has(group.conversationId);
                const memberCount = group.memberIds.length;
                return (
                  <div
                    key={group.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar name={group.title} photoUrl={group.photoUrl} isGroup size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {group.title}
                        </p>
                        <p className="text-[12px] text-[#667781] dark:text-[#8696A0] truncate">
                          {group.description || 'Community group'}
                        </p>
                        <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] tabular-nums">
                          {memberCount} {memberCount === 1 ? 'member' : 'members'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={joiningGroupId === group.id}
                      onClick={async () => {
                        if (!onJoinDiscoverableGroup) return;
                        setJoiningGroupId(group.id);
                        try {
                          await onJoinDiscoverableGroup(group);
                        } finally {
                          setJoiningGroupId(null);
                        }
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                        isJoined
                          ? 'bg-[#F0F2F5] dark:bg-[#2A3942] text-[#008069] dark:text-[#25D366]'
                          : 'bg-[#25D366] text-[#053322] hover:brightness-95'
                      }`}
                    >
                      {joiningGroupId === group.id
                        ? 'Opening...'
                        : isJoined
                          ? 'Joined - Open Chat'
                          : 'Join'}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Video Feed — Official 7 Groups FIRST */}
          <div className="pt-3 border-t border-black/6 dark:border-white/8 space-y-2.5">
            <div className="px-4 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-[18px] text-[#111B21] dark:text-[#E9EDEF] flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-[#00A884]" />
                  <span>Video Feed</span>
                </h2>
                <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                  Official 7 Groups prioritized first
                </p>
              </div>
              {onOpenMirexTV && (
                <button
                  type="button"
                  onClick={() => onOpenMirexTV(true)}
                  className="px-3.5 py-1.5 rounded-full bg-[#090B0E] text-[#25D366] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Open Mirex Vibes</span>
                </button>
              )}
            </div>

            <div className="px-4 flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {[...pinnedFootballGroups, ...pinnedEmpireGroups].map((grp) => {
                const matchedTeam =
                  TEAM_CHAT_GROUPS.find((t) => t.id === grp.teamId) ||
                  findTeamGroupByTitle(grp.title);
                const groupVideos = videoFeedEntries.filter(
                  (v) => v.group.conversationId === grp.conversationId
                );
                return (
                  <button
                    key={`vf_${grp.id}`}
                    type="button"
                    onClick={() => void onJoinDiscoverableGroup?.(grp)}
                    className="w-36 shrink-0 rounded-2xl p-2.5 bg-[#F6F8FA] dark:bg-[#1B272E] border border-black/8 dark:border-white/10 text-left hover:border-[#25D366]/60 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      {matchedTeam ? (
                        <TeamLogoAvatar team={matchedTeam} size="sm" />
                      ) : (
                        <Avatar name={grp.title} photoUrl={grp.photoUrl} isGroup size="sm" />
                      )}
                      <span className="w-6 h-6 rounded-full bg-[#25D366]/15 text-[#008069] dark:text-[#25D366] flex items-center justify-center shrink-0">
                        <Play className="w-3 h-3 fill-current" />
                      </span>
                    </div>
                    <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {grp.title}
                    </p>
                    <p className="text-[10.5px] text-[#667781] dark:text-[#8696A0] truncate">
                      {groupVideos.length > 0
                        ? `${groupVideos.length} video${groupVideos.length > 1 ? 's' : ''}`
                        : 'Tap to post/watch'}
                    </p>
                  </button>
                );
              })}
            </div>

            {videoFeedEntries.length > 0 && (
              <div className="px-4 space-y-2">
                {videoFeedEntries.slice(0, 6).map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl overflow-hidden bg-[#F6F8FA] dark:bg-[#1B272E] border border-black/8 dark:border-white/10"
                  >
                    {entry.mediaUrl ? (
                      <ResolvedInlineVideo rawSrc={entry.mediaUrl} />
                    ) : null}
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {entry.group.title} · {entry.videoTitle}
                        </p>
                        <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                          Posted by {entry.senderName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onJoinDiscoverableGroup?.(entry.group)}
                        className="px-2.5 py-1 rounded-full bg-[#25D366] text-[#053322] text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Channels Section */}
        <div className="mt-3 pt-3 border-t border-black/6 dark:border-white/8">
          <div className="px-4 pb-2 flex items-center justify-between">
            <h2 className="font-bold text-[18px] text-[#111B21] dark:text-[#E9EDEF]">
              Channels
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateChannel(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create
            </button>
          </div>

          <div>
            {filteredChannels.map((ch) => {
              const isFollowing = ch.followerIds.includes(currentUid);
              return (
                <div
                  key={ch.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectChannel(ch.id)}
                    className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar name={ch.title} photoUrl={ch.photoUrl} size="md" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[15.5px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {ch.title}
                      </p>
                      <p className="text-[13px] text-[#667781] dark:text-[#8696A0] truncate">
                        {ch.description}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void onToggleFollowChannel(ch)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                      isFollowing
                        ? 'bg-[#F0F2F5] dark:bg-[#2A3942] text-[#54656F] dark:text-[#E9EDEF]'
                        : 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#053322] dark:text-[#D9FDD3]'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Stacked Floating Buttons: Pencil above Green Camera */}
      <div className="absolute bottom-4 right-4 flex flex-col items-center gap-3 z-10">
        <button
          type="button"
          onClick={() => {
            setReplaceStatusOnPost(false);
            setComposerMode('text');
          }}
          aria-label="Write text status"
          className="w-11 h-11 rounded-2xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-md border border-black/5 dark:border-white/10 flex items-center justify-center hover:brightness-95 active:scale-95 transition-all cursor-pointer"
        >
          <Pencil className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setReplaceStatusOnPost(false);
            setShowGalleryPicker(true);
          }}
          aria-label="Open gallery or camera for status"
          className="w-14 h-14 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white shadow-lg shadow-[#25D366]/35 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
        >
          <Camera className="w-6 h-6" />
        </button>
      </div>

      {/* Gallery & Status Picker Modal */}
      {showGalleryPicker && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#111B21] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#182924] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-base">
                  {replaceStatusOnPost ? 'Change My Status' : 'Update Status from Gallery'}
                </h3>
                <p className="text-[11px] text-white/85">
                  Pick from your device gallery, camera, or Mirex photos
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGalleryPicker(false)}
                aria-label="Close gallery picker"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              {/* 3 Source Cards: Device Gallery, Camera, Text Status */}
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-2xl bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] hover:brightness-95 cursor-pointer"
                >
                  <ImageIcon className="w-5 h-5" />
                  <span className="text-xs font-bold">Phone Gallery</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-2xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#E4E8EB] cursor-pointer"
                >
                  <Camera className="w-5 h-5 text-[#1DAA61]" />
                  <span className="text-xs font-semibold">Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowGalleryPicker(false);
                    setComposerMode('text');
                  }}
                  className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-2xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#E4E8EB] cursor-pointer"
                >
                  <Pencil className="w-5 h-5 text-[#1DAA61]" />
                  <span className="text-xs font-semibold">Text Status</span>
                </button>
              </div>

              {/* Replace vs Add toggle when user already has status updates */}
              {myStatuses.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#F7F9F8] dark:bg-[#202C33] border border-black/5 dark:border-white/5 space-y-2.5">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                        Replace current status ({myStatuses.length})
                      </p>
                      <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                        Turn on to swap your existing status instead of adding another slide
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={replaceStatusOnPost}
                      onChange={(e) => setReplaceStatusOnPost(e.target.checked)}
                      className="w-4 h-4 accent-[#25D366] cursor-pointer"
                    />
                  </label>

                  {onDeleteStatus && (
                    <div className="flex items-center gap-2 overflow-x-auto pt-1">
                      {myStatuses.map((st) => (
                        <div
                          key={st.id}
                          className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-black/10"
                          style={{
                            backgroundColor: st.type === 'text' ? st.bgColor : '#111B21',
                          }}
                        >
                          {st.type === 'image' && st.mediaUrl ? (
                            <img
                              src={st.mediaUrl}
                              alt={st.caption || 'My status'}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="p-1 text-[9px] font-semibold text-white line-clamp-3 flex items-center justify-center h-full text-center">
                              {st.caption}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteStatus(st.id)}
                            aria-label="Delete this status"
                            className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* In-App Mirex Photo Gallery */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                    Mirex Photo Gallery ({photos.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="text-xs font-semibold text-[#1DAA61] hover:underline cursor-pointer"
                  >
                    Browse all files
                  </button>
                </div>

                {photos.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-8 rounded-2xl border-2 border-dashed border-black/10 dark:border-white/10 text-center space-y-1.5 hover:border-[#25D366] cursor-pointer"
                  >
                    <ImageIcon className="w-6 h-6 text-[#1DAA61] mx-auto" />
                    <p className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF]">
                      Tap to open your phone photo gallery
                    </p>
                  </button>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {photos.slice(0, 18).map((photo) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => {
                          setShowGalleryPicker(false);
                          setPendingImage(photo.mediaUrl);
                          setCaption(photo.caption || '');
                          setComposerMode('image');
                        }}
                        className="group relative aspect-square rounded-xl overflow-hidden bg-[#F0F2F5] dark:bg-[#202C33] cursor-pointer"
                      >
                        <img
                          src={photo.mediaUrl}
                          alt={photo.caption || photo.sourceTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/75 to-transparent text-white text-[10px] truncate text-left">
                          {photo.sourceTitle}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Channel Modal */}
      {showCreateChannel && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateChannelSubmit}
            className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden border border-black/10"
          >
            <div className="px-4 py-3 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <span className="font-bold text-base text-[#111B21] dark:text-[#E9EDEF]">
                New Channel
              </span>
              <button
                type="button"
                onClick={() => setShowCreateChannel(false)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                required
                value={chTitle}
                onChange={(e) => setChTitle(e.target.value)}
                placeholder="Channel name"
                maxLength={100}
                className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
              />
              <textarea
                value={chDesc}
                onChange={(e) => setChDesc(e.target.value)}
                placeholder="Describe what you'll broadcast..."
                rows={3}
                maxLength={300}
                className="w-full p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateChannel(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#25D366] text-[#053322] text-xs font-bold hover:brightness-95 cursor-pointer"
                >
                  Create Channel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Status Composer Modal */}
      {composerMode !== 'none' && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="max-w-md w-full rounded-2xl overflow-hidden shadow-2xl flex flex-col border border-white/15"
            style={{
              backgroundColor: composerMode === 'text' ? bgColor : '#111B21',
            }}
          >
            <div className="flex items-center justify-between px-4 py-3 text-white border-b border-white/10">
              <span className="font-semibold text-sm">
                {composerMode === 'text' ? 'New Text Status' : 'New Photo Status'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setComposerMode('none');
                  setPendingImage('');
                  setCaption('');
                }}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {composerMode === 'image' && pendingImage ? (
              <div className="max-h-[360px] bg-black flex items-center justify-center">
                <img
                  src={pendingImage}
                  alt="Status preview"
                  className="max-h-[360px] w-full object-contain"
                />
              </div>
            ) : (
              <div className="px-6 py-10 flex flex-col items-center justify-center min-h-[220px]">
                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Type a status..."
                  rows={3}
                  className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-xl font-semibold resize-none focus:outline-none"
                />
                <div className="flex items-center gap-2 mt-6">
                  {TEXT_STATUS_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBgColor(c)}
                      aria-label={`Select color ${c}`}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        bgColor === c ? 'border-white scale-110' : 'border-white/30'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="px-4 py-2.5 bg-black/50 border-t border-white/10 flex items-center justify-between text-white text-xs">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#25D366]" />
                <span className="text-white/80 font-medium">24h ·</span>
                <select
                  value={statusPrivacyMode}
                  onChange={(e) => {
                    const mode = e.target.value as 'contacts' | 'except' | 'only';
                    setStatusPrivacyMode(mode);
                    if (mode !== 'contacts') {
                      setShowPrivacyConfigModal(true);
                    }
                  }}
                  className="bg-black/70 text-white px-2.5 py-1 rounded-lg border border-white/25 text-xs focus:outline-none cursor-pointer"
                >
                  <option value="contacts" className="bg-[#111B21] text-white">My contacts</option>
                  <option value="except" className="bg-[#111B21] text-white">My contacts except...</option>
                  <option value="only" className="bg-[#111B21] text-white">Only share with...</option>
                </select>
              </div>

              {statusPrivacyMode !== 'contacts' && (
                <button
                  type="button"
                  onClick={() => setShowPrivacyConfigModal(true)}
                  className="text-[#25D366] font-semibold hover:underline cursor-pointer"
                >
                  {statusPrivacyMode === 'except'
                    ? `${excludedIds.length} excluded`
                    : `${includedIds.length} selected`}
                </button>
              )}
            </div>

            <div className="p-3 bg-black/60 flex items-center gap-2">
              {composerMode === 'image' && (
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption..."
                  className="flex-1 h-10 px-4 rounded-full bg-white/15 text-white placeholder:text-white/60 text-sm focus:outline-none"
                />
              )}
              <button
                type="button"
                onClick={() => void handleSubmitStatus()}
                className="ml-auto inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[#25D366] text-[#053322] text-sm font-bold cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Share
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Privacy Modal */}
      {showPrivacyConfigModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#111B21] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh] border border-black/10">
            <div className="px-4 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  Status Privacy
                </h3>
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                  Updates automatically disappear after 24 hours
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyConfigModal(false)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-[#F0F2F5] dark:bg-[#202C33] flex items-center gap-1.5">
              {(['contacts', 'except', 'only'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setStatusPrivacyMode(m)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    statusPrivacyMode === m
                      ? 'bg-[#D8FDD2] text-[#053322]'
                      : 'text-[#54656F] dark:text-[#AEBAC1]'
                  }`}
                >
                  {m === 'contacts' ? 'All contacts' : m === 'except' ? 'Except...' : 'Only with...'}
                </button>
              ))}
            </div>

            {statusPrivacyMode !== 'contacts' && (
              <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
                {contacts.map((c) => {
                  const targetUid = c.linkedUid || `contact_${c.id}`;
                  const isSelected =
                    statusPrivacyMode === 'except'
                      ? excludedIds.includes(targetUid)
                      : includedIds.includes(targetUid);

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        if (statusPrivacyMode === 'except') {
                          setExcludedIds((prev) =>
                            prev.includes(targetUid)
                              ? prev.filter((id) => id !== targetUid)
                              : [...prev, targetUid]
                          );
                        } else {
                          setIncludedIds((prev) =>
                            prev.includes(targetUid)
                              ? prev.filter((id) => id !== targetUid)
                              : [...prev, targetUid]
                          );
                        }
                      }}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={c.name} photoUrl={c.photoUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                            {c.phone || c.email || 'Contact'}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                          isSelected
                            ? 'bg-[#25D366] border-[#25D366] text-white'
                            : 'border-[#8696A0]/40'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="p-3 border-t border-black/8 dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPrivacyConfigModal(false)}
                className="px-5 py-2 rounded-full bg-[#25D366] text-[#053322] text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* True Fullscreen Interactive Story Viewer */}
      {activeStory && viewerIndex !== null && (
        <div className="fixed inset-0 z-50 bg-black w-screen h-screen flex flex-col overflow-hidden select-none">
          {/* Top Progress + Header Overlay */}
          <div className="absolute top-0 inset-x-0 z-30 px-3 sm:px-5 pt-3 pb-6 bg-gradient-to-b from-black/80 via-black/45 to-transparent space-y-3">
            <div className="flex gap-1.5 w-full">
              {orderedForViewer.map((s, i) => (
                <div
                  key={s.id}
                  className="h-[3px] flex-1 rounded-full bg-white/38 overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-75 ease-linear"
                    style={{
                      width:
                        i < viewerIndex
                          ? '100%'
                          : i === viewerIndex
                            ? `${storyProgress}%`
                            : '0%',
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-white gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  name={activeStory.authorName}
                  photoUrl={activeStory.authorPhotoUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-[16px] font-bold text-white leading-tight truncate">
                    {activeStory.authorId === currentUid
                      ? 'My status'
                      : activeStory.authorName}
                  </p>
                  <p className="text-[12px] text-white/70 truncate">
                    {formatRelativeStatusTime(activeStory.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {activeStory.authorId === currentUid && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setViewerIndex(null);
                        setReplaceStatusOnPost(true);
                        setShowGalleryPicker(true);
                      }}
                      aria-label="Change status from gallery"
                      title="Change from gallery"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Change
                    </button>
                    {onDeleteStatus && (
                      <button
                        type="button"
                        onClick={async () => {
                          const targetId = activeStory.id;
                          setViewerIndex(null);
                          await onDeleteStatus(targetId);
                        }}
                        aria-label="Delete status"
                        title="Delete status"
                        className="p-2 rounded-full hover:bg-rose-500/40 text-white cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setViewerIndex(null)}
                  aria-label="Close status viewer"
                  className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>
          </div>

          {/* Center Interactive Stage (Swipe + Pinch-to-Zoom + Double-Tap Zoom + Edge Taps) */}
          <div
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchStartDistRef.current = Math.hypot(dx, dy);
                pinchStartScaleRef.current = zoomScale;
                swipeTouchStartRef.current = null;
              } else if (e.touches.length === 1) {
                if (zoomScale > 1.05) {
                  panTouchStartRef.current = {
                    x: e.touches[0].clientX,
                    y: e.touches[0].clientY,
                    origX: panOffset.x,
                    origY: panOffset.y,
                  };
                } else {
                  swipeTouchStartRef.current = {
                    x: e.touches[0].clientX,
                    y: e.touches[0].clientY,
                    time: Date.now(),
                  };
                }
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchStartDistRef.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                const nextScale = Math.max(
                  1,
                  Math.min(3.5, pinchStartScaleRef.current * (dist / pinchStartDistRef.current))
                );
                setZoomScale(nextScale);
                if (nextScale <= 1.02) {
                  setPanOffset({ x: 0, y: 0 });
                }
              } else if (e.touches.length === 1 && panTouchStartRef.current && zoomScale > 1.05) {
                const dx = e.touches[0].clientX - panTouchStartRef.current.x;
                const dy = e.touches[0].clientY - panTouchStartRef.current.y;
                setPanOffset({
                  x: Math.max(-240, Math.min(240, panTouchStartRef.current.origX + dx)),
                  y: Math.max(-240, Math.min(240, panTouchStartRef.current.origY + dy)),
                });
              }
            }}
            onTouchEnd={(e) => {
              pinchStartDistRef.current = null;
              panTouchStartRef.current = null;
              if (zoomScale > 1.05) return;
              const start = swipeTouchStartRef.current;
              swipeTouchStartRef.current = null;
              if (!start || e.changedTouches.length === 0) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = e.changedTouches[0].clientY - start.y;
              if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                if (dx < 0 && viewerIndex < orderedForViewer.length - 1) {
                  const next = viewerIndex + 1;
                  setViewerIndex(next);
                  void onMarkViewed(orderedForViewer[next].id);
                } else if (dx > 0 && viewerIndex > 0) {
                  const prev = viewerIndex - 1;
                  setViewerIndex(prev);
                  void onMarkViewed(orderedForViewer[prev].id);
                }
              } else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) {
                setViewerIndex(null);
              }
            }}
            onClick={(e) => {
              const now = Date.now();
              if (now - lastTapRef.current < 280) {
                lastTapRef.current = 0;
                if (zoomScale > 1.05) {
                  setZoomScale(1);
                  setPanOffset({ x: 0, y: 0 });
                } else {
                  setZoomScale(2.2);
                }
                return;
              }
              lastTapRef.current = now;
              if (zoomScale > 1.05) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = (e.clientX - rect.left) / rect.width;
              if (relX < 0.25 && viewerIndex > 0) {
                const prev = viewerIndex - 1;
                setViewerIndex(prev);
                void onMarkViewed(orderedForViewer[prev].id);
              } else if (relX > 0.75 && viewerIndex < orderedForViewer.length - 1) {
                const next = viewerIndex + 1;
                setViewerIndex(next);
                void onMarkViewed(orderedForViewer[next].id);
              }
            }}
            className="flex-1 w-full h-full flex items-center justify-center relative overflow-hidden"
            style={{
              backgroundColor:
                activeStory.type === 'text' ? activeStory.bgColor : '#000000',
              touchAction: zoomScale > 1.05 ? 'none' : 'pan-y',
            }}
          >
            {activeStory.type === 'image' && activeStory.mediaUrl ? (
              <img
                src={activeStory.mediaUrl}
                alt={activeStory.caption || activeStory.authorName}
                draggable={false}
                style={{
                  transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomScale})`,
                  transition: pinchStartDistRef.current ? 'none' : 'transform 160ms ease-out',
                }}
                className="w-full h-full object-contain"
              />
            ) : (
              <p className="text-2xl sm:text-3xl font-bold text-white text-center px-8 leading-relaxed max-w-2xl">
                {activeStory.caption}
              </p>
            )}

            {viewerIndex > 0 && zoomScale <= 1.05 && (
              <button
                type="button"
                aria-label="Previous status"
                onClick={(e) => {
                  e.stopPropagation();
                  const prev = viewerIndex - 1;
                  setViewerIndex(prev);
                  void onMarkViewed(orderedForViewer[prev].id);
                }}
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/45 text-white items-center justify-center hover:bg-black/70 cursor-pointer z-20"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            {viewerIndex < orderedForViewer.length - 1 && zoomScale <= 1.05 && (
              <button
                type="button"
                aria-label="Next status"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = viewerIndex + 1;
                  setViewerIndex(next);
                  void onMarkViewed(orderedForViewer[next].id);
                }}
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/45 text-white items-center justify-center hover:bg-black/70 cursor-pointer z-20"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}

            {zoomScale > 1.05 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomScale(1);
                  setPanOffset({ x: 0, y: 0 });
                }}
                className="absolute top-24 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-black/70 text-white text-xs font-semibold border border-white/20 cursor-pointer"
              >
                {zoomScale.toFixed(1)}x · Tap to reset
              </button>
            )}
          </div>

          {/* Bottom Reply Pill + Heart Button Overlay */}
          <div className="absolute bottom-0 inset-x-0 z-30 px-4 pb-6 pt-8 text-white space-y-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent">
            {viewerToast && (
              <div className="mx-auto w-fit px-3.5 py-1.5 rounded-full bg-[#00A884] text-white text-xs font-bold shadow-lg">
                {viewerToast}
              </div>
            )}
            {activeStory.type === 'image' && activeStory.caption && (
              <p className="text-sm font-medium text-white text-center drop-shadow-sm px-2">
                {activeStory.caption}
              </p>
            )}
            {activeStory.authorId === currentUid ? (
              <div className="flex justify-center">
                <span className="text-xs text-white/80 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-sm">
                  <Eye className="w-3.5 h-3.5" />
                  {activeStory.viewerIds.length} view
                  {activeStory.viewerIds.length === 1 ? '' : 's'}
                </span>
              </div>
            ) : (
              <div className="max-w-xl mx-auto w-full flex items-center gap-2.5">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const txt = replyText.trim();
                    if (!txt || !onReplyStatus) return;
                    await onReplyStatus(activeStory.authorId, activeStory.authorName, txt);
                    setReplyText('');
                    setReplying(false);
                    setViewerToast('Reply sent');
                    window.setTimeout(() => setViewerToast(null), 1500);
                  }}
                  className="flex-1 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onFocus={() => setReplying(true)}
                    onBlur={() => setReplying(false)}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Reply..."
                    className="w-full h-11 px-5 rounded-[30px] bg-white/18 text-white placeholder:text-white/70 text-sm backdrop-blur-md border border-white/20 focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                  />
                  {replyText.trim() && (
                    <button
                      type="submit"
                      aria-label="Send reply"
                      className="w-11 h-11 rounded-full bg-[#00A884] text-white flex items-center justify-center shadow-lg hover:brightness-105 cursor-pointer shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
                </form>

                {!replyText.trim() && (
                  <button
                    type="button"
                    aria-label="Send heart reaction"
                    onClick={async () => {
                      if (!onReplyStatus) return;
                      await onReplyStatus(
                        activeStory.authorId,
                        activeStory.authorName,
                        '❤️'
                      );
                      setViewerToast('Sent ❤️');
                      window.setTimeout(() => setViewerToast(null), 1500);
                    }}
                    className="w-11 h-11 rounded-full bg-[#00A884] text-white flex items-center justify-center shadow-lg hover:brightness-110 active:scale-95 transition-transform cursor-pointer shrink-0"
                  >
                    <Heart className="w-5 h-5 fill-white" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Community Group Modal */}
      {showCreateGroupModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCreateGroupModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Create Community Group</h3>
              <button
                type="button"
                onClick={() => setShowCreateGroupModal(false)}
                aria-label="Close create group modal"
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!onCreateCommunityGroup || !newGroupName.trim() || creatingGroup) return;
                setCreatingGroup(true);
                try {
                  await onCreateCommunityGroup({
                    title: newGroupName.trim(),
                    description: newGroupDesc.trim(),
                    photoUrl: newGroupLogo,
                  });
                  setNewGroupName('');
                  setNewGroupDesc('');
                  setNewGroupLogo('');
                  setShowCreateGroupModal(false);
                } finally {
                  setCreatingGroup(false);
                }
              }}
              className="p-4 space-y-3.5"
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => groupLogoInputRef.current?.click()}
                  className="w-16 h-16 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] border border-dashed border-[#00A884] flex items-center justify-center overflow-hidden cursor-pointer shrink-0"
                >
                  {newGroupLogo ? (
                    <img
                      src={newGroupLogo}
                      alt="Group logo"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Camera className="w-6 h-6 text-[#00A884]" />
                  )}
                </button>
                <input
                  ref={groupLogoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const compressed = await compressImageFile(file, 512, 160000);
                    setNewGroupLogo(compressed);
                  }}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                    Group Logo
                  </p>
                  <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                    Tap icon to pick a logo image from your phone
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1]">
                  Group Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. Kampala Music Lovers"
                  className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1]">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={250}
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="What is this group about?"
                  className="w-full p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                />
              </div>

              <button
                type="submit"
                disabled={!newGroupName.trim() || creatingGroup}
                className="w-full py-2.5 rounded-xl bg-[#25D366] hover:brightness-95 text-[#053322] font-bold text-sm disabled:opacity-50 cursor-pointer"
              >
                {creatingGroup ? 'Creating Group...' : 'Create & Open Group Chat'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
