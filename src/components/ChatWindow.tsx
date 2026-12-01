import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BadgeCheck,
  Ban,
  BarChart2,
  Bell,
  BellOff,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Contact as ContactIcon,
  Copy,
  Crown,
  Download,
  Edit2,
  FileText,
  Film,
  Forward,
  Image as ImageIcon,
  Info,
  Link2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Mic,
  MoreVertical,
  Music,
  Palette,
  Paperclip,
  Pause,
  Phone,
  Pin,
  PinOff,
  Play,
  QrCode,
  Reply,
  Search,
  Send,
  Share2,
  Shield,
  Smartphone,
  Smile,
  SmilePlus,
  Sparkles,
  Square,
  Star,
  Sticker as StickerIcon,
  Trash2,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  canViewByPrivacy,
  compressImageFile,
  dispatchVoiceAudioState,
  formatCallDuration,
  formatLastSeen,
  formatMessageTime,
  isProfileOnline,
  playSoftTone,
  resolveVisiblePhoto,
} from '../lib/mediaUtils';
import { useMusic } from '../contexts/MusicContext';
import type {
  ChatWallpaperTheme,
  Contact,
  Conversation,
  ConversationMember,
  GroupFanAward,
  LiveMatchItem,
  Message,
  PromCrown,
  UserPublic,
  WeeklyFanRank,
} from '../types/mirex';
import { findTeamGroupByTitle } from '../data/footballData';
import { computeGroupWeeklyStats } from '../hooks/useRewardsAndWorld';
import { decodeStickerToken, encodeStickerToken } from '../lib/stickerCatalog';
import { Avatar } from './Avatar';
import { PromPaymentModal } from './PromPaymentModal';
import type { PaymentGatewayId } from '../lib/paymentApi';
import { StickerPickerOverlay } from './StickerTrayAndStore';

interface ChatWindowProps {
  conversation: Conversation;
  conversations?: Conversation[];
  messages: Message[];
  members: ConversationMember[];
  currentUid: string;
  contacts: Contact[];
  peerProfiles: Record<string, UserPublic>;
  readReceipts: boolean;
  starredIdSet: Set<string>;
  typingUsers: Array<{ uid: string; displayName: string; updatedAt: number }>;
  draftText: string;
  isArchived?: boolean;
  isPinned?: boolean;
  isMuted?: boolean;
  isBlocked?: boolean;
  isGuest?: boolean;
  isCloudMode?: boolean;
  userDisplayName?: string;
  wallpaper?: ChatWallpaperTheme;
  unreadBanner?: { firstUnreadMsgId: string; count: number } | null;
  onSignIn?: () => void;
  onChangeWallpaper?: (theme: ChatWallpaperTheme) => void;
  onDraftChange: (convId: string, text: string) => void;
  onOpenMusic?: () => void;
  onToggleArchive?: (convId: string) => void;
  onTogglePin?: (convId: string) => void;
  onToggleMute?: (convId: string) => void;
  onClearChat?: (convId: string) => void;
  onBlockUser?: (uid: string, name?: string) => void;
  onUnblockUser?: (uid: string, name?: string) => void;
  onReportSpam?: (uid: string, convId: string, name?: string) => void;
  onQuickAddContact?: (input: {
    name: string;
    linkedUid?: string;
    photoUrl?: string;
  }) => Promise<Contact>;
  onDeleteMultipleMessages?: (
    convId: string,
    messageIds: string[],
    mode: 'me' | 'everyone'
  ) => Promise<void>;
  onMarkUnread?: (convId: string) => void;
  onBack: () => void;
  onSendMessage: (
    convId: string,
    payload: {
      type: 'text' | 'image' | 'audio';
      text?: string;
      mediaUrl?: string;
      replyToId?: string;
      replyToSender?: string;
      replyToText?: string;
    }
  ) => Promise<void>;
  onForwardMessage?: (msg: Message, targetConvIds: string[]) => Promise<void>;
  onSetTyping: (convId: string, isTyping: boolean) => void;
  onDeleteForMe: (convId: string, messageId: string) => Promise<void>;
  onDeleteForEveryone: (convId: string, messageId: string) => Promise<void>;
  onToggleStar: (msg: Message, conversationTitle: string) => void;
  onToggleReaction: (convId: string, messageId: string, emoji: string) => Promise<void>;
  onStartCall: (type: 'audio' | 'video') => void;
  onAddGroupMember: (convId: string, contact: Contact) => Promise<void>;
  onRemoveGroupMember: (convId: string, memberUid: string) => Promise<void>;
  onSyncPhoneContacts?: () => Promise<{
    supported: boolean;
    blockedByFrame?: boolean;
    importedCount: number;
    onlineMatchedCount?: number;
  }>;
  onOpenPhoto: (url: string, caption: string) => void;
  onOpenMirexAI?: (initialPrompt?: string) => void;
  onStartPrivateChat?: (person: {
    uid: string;
    displayName: string;
    photoUrl?: string;
  }) => Promise<void>;
  onUpdateGroupInfo?: (
    convId: string,
    patch: { title?: string; description?: string; photoUrl?: string }
  ) => Promise<void>;
  onOpenFootballLive?: () => void;
  goldMapByUid?: Record<string, boolean>;
  isGoldActive?: boolean;
  groupFanAwards?: GroupFanAward[];
  onClaimFanAward?: (params: {
    conversationId: string;
    prevWeekKey: string;
    winner: WeeklyFanRank;
  }) => Promise<void>;
  onOpenGoldModal?: () => void;
  activePromCrowns?: PromCrown[];
  onClaimPromCrownAfterPayment?: (params: {
    conversationId: string;
    conversationTitle: string;
    chatType: 'direct' | 'group';
    gender: 'male' | 'female';
    provider: 'mtn' | 'airtel';
    paymentRef: string;
    transactionId?: string;
    gateway?: PaymentGatewayId;
  }) => Promise<PromCrown>;
  onNotify?: (msg: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🙌', '🔥', '🎉', '👏', '✨', '☕', '🚀'];
const REACTION_EMOJIS = ['❤️', '🔥', '😂', '👍', '😮', '🙏'];
const GROUP_SENDER_COLORS = [
  {
    textClass: 'text-[#DC2626] dark:text-[#F87171]',
    tintClass: 'bg-[#DC2626]/10',
    accentHex: '#DC2626',
  }, // Red
  {
    textClass: 'text-[#2563EB] dark:text-[#60A5FA]',
    tintClass: 'bg-[#2563EB]/10',
    accentHex: '#2563EB',
  }, // Blue
  {
    textClass: 'text-[#16A34A] dark:text-[#4ADE80]',
    tintClass: 'bg-[#16A34A]/10',
    accentHex: '#16A34A',
  }, // Green
  {
    textClass: 'text-[#7C3AED] dark:text-[#C084FC]',
    tintClass: 'bg-[#7C3AED]/10',
    accentHex: '#7C3AED',
  }, // Purple
  {
    textClass: 'text-[#D97706] dark:text-[#FBBF24]',
    tintClass: 'bg-[#D97706]/10',
    accentHex: '#D97706',
  }, // Amber
  {
    textClass: 'text-[#DB2777] dark:text-[#F472B6]',
    tintClass: 'bg-[#DB2777]/10',
    accentHex: '#DB2777',
  }, // Pink
];
const WALLPAPER_OPTIONS: Array<{ id: ChatWallpaperTheme; label: string; swatch: string }> = [
  { id: 'doodle', label: 'Classic Doodle', swatch: '#EFEAE2' },
  { id: 'solid_sage', label: 'Soft Sage', swatch: '#E2ECE5' },
  { id: 'solid_emerald', label: 'Deep Emerald', swatch: '#008069' },
  { id: 'solid_dark', label: 'Midnight', swatch: '#0B141A' },
  { id: 'pattern_dots', label: 'Polka Dots', swatch: '#F0F4F1' },
  { id: 'pattern_geometry', label: 'Geometric', swatch: '#E9F0EC' },
  { id: 'gold_premium', label: 'Mirex Gold 👑', swatch: '#D4AF37' },
];

const STICKER_TAG = '__MIREX_STICKER__|';
const GIF_TAG = '__MIREX_GIF__|';
const DOC_TAG = '__MIREX_DOC__|';
const VIDEO_TAG = '__MIREX_VIDEO__|';
const MY_STICKERS_KEY = 'mirex_my_stickers_v1';
const videoPreviewCache = new Map<string, string>();

interface AnimatedStickerItem {
  id: string;
  label: string;
  emoji: string;
  code?: string;
  motion: string;
  packId: string;
  packName: string;
  url: string;
}

interface StickerPackItem {
  id: string;
  name: string;
  badge: string;
  stickers: AnimatedStickerItem[];
}

const notoAnim = (code: string) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp`;

const FALLBACK_STICKER_PACKS: StickerPackItem[] = [
  {
    id: 'uganda_funny',
    name: 'Uganda Funny',
    badge: '🇺🇬',
    stickers: [
      { id: 'uf_1', label: 'Eeeh!', emoji: '😂', code: '1f602', motion: 'bounce' },
      { id: 'uf_2', label: 'ROFL', emoji: '🤣', code: '1f923', motion: 'wiggle' },
      { id: 'uf_3', label: 'Boda Speed', emoji: '🛵', code: '1f6f5', motion: 'float' },
      { id: 'uf_4', label: 'Rolex Time', emoji: '🌯', code: '1f32f', motion: 'bounce' },
      { id: 'uf_5', label: 'Gwe Boss!', emoji: '😎', code: '1f60e', motion: 'pulse' },
      { id: 'uf_6', label: 'Kikankane!', emoji: '🤯', code: '1f92f', motion: 'wiggle' },
      { id: 'uf_7', label: 'Banange!', emoji: '😱', code: '1f631', motion: 'bounce' },
      { id: 'uf_8', label: 'Webale Nyo', emoji: '🙏', code: '1f64f', motion: 'float' },
      { id: 'uf_9', label: 'Sente!', emoji: '💸', code: '1f4b8', motion: 'float' },
      { id: 'uf_10', label: 'Mpola Mpola', emoji: '🕺', code: '1f57a', motion: 'dance' },
    ],
  },
  {
    id: 'love',
    name: 'Love',
    badge: '❤️',
    stickers: [
      { id: 'lv_1', label: 'Big Heart', emoji: '❤️', code: '2764_fe0f', motion: 'pulse' },
      { id: 'lv_2', label: 'In Love', emoji: '😍', code: '1f60d', motion: 'bounce' },
      { id: 'lv_3', label: 'Kiss You', emoji: '😘', code: '1f618', motion: 'float' },
      { id: 'lv_4', label: 'Sweet Hug', emoji: '🤗', code: '1f917', motion: 'wiggle' },
      { id: 'lv_5', label: 'Hearts', emoji: '🥰', code: '1f970', motion: 'float' },
      { id: 'lv_6', label: 'Sparkle Heart', emoji: '💖', code: '1f496', motion: 'pulse' },
      { id: 'lv_7', label: 'Red Rose', emoji: '🌹', code: '1f339', motion: 'float' },
      { id: 'lv_8', label: 'Fire Love', emoji: '❤️‍🔥', code: '2764_fe0f_200d_1f525', motion: 'pulse' },
      { id: 'lv_9', label: 'Couple', emoji: '💑', code: '1f491', motion: 'bounce' },
      { id: 'lv_10', label: 'Ring', emoji: '💍', code: '1f48d', motion: 'wiggle' },
    ],
  },
  {
    id: 'dance',
    name: 'Dance',
    badge: '💃',
    stickers: [
      { id: 'dn_1', label: 'Salsa', emoji: '💃', code: '1f483', motion: 'dance' },
      { id: 'dn_2', label: 'Disco King', emoji: '🕺', code: '1f57a', motion: 'dance' },
      { id: 'dn_3', label: 'Party Vibe', emoji: '🥳', code: '1f973', motion: 'bounce' },
      { id: 'dn_4', label: 'Music Flow', emoji: '🎶', code: '1f3b6', motion: 'float' },
      { id: 'dn_5', label: 'Drum Beat', emoji: '🥁', code: '1f941', motion: 'wiggle' },
      { id: 'dn_6', label: 'DJ Drop', emoji: '🎧', code: '1f3a7', motion: 'pulse' },
      { id: 'dn_7', label: 'Mic On', emoji: '🎤', code: '1f3a4', motion: 'bounce' },
      { id: 'dn_8', label: 'Boom!', emoji: '💥', code: '1f4a5', motion: 'pulse' },
      { id: 'dn_9', label: 'Vibe Check', emoji: '🔥', code: '1f525', motion: 'dance' },
      { id: 'dn_10', label: 'Clap Clap', emoji: '👏', code: '1f44f', motion: 'wiggle' },
    ],
  },
  {
    id: 'football',
    name: 'Football',
    badge: '⚽',
    stickers: [
      { id: 'fb_1', label: 'GOOOAL!', emoji: '⚽', code: '26bd', motion: 'bounce' },
      { id: 'fb_2', label: 'Champion!', emoji: '🏆', code: '1f3c6', motion: 'float' },
      { id: 'fb_3', label: 'Net Rip!', emoji: '🥅', code: '1f945', motion: 'wiggle' },
      { id: 'fb_4', label: 'Gold Medal', emoji: '🥇', code: '1f947', motion: 'pulse' },
      { id: 'fb_5', label: 'Top Form!', emoji: '🔥', code: '1f525', motion: 'dance' },
      { id: 'fb_6', label: 'Superstar', emoji: '⭐', code: '2b50', motion: 'pulse' },
      { id: 'fb_7', label: 'Flex!', emoji: '💪', code: '1f4aa', motion: 'bounce' },
      { id: 'fb_8', label: 'Cheers!', emoji: '🙌', code: '1f64c', motion: 'bounce' },
      { id: 'fb_9', label: 'Rocket Shot', emoji: '🚀', code: '1f680', motion: 'float' },
      { id: 'fb_10', label: 'Salute!', emoji: '🫡', code: '1fae1', motion: 'wiggle' },
    ],
  },
  {
    id: 'gospel',
    name: 'Gospel',
    badge: '🙏',
    stickers: [
      { id: 'gp_1', label: 'Amen!', emoji: '🙏', code: '1f64f', motion: 'float' },
      { id: 'gp_2', label: 'Praise God', emoji: '🙌', code: '1f64c', motion: 'bounce' },
      { id: 'gp_3', label: 'Blessings', emoji: '✨', code: '2728', motion: 'pulse' },
      { id: 'gp_4', label: 'Peace Dove', emoji: '🕊️', code: '1f54a_fe0f', motion: 'float' },
      { id: 'gp_5', label: 'Choir Joy', emoji: '🎵', code: '1f3b5', motion: 'dance' },
      { id: 'gp_6', label: 'Sun Shine', emoji: '☀️', code: '2600_fe0f', motion: 'pulse' },
      { id: 'gp_7', label: 'Crown Life', emoji: '👑', code: '1f451', motion: 'float' },
      { id: 'gp_8', label: 'Rainbow', emoji: '🌈', code: '1f308', motion: 'float' },
      { id: 'gp_9', label: 'Pure Heart', emoji: '🤍', code: '1f90d', motion: 'pulse' },
      { id: 'gp_10', label: 'Hallelujah', emoji: '🌟', code: '1f31f', motion: 'bounce' },
    ],
  },
  {
    id: 'birthday',
    name: 'Birthday',
    badge: '🎂',
    stickers: [
      { id: 'bd_1', label: 'Happy Bday!', emoji: '🎂', code: '1f382', motion: 'bounce' },
      { id: 'bd_2', label: 'Celebrate!', emoji: '🎉', code: '1f389', motion: 'wiggle' },
      { id: 'bd_3', label: 'Balloons', emoji: '🎈', code: '1f388', motion: 'float' },
      { id: 'bd_4', label: 'Gift For U', emoji: '🎁', code: '1f381', motion: 'bounce' },
      { id: 'bd_5', label: 'Confetti', emoji: '🎊', code: '1f38a', motion: 'dance' },
      { id: 'bd_6', label: 'Cake Slice', emoji: '🍰', code: '1f370', motion: 'wiggle' },
      { id: 'bd_7', label: 'Cheers!', emoji: '🥂', code: '1f942', motion: 'wiggle' },
      { id: 'bd_8', label: 'Fireworks', emoji: '🎆', code: '1f386', motion: 'pulse' },
      { id: 'bd_9', label: 'Birthday Vibe', emoji: '🥳', code: '1f973', motion: 'bounce' },
      { id: 'bd_10', label: 'Crown Day', emoji: '👑', code: '1f451', motion: 'float' },
    ],
  },
  {
    id: 'good_morning',
    name: 'Good Morning',
    badge: '☀️',
    stickers: [
      { id: 'gm_1', label: 'Morning!', emoji: '☀️', code: '2600_fe0f', motion: 'pulse' },
      { id: 'gm_2', label: 'Rise & Shine', emoji: '🌅', code: '1f305', motion: 'float' },
      { id: 'gm_3', label: 'Coffee Time', emoji: '☕', code: '2615', motion: 'wiggle' },
      { id: 'gm_4', label: 'Fresh Bloom', emoji: '🌻', code: '1f33b', motion: 'dance' },
      { id: 'gm_5', label: 'Big Smile', emoji: '😊', code: '1f60a', motion: 'bounce' },
      { id: 'gm_6', label: 'Good Vibes', emoji: '✌️', code: '270c_fe0f', motion: 'wiggle' },
      { id: 'gm_7', label: 'Wave Hi', emoji: '👋', code: '1f44b', motion: 'wiggle' },
      { id: 'gm_8', label: 'Sweet Tea', emoji: '🫖', code: '1fad6', motion: 'float' },
      { id: 'gm_9', label: 'Breakfast', emoji: '🥐', code: '1f950', motion: 'bounce' },
      { id: 'gm_10', label: 'Blessed Day', emoji: '🌟', code: '1f31f', motion: 'pulse' },
    ],
  },
].map((pack) => ({
  ...pack,
  stickers: pack.stickers.map((s) => ({
    ...s,
    packId: pack.id,
    packName: pack.name,
    url: notoAnim(s.code),
  })),
}));

const CURATED_GIFS: Array<{ id: string; title: string; url: string; fallbackEmoji: string }> = [
  { id: 'gif_laugh', title: 'Can Not Stop Laughing', url: notoAnim('1f602'), fallbackEmoji: '😂' },
  { id: 'gif_goal', title: 'Football Goal Celebration', url: notoAnim('26bd'), fallbackEmoji: '⚽' },
  { id: 'gif_fire', title: 'Absolute Fire', url: notoAnim('1f525'), fallbackEmoji: '🔥' },
  { id: 'gif_dance', title: 'Weekend Dance Moves', url: notoAnim('1f483'), fallbackEmoji: '💃' },
  { id: 'gif_love', title: 'Sending Love', url: notoAnim('2764_fe0f'), fallbackEmoji: '❤️' },
  { id: 'gif_party', title: 'Celebration Time', url: notoAnim('1f973'), fallbackEmoji: '🥳' },
  { id: 'gif_clap', title: 'Standing Ovation', url: notoAnim('1f44f'), fallbackEmoji: '👏' },
  { id: 'gif_rocket', title: 'To The Moon', url: notoAnim('1f680'), fallbackEmoji: '🚀' },
];

function getStickerMotionClass(motion: string): string {
  switch (motion) {
    case 'bounce':
      return 'animate-sticker-bounce';
    case 'wiggle':
      return 'animate-sticker-wiggle';
    case 'dance':
      return 'animate-sticker-dance';
    case 'pulse':
      return 'animate-sticker-pulse';
    default:
      return 'animate-sticker-float';
  }
}

function parseVoiceSeconds(text: string): number {
  const m = text.match(/\((\d+):(\d{2})\)/);
  if (!m) return 12;
  return Math.max(1, Number(m[1]) * 60 + Number(m[2]));
}

function formatShortSeconds(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function buildWaveHeights(seedStr: string): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < 18; i += 1) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const pct = 28 + (hash % 70);
    bars.push(pct);
  }
  return bars;
}

function WhatsAppVoiceBubble({
  msg,
  isMe,
  senderName,
  senderPhotoUrl,
  timeLabel,
  readStatus,
}: {
  msg: Message;
  isMe: boolean;
  senderName: string;
  senderPhotoUrl?: string;
  timeLabel: string;
  readStatus: 'sent' | 'delivered' | 'read';
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const fallbackTotal = useMemo(() => parseVoiceSeconds(msg.text || ''), [msg.text]);
  const [durationSec, setDurationSec] = useState(fallbackTotal);
  const [currentSec, setCurrentSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const waveBars = useMemo(() => buildWaveHeights(msg.id || msg.text || 'voice'), [msg.id, msg.text]);

  useEffect(() => {
    setDurationSec(fallbackTotal);
  }, [fallbackTotal]);

  const stopPlayback = (notifyAudioEvent = true) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setPlaying(false);
    if (notifyAudioEvent) {
      dispatchVoiceAudioState(false, msg.id);
    }
  };

  useEffect(() => {
    const onMusicPlay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ playing?: boolean }>).detail;
      if (detail?.playing && playing) {
        stopPlayback(false);
      }
    };
    const onVoicePlay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ playing?: boolean; messageId?: string }>).detail;
      if (detail?.playing && detail.messageId !== msg.id && playing) {
        stopPlayback(false);
      }
    };
    window.addEventListener('mirex-music-playing', onMusicPlay);
    window.addEventListener('mirex-voice-playing', onVoicePlay);
    return () => {
      window.removeEventListener('mirex-music-playing', onMusicPlay);
      window.removeEventListener('mirex-voice-playing', onVoicePlay);
    };
  }, [msg.id, playing]);

  useEffect(() => {
    return () => {
      if (simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
      dispatchVoiceAudioState(false, msg.id);
    };
  }, [msg.id]);

  const togglePlay = () => {
    if (playing) {
      stopPlayback(true);
      return;
    }

    dispatchVoiceAudioState(true, msg.id);
    if (msg.mediaUrl && audioRef.current) {
      void audioRef.current
        .play()
        .then(() => {
          setPlaying(true);
        })
        .catch(() => {
          setPlaying(false);
          dispatchVoiceAudioState(false, msg.id);
        });
      return;
    }

    // Synthetic timer playback if starter voice message has no media blob
    setPlaying(true);
    if (currentSec >= durationSec) setCurrentSec(0);
    simTimerRef.current = window.setInterval(() => {
      setCurrentSec((prev) => {
        if (prev + 0.25 >= durationSec) {
          stopPlayback(true);
          return 0;
        }
        return prev + 0.25;
      });
    }, 250);
  };

  const progressRatio = durationSec > 0 ? Math.min(1, Math.max(0, currentSec / durationSec)) : 0;
  const activeBars = Math.round(progressRatio * waveBars.length);

  return (
    <div className="space-y-1">
      {msg.mediaUrl && (
        <audio
          ref={audioRef}
          src={msg.mediaUrl}
          preload="metadata"
          onLoadedMetadata={() => {
            const d = audioRef.current?.duration;
            if (d && Number.isFinite(d) && d > 0) {
              setDurationSec(d);
            }
          }}
          onTimeUpdate={() => {
            if (audioRef.current) {
              setCurrentSec(audioRef.current.currentTime);
            }
          }}
          onEnded={() => {
            setCurrentSec(0);
            stopPlayback(true);
          }}
          className="hidden"
        />
      )}

      <div className="flex items-center gap-2.5">
        <div className="relative w-8 h-8 rounded-full shrink-0">
          <Avatar name={senderName} photoUrl={senderPhotoUrl} size="xs" />
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${
              isMe
                ? 'bg-[#25D366] text-[#053322] border-[#005C4B]'
                : 'bg-[#00A884] text-white border-[#202C33]'
            }`}
          >
            <Mic className="w-2.5 h-2.5" />
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={playing ? 'Pause voice message' : 'Play voice message'}
          className="w-6 h-6 flex items-center justify-center text-white hover:opacity-85 cursor-pointer shrink-0"
        >
          {playing ? (
            <Pause className="w-6 h-6 fill-white" />
          ) : (
            <Play className="w-6 h-6 fill-white" />
          )}
        </button>

        <div
          role="slider"
          aria-label="Voice message waveform"
          aria-valuemin={0}
          aria-valuemax={Math.round(durationSec)}
          aria-valuenow={Math.round(currentSec)}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            const targetTime = ratio * durationSec;
            setCurrentSec(targetTime);
            if (audioRef.current) {
              audioRef.current.currentTime = targetTime;
            }
          }}
          className="w-[110px] h-[28px] flex items-center gap-[3.5px] cursor-pointer shrink-0"
        >
          {waveBars.map((pct, idx) => {
            const lit = idx < activeBars;
            return (
              <span
                key={idx}
                style={{ height: `${pct}%` }}
                className={`w-[2.5px] rounded-full transition-colors ${
                  lit ? 'bg-[#53BDEB]' : 'bg-white/45'
                }`}
              />
            );
          })}
        </div>

        <span className="text-[12px] text-white/70 tabular-nums shrink-0 ml-auto">
          {playing ? formatShortSeconds(currentSec) : formatShortSeconds(durationSec)}
        </span>
      </div>

      <div className="flex items-center justify-end gap-1">
        <span className="text-[11px] text-white/60 tabular-nums">{timeLabel}</span>
        {isMe &&
          (readStatus === 'sent' ? (
            <Check aria-label="Sent" className="w-4 h-4 text-white/60" />
          ) : (
            <CheckCheck
              aria-label={readStatus === 'read' ? 'Read' : 'Delivered'}
              className={`w-4 h-4 ${
                readStatus === 'read' ? 'text-[#53BDEB]' : 'text-white/60'
              }`}
            />
          ))}
      </div>
    </div>
  );
}

export function ChatWindow({
  conversation,
  conversations = [],
  messages,
  members,
  currentUid,
  contacts,
  peerProfiles,
  readReceipts,
  starredIdSet,
  typingUsers,
  draftText,
  isArchived = false,
  isPinned = false,
  isMuted = false,
  isBlocked = false,
  isGuest = false,
  isCloudMode = true,
  userDisplayName = '',
  wallpaper = 'doodle',
  unreadBanner = null,
  onSignIn,
  onChangeWallpaper,
  onDraftChange,
  onToggleArchive,
  onTogglePin,
  onToggleMute,
  onClearChat,
  onBlockUser,
  onUnblockUser,
  onReportSpam,
  onQuickAddContact,
  onDeleteMultipleMessages,
  onMarkUnread,
  onBack,
  onSendMessage,
  onForwardMessage,
  onSetTyping,
  onDeleteForMe,
  onDeleteForEveryone,
  onToggleStar,
  onToggleReaction,
  onStartCall,
  onAddGroupMember,
  onRemoveGroupMember,
  onSyncPhoneContacts,
  onOpenPhoto,
  onOpenMirexAI,
  onStartPrivateChat,
  onUpdateGroupInfo,
  onOpenFootballLive,
  goldMapByUid = {},
  isGoldActive = false,
  groupFanAwards = [],
  onClaimFanAward,
  onOpenGoldModal,
  activePromCrowns = [],
  onClaimPromCrownAfterPayment,
  onNotify,
  onOpenMusic,
}: ChatWindowProps) {
  const music = useMusic();
  const [showEmojis, setShowEmojis] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [composerTrayTab, setComposerTrayTab] = useState<'emoji' | 'stickers' | 'gifs'>('emoji');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showAiAssist, setShowAiAssist] = useState(false);
  const [aiReplies, setAiReplies] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [chatSummary, setChatSummary] = useState<{
    summary: string;
    actionItems: string[];
  } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [inlineAiStreamText, setInlineAiStreamText] = useState<string | null>(null);
  const [showContactShareModal, setShowContactShareModal] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['Yes', 'No', 'Maybe']);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [sendingMedia, setSendingMedia] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [contextMenuMsgId, setContextMenuMsgId] = useState<string | null>(null);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());
  const [replyingToMsg, setReplyingToMsg] = useState<Message | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    msgs: Message[];
    mode: 'choose' | 'me' | 'everyone';
  } | null>(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [confirmBlockAction, setConfirmBlockAction] = useState<'block' | 'unblock' | null>(null);
  const [unknownBannerDismissed, setUnknownBannerDismissed] = useState(false);
  const [copiedMsgBanner, setCopiedMsgBanner] = useState(false);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [forwardSelectedIds, setForwardSelectedIds] = useState<Set<string>>(new Set());
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwarding, setForwarding] = useState(false);

  // Floating Sticker Rail & Sticker Store state
  const [stickerPacks, setStickerPacks] = useState<StickerPackItem[]>(FALLBACK_STICKER_PACKS);
  const [myStickers, setMyStickers] = useState<AnimatedStickerItem[]>(() => {
    try {
      const raw = localStorage.getItem(MY_STICKERS_KEY);
      const parsed = raw ? (JSON.parse(raw) as AnimatedStickerItem[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [railOffset, setRailOffset] = useState(0);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [railForcedVisible, setRailForcedVisible] = useState(false);
  const [poppingStickerId, setPoppingStickerId] = useState<string | null>(null);
  const [previewSticker, setPreviewSticker] = useState<AnimatedStickerItem | null>(null);
  const [showStickerStore, setShowStickerStore] = useState(false);
  const [stickerStoreTab, setStickerStoreTab] = useState<string>('uganda_funny');
  const [stickerStoreSearch, setStickerStoreSearch] = useState('');
  const [stickerSearchResults, setStickerSearchResults] = useState<AnimatedStickerItem[] | null>(null);
  const [showInviteContactsModal, setShowInviteContactsModal] = useState(false);
  const [inviteContactSearch, setInviteContactSearch] = useState('');
  const [inviteSelectedIds, setInviteSelectedIds] = useState<Set<string>>(new Set());
  const [invitingContacts, setInvitingContacts] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [swipeState, setSwipeState] = useState<{ msgId: string; dx: number } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showPromModal, setShowPromModal] = useState(false);
  const [profileModalPerson, setProfileModalPerson] = useState<{
    uid: string;
    displayName: string;
    photoUrl: string;
    sourceMsg?: Message;
  } | null>(null);
  const [openingPrivateChat, setOpeningPrivateChat] = useState(false);
  const [editingGroupName, setEditingGroupName] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [editingGroupDesc, setEditingGroupDesc] = useState(false);
  const [groupDescDraft, setGroupDescDraft] = useState('');
  const [savingGroupEdit, setSavingGroupEdit] = useState(false);
  const [showInviteLinkModal, setShowInviteLinkModal] = useState(false);
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);
  const [showSharedMediaModal, setShowSharedMediaModal] = useState(false);
  const [sharedMediaTab, setSharedMediaTab] = useState<'media' | 'links' | 'docs'>('media');
  const [showDisappearingModal, setShowDisappearingModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [showLiveScoresModal, setShowLiveScoresModal] = useState(false);
  const [chatLiveMatches, setChatLiveMatches] = useState<LiveMatchItem[]>([]);
  const [chatLiveLoading, setChatLiveLoading] = useState(false);
  const [chatLiveError, setChatLiveError] = useState('');

  useEffect(() => {
    if (!showLiveScoresModal) return;
    let active = true;
    setChatLiveLoading(true);
    setChatLiveError('');
    void fetch('/api/football/live-data')
      .then(async (r) => {
        const contentType = r.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          if (active) setChatLiveError('Live football API backend is not active on this static host.');
          return;
        }
        const d = (await r.json()) as {
          liveMatches?: LiveMatchItem[];
          finishedMatches?: LiveMatchItem[];
          upcomingMatches?: LiveMatchItem[];
          apiError?: string;
        };
        if (!active) return;
        if (!r.ok || d.apiError) {
          setChatLiveError(d.apiError || `API-Football HTTP ${r.status}`);
        }
        const combined = [
          ...(d.liveMatches || []).filter((m) => m.status === 'LIVE'),
          ...(d.finishedMatches || []),
          ...(d.upcomingMatches || []),
        ].slice(0, 12);
        setChatLiveMatches(combined);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setChatLiveError(err instanceof Error ? err.message : 'Failed to load live scores');
      })
      .finally(() => {
        if (active) setChatLiveLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showLiveScoresModal]);
  const [groupPrefsMap, setGroupPrefsMap] = useState<
    Record<
      string,
      {
        muted?: boolean;
        disappearing?: 'off' | '24h' | '7d' | '90d';
        perms?: {
          editSettings: boolean;
          sendMessages: boolean;
          addMembers: boolean;
          approveMembers: boolean;
        };
      }
    >
  >(() => {
    try {
      const raw = localStorage.getItem('mirex_group_prefs_v1');
      return raw ? (JSON.parse(raw) as Record<string, never>) : {};
    } catch {
      return {};
    }
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const groupPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const stickerLongPressRef = useRef<number | null>(null);
  const stickerLongPressTriggeredRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const isLocalTypingRef = useRef(false);
  const lastTypingSentAtRef = useRef(0);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const swipeTrackingRef = useRef<{
    msgId: string;
    startX: number;
    startY: number;
    pointerId: number;
    horizontal: boolean;
    dx: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/stickers/catalog')
      .then((r) =>
        r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null
      )
      .then((data: { packs?: StickerPackItem[] } | null) => {
        if (active && data?.packs && Array.isArray(data.packs) && data.packs.length > 0) {
          setStickerPacks(data.packs);
        }
      })
      .catch(() => {
        // Keep built-in offline packs
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const q = stickerStoreSearch.trim();
    if (!q) {
      setStickerSearchResults(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      fetch(`/api/stickers/search?q=${encodeURIComponent(q)}`)
        .then((r) =>
          r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null
        )
        .then((data: { stickers?: AnimatedStickerItem[] } | null) => {
          if (active && data?.stickers) {
            setStickerSearchResults(data.stickers);
            return;
          }
          if (active) {
            const lower = q.toLowerCase();
            setStickerSearchResults(
              stickerPacks
                .flatMap((p) => p.stickers)
                .filter(
                  (s) =>
                    s.label.toLowerCase().includes(lower) ||
                    s.packName.toLowerCase().includes(lower) ||
                    s.emoji.includes(q)
                )
            );
          }
        })
        .catch(() => {
          if (active) {
            const lower = q.toLowerCase();
            setStickerSearchResults(
              stickerPacks
                .flatMap((p) => p.stickers)
                .filter(
                  (s) =>
                    s.label.toLowerCase().includes(lower) ||
                    s.packName.toLowerCase().includes(lower) ||
                    s.emoji.includes(q)
                )
            );
          }
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [stickerStoreSearch, stickerPacks]);

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      await onSendMessage(conversation.id, {
        type: 'audio',
        text: 'Voice message (0:03)',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedAudioUrl(url);
        setRecording(false);
      };

      recorder.start();
      setRecording(true);
      setRecordingSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setRecording(false);
    }
  };

  const stopRecording = () => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const cancelRecording = () => {
    stopRecording();
    if (recordedAudioUrl) {
      URL.revokeObjectURL(recordedAudioUrl);
    }
    setRecordedBlob(null);
    setRecordedAudioUrl(null);
    setRecordingSeconds(0);
    setIsPlayingPreview(false);
  };

  const togglePlayPreview = () => {
    if (!previewAudioRef.current) return;
    if (isPlayingPreview) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      void previewAudioRef.current.play().then(() => {
        setIsPlayingPreview(true);
      }).catch(() => setIsPlayingPreview(false));
    }
  };

  const sendRecordedVoiceNote = async () => {
    if (!recordedBlob) return;
    const activeReply = replyingToMsg;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const sec = recordingSeconds || 1;
      const min = Math.floor(sec / 60);
      const rem = sec % 60;
      const durStr = `${min}:${String(rem).padStart(2, '0')}`;
      setReplyingToMsg(null);
      await onSendMessage(conversation.id, {
        type: 'audio',
        text: `Voice note (${durStr})`,
        mediaUrl: dataUrl,
        ...(activeReply
          ? {
              replyToId: activeReply.id,
              replyToSender:
                activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
              replyToText: getMessageSnippet(activeReply),
            }
          : {}),
      });
      cancelRecording();
    };
    reader.readAsDataURL(recordedBlob);
  };

  useEffect(() => {
    setShowEmojis(false);
    setShowStickerPicker(false);
    setShowAttachMenu(false);
    setShowAiAssist(false);
    setAiReplies([]);
    setAiError(null);
    setChatSummary(null);
    setInlineAiStreamText(null);
    setShowHeaderMenu(false);
    setShowWallpaperPicker(false);
    setShowInfo(false);
    setShowAddMember(false);
    setSearchOpen(false);
    setSearchQuery('');
    setReactionPickerMsgId(null);
    setContextMenuMsgId(null);
    setSelectedMsgIds(new Set());
    setReplyingToMsg(null);
    setDeleteConfirm(null);
    setConfirmClearChat(false);
    setConfirmBlockAction(null);
    setUnknownBannerDismissed(false);
    setForwardMsg(null);
    setForwardSelectedIds(new Set());
    setForwardSearch('');
    setShowInviteContactsModal(false);
    setInviteContactSearch('');
    setInviteSelectedIds(new Set());
    setInviteNotice(null);
    setSwipeState(null);
    setHighlightedMsgId(null);
    setProfileModalPerson(null);
    setEditingGroupName(false);
    setEditingGroupDesc(false);
    setShowInviteLinkModal(false);
    setInviteLinkCopied(false);
    setShowSharedMediaModal(false);
    setShowDisappearingModal(false);
    setShowPermissionsModal(false);
    setShowLiveScoresModal(false);
    setShowPromModal(false);
    setPreviewSticker(null);
    setShowStickerStore(false);
    setIsKeyboardOpen(false);
    setRailForcedVisible(false);
  }, [conversation.id]);

  const buildRecentTranscript = () =>
    messages
      .filter((m) => m.type !== 'call' && m.text.trim().length > 0)
      .slice(-18)
      .map((m) => ({
        sender: m.senderId === currentUid ? 'Me' : m.senderName || conversation.title,
        text: m.text,
      }));

  const fetchSmartReplies = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/mirex-ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'replies',
          chatTitle: conversation.title,
          recentMessages: buildRecentTranscript(),
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as { suggestions?: string[]; error?: string })
        : {};
      if (!res.ok || !contentType.includes('application/json')) {
        setAiError(
          data.error ||
            (res.status === 404
              ? 'Mirex AI requires the Node API server (unavailable on static hosting).'
              : 'Could not load AI reply suggestions.')
        );
        return;
      }
      setAiReplies(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch {
      setAiError('Network error reaching Mirex AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const rewriteDraftWithAi = async (
    action:
      | 'polish'
      | 'friendly'
      | 'professional'
      | 'shorter'
      | 'translate_en'
      | 'translate_fr'
      | 'translate_es'
      | 'translate_sw'
  ) => {
    if (!draftText.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/mirex-ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'rewrite',
          draft: draftText,
          action,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as { rewritten?: string; error?: string })
        : {};
      if (!res.ok || !data.rewritten) {
        setAiError(
          data.error ||
            (res.status === 404
              ? 'Mirex AI requires the Node API server (unavailable on static hosting).'
              : 'Could not rewrite draft.')
        );
        return;
      }
      onDraftChange(conversation.id, data.rewritten);
    } catch {
      setAiError('Network error reaching Mirex AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const summarizeChatWithAi = async () => {
    setSummaryLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/mirex-ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'summarize',
          chatTitle: conversation.title,
          recentMessages: buildRecentTranscript(),
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as {
            summary?: string;
            actionItems?: string[];
            error?: string;
          })
        : {};
      if (!res.ok || !data.summary) {
        setAiError(
          data.error ||
            (res.status === 404
              ? 'Mirex AI requires the Node API server (unavailable on static hosting).'
              : 'Could not summarize this chat.')
        );
        setShowAiAssist(true);
        return;
      }
      setChatSummary({
        summary: data.summary,
        actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
      });
    } catch {
      setAiError('Network error reaching Mirex AI.');
      setShowAiAssist(true);
    } finally {
      setSummaryLoading(false);
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingUsers.length, conversation.id]);

  // Stop typing indicator cleanly when switching conversations or unmounting
  useEffect(() => {
    const convId = conversation.id;
    return () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      if (isLocalTypingRef.current) {
        isLocalTypingRef.current = false;
        onSetTyping(convId, false);
      }
    };
  }, [conversation.id, onSetTyping]);

  const emitTyping = (active: boolean) => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }

    if (active) {
      const now = Date.now();
      if (!isLocalTypingRef.current || now - lastTypingSentAtRef.current > 1800) {
        isLocalTypingRef.current = true;
        lastTypingSentAtRef.current = now;
        onSetTyping(conversation.id, true);
      }
      typingTimerRef.current = window.setTimeout(() => {
        isLocalTypingRef.current = false;
        onSetTyping(conversation.id, false);
      }, 3000);
    } else if (isLocalTypingRef.current) {
      isLocalTypingRef.current = false;
      onSetTyping(conversation.id, false);
    }
  };

  const contactUids = useMemo(
    () => new Set(contacts.map((c) => c.linkedUid).filter(Boolean)),
    [contacts]
  );

  const peerUid =
    conversation.type === 'direct'
      ? conversation.participantIds.find((id) => id !== currentUid) || ''
      : '';
  const peerProfile = peerUid ? peerProfiles[peerUid] : undefined;
  const isPeerContact = peerUid ? contactUids.has(peerUid) : false;

  const visiblePhoto =
    conversation.type === 'group'
      ? conversation.photoUrl
      : resolveVisiblePhoto(peerProfile, false, isPeerContact) || conversation.photoUrl;

  const canSeeLastSeen = canViewByPrivacy(
    peerProfile?.lastSeenPrivacy,
    false,
    isPeerContact
  );

  const peerOnline = isProfileOnline(peerProfile);
  const typingSummary =
    typingUsers.length === 0
      ? ''
      : conversation.type === 'group'
        ? typingUsers.length === 1
          ? `${typingUsers[0].displayName} is typing...`
          : `${typingUsers[0].displayName} & ${typingUsers.length - 1} other typing...`
        : 'typing...';

  const isOfficialSystemChat =
    conversation.id.startsWith('sys_') ||
    (conversation.type === 'direct' && conversation.creatorId === 'mirex_official');

  const onlineGroupCount = useMemo(() => {
    if (conversation.type !== 'group') return 0;
    return conversation.participantIds.filter(
      (pid) => pid === currentUid || isProfileOnline(peerProfiles[pid])
    ).length;
  }, [conversation.participantIds, conversation.type, currentUid, peerProfiles]);

  const groupPrefs = useMemo(() => {
    const entry = groupPrefsMap[conversation.id] || {};
    return {
      muted: Boolean(entry.muted),
      disappearing: entry.disappearing || 'off',
      perms: entry.perms || {
        editSettings: true,
        sendMessages: true,
        addMembers: true,
        approveMembers: false,
      },
    };
  }, [conversation.id, groupPrefsMap]);

  const updateGroupPref = (
    patch: Partial<{
      muted: boolean;
      disappearing: 'off' | '24h' | '7d' | '90d';
      perms: {
        editSettings: boolean;
        sendMessages: boolean;
        addMembers: boolean;
        approveMembers: boolean;
      };
    }>
  ) => {
    setGroupPrefsMap((prev) => {
      const current = prev[conversation.id] || {};
      const next = {
        ...prev,
        [conversation.id]: {
          ...current,
          ...patch,
        },
      };
      try {
        localStorage.setItem('mirex_group_prefs_v1', JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const matchedFootballTeam = useMemo(
    () =>
      conversation.type === 'group' ? findTeamGroupByTitle(conversation.title) : undefined,
    [conversation.title, conversation.type]
  );

  const groupMemberSummary = useMemo(() => {
    if (conversation.type !== 'group') return '';
    if (conversation.participantIds.length <= 1) return 'You';
    const otherNames = conversation.participantIds
      .filter((pid) => pid !== currentUid)
      .map(
        (pid) =>
          members.find((m) => m.uid === pid)?.displayName ||
          peerProfiles[pid]?.displayName ||
          ''
      )
      .filter(Boolean);
    if (otherNames.length === 0) {
      return `You · ${conversation.participantIds.length} members`;
    }
    const preview = ['You', ...otherNames.slice(0, 2)].join(', ');
    return otherNames.length > 2 ? `${preview} +${otherNames.length - 2}` : preview;
  }, [conversation.participantIds, conversation.type, currentUid, members, peerProfiles]);

  const subtitle = isOfficialSystemChat
    ? 'Official Mirex verification & security alerts'
    : typingSummary ||
      (conversation.type === 'group'
        ? matchedFootballTeam
          ? `${onlineGroupCount} online · ${conversation.participantIds.length} ${
              conversation.participantIds.length === 1 ? 'fan' : 'fans'
            }`
          : groupMemberSummary
        : peerProfile
          ? canSeeLastSeen
            ? formatLastSeen(peerProfile.lastSeen, peerOnline)
            : 'Mirex contact'
          : 'tap here for contact info');

  const formatLongDate = (ts: number) => {
    try {
      return new Date(ts || Date.now()).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'Today';
    }
  };

  const groupInviteUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://mirex.app';
    return `${origin}/?group=${encodeURIComponent(conversation.id)}&name=${encodeURIComponent(
      conversation.title
    )}`;
  }, [conversation.id, conversation.title]);

  const groupQrCells = useMemo(() => {
    const size = 21;
    const grid: boolean[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => false)
    );
    const drawFinder = (top: number, left: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[top + r][left + c] = isBorder || isCenter;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < groupInviteUrl.length; i += 1) {
      hash ^= groupInviteUrl.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }

    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;
        if (r === 6 || c === 6) {
          grid[r][c] = (r + c) % 2 === 0;
          continue;
        }
        hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
        grid[r][c] = (hash & 1) === 1;
      }
    }
    return grid;
  }, [groupInviteUrl]);

  const handleGroupPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateGroupInfo) return;
    setSavingGroupEdit(true);
    try {
      const compressed = await compressImageFile(file, 640, 180000);
      await onUpdateGroupInfo(conversation.id, { photoUrl: compressed });
    } finally {
      setSavingGroupEdit(false);
    }
  };

  const latestPeerReadAt = useMemo(() => {
    const otherMembers = members.filter((m) => m.uid !== currentUid);
    if (otherMembers.length === 0) return 0;
    return Math.max(...otherMembers.map((m) => m.updatedAt || 0));
  }, [currentUid, members]);

  const isGroupAdmin =
    conversation.adminIds.includes(currentUid) ||
    conversation.creatorId === currentUid ||
    conversation.creatorId === 'local_me';

  const effectiveMessages = messages;

  const { promKing, promQueen, promMonarch } = useMemo(() => {
    const now = Date.now();
    const list = activePromCrowns.filter(
      (c) => c.conversationId === conversation.id && c.expiresAt > now
    );
    const king = list.find((c) => c.role === 'king') || null;
    const queen = list.find((c) => c.role === 'queen') || null;
    return {
      promKing: king,
      promQueen: queen,
      promMonarch: king || queen || null,
    };
  }, [activePromCrowns, conversation.id]);

  const promCrownForUid = (uid?: string) => {
    if (!uid) return null;
    if (promKing?.winnerUid === uid) return promKing;
    if (promQueen?.winnerUid === uid) return promQueen;
    return null;
  };

  const fanProfilesLookup = useMemo(() => {
    const map: Record<string, { displayName: string; photoUrl: string }> = {
      [currentUid]: {
        displayName: userDisplayName || 'You',
        photoUrl: '',
      },
    };
    members.forEach((m) => {
      map[m.uid] = {
        displayName: m.displayName || peerProfiles[m.uid]?.displayName || 'Fan',
        photoUrl: m.photoUrl || peerProfiles[m.uid]?.photoUrl || '',
      };
    });
    Object.entries(peerProfiles).forEach(([uid, prof]) => {
      if (!map[uid]) {
        map[uid] = { displayName: prof.displayName, photoUrl: prof.photoUrl };
      }
    });
    return map;
  }, [currentUid, members, peerProfiles, userDisplayName]);

  const currentWeekFanStats = useMemo(
    () =>
      conversation.type === 'group'
        ? computeGroupWeeklyStats({
            messages,
            currentUid,
            profilesByUid: fanProfilesLookup,
            offsetWeeks: 0,
          })
        : null,
    [conversation.type, messages, currentUid, fanProfilesLookup]
  );

  const prevWeekFanStats = useMemo(
    () =>
      conversation.type === 'group'
        ? computeGroupWeeklyStats({
            messages,
            currentUid,
            profilesByUid: fanProfilesLookup,
            offsetWeeks: -1,
          })
        : null,
    [conversation.type, messages, currentUid, fanProfilesLookup]
  );

  const activeFanAward = useMemo(() => {
    const now = Date.now();
    return (
      groupFanAwards
        .filter((a) => a.conversationId === conversation.id && a.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt)[0] || null
    );
  }, [groupFanAwards, conversation.id]);

  useEffect(() => {
    if (
      conversation.type !== 'group' ||
      !prevWeekFanStats?.leader ||
      !onClaimFanAward
    ) {
      return;
    }
    const alreadyRecorded = groupFanAwards.some(
      (a) =>
        a.conversationId === conversation.id &&
        a.weekKey === prevWeekFanStats.weekKey
    );
    if (!alreadyRecorded) {
      void onClaimFanAward({
        conversationId: conversation.id,
        prevWeekKey: prevWeekFanStats.weekKey,
        winner: prevWeekFanStats.leader,
      });
    }
  }, [conversation.id, conversation.type, groupFanAwards, onClaimFanAward, prevWeekFanStats]);

  const senderStyleMap = useMemo(() => {
    const byId = new Map<string, (typeof GROUP_SENDER_COLORS)[number]>();
    const byName = new Map<string, (typeof GROUP_SENDER_COLORS)[number]>();
    let idx = 0;

    const assign = (uid: string, name?: string) => {
      if (!uid || uid === currentUid) return;
      if (!byId.has(uid)) {
        const style = GROUP_SENDER_COLORS[idx % GROUP_SENDER_COLORS.length];
        idx += 1;
        byId.set(uid, style);
        if (name) {
          byName.set(name.toLowerCase(), style);
        }
      } else if (name && !byName.has(name.toLowerCase())) {
        byName.set(name.toLowerCase(), byId.get(uid)!);
      }
    };

    effectiveMessages.forEach((m) => assign(m.senderId, m.senderName));
    members.forEach((m) => assign(m.uid, m.displayName));
    conversation.participantIds.forEach((pid) => {
      const prof = peerProfiles[pid];
      assign(pid, prof?.displayName);
    });

    return { byId, byName };
  }, [conversation.participantIds, currentUid, effectiveMessages, members, peerProfiles]);

  const getSenderColorStyle = (uid?: string, name?: string) => {
    if (uid && uid !== currentUid && senderStyleMap.byId.has(uid)) {
      return senderStyleMap.byId.get(uid)!;
    }
    if (name) {
      const key = name.toLowerCase();
      if (senderStyleMap.byName.has(key)) {
        return senderStyleMap.byName.get(key)!;
      }
      let hash = 0;
      for (let i = 0; i < key.length; i += 1) {
        hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
      }
      return GROUP_SENDER_COLORS[hash % GROUP_SENDER_COLORS.length];
    }
    return GROUP_SENDER_COLORS[0];
  };

  const allRailStickers = useMemo(() => {
    const merged = [...myStickers, ...stickerPacks.flatMap((p) => p.stickers)];
    const unique: AnimatedStickerItem[] = [];
    const seen = new Set<string>();
    for (const s of merged) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        unique.push(s);
      }
    }
    return unique;
  }, [myStickers, stickerPacks]);

  const railVisibleStickers = useMemo(() => {
    if (allRailStickers.length <= 4) return allRailStickers;
    const result: AnimatedStickerItem[] = [];
    for (let i = 0; i < 4; i += 1) {
      const idx = (railOffset + i) % allRailStickers.length;
      result.push(allRailStickers[idx]);
    }
    return result;
  }, [allRailStickers, railOffset]);

  const handleSendAnimatedSticker = async (sticker: AnimatedStickerItem) => {
    if (isBlocked) return;
    setPoppingStickerId(sticker.id);
    window.setTimeout(() => {
      setPoppingStickerId((prev) => (prev === sticker.id ? null : prev));
    }, 290);

    setMyStickers((prev) => {
      const next = [sticker, ...prev.filter((item) => item.id !== sticker.id)].slice(0, 30);
      try {
        localStorage.setItem(MY_STICKERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });

    const activeReply = replyingToMsg;
    setReplyingToMsg(null);
    playSoftTone('send');
    await onSendMessage(conversation.id, {
      type: 'image',
      mediaUrl: sticker.url,
      text: `${STICKER_TAG}${sticker.packName}|${sticker.label}|${sticker.motion}`,
      ...(activeReply
        ? {
            replyToId: activeReply.id,
            replyToSender:
              activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
            replyToText: getMessageSnippet(activeReply),
          }
        : {}),
    });
  };

  const handleSendGif = async (gif: { id: string; title: string; url: string }) => {
    if (isBlocked) return;
    const activeReply = replyingToMsg;
    setReplyingToMsg(null);
    setShowEmojis(false);
    playSoftTone('send');
    await onSendMessage(conversation.id, {
      type: 'image',
      mediaUrl: gif.url,
      text: `${GIF_TAG}${gif.title}`,
      ...(activeReply
        ? {
            replyToId: activeReply.id,
            replyToSender:
              activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
            replyToText: getMessageSnippet(activeReply),
          }
        : {}),
    });
  };

  const formatFileSizeLabel = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleDocumentSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isBlocked) return;
    setShowAttachMenu(false);
    setSendingMedia(true);
    try {
      const sizeLabel = formatFileSizeLabel(file.size);
      const docText = `${DOC_TAG}${file.name}|${sizeLabel}|${file.type || 'application/octet-stream'}`;
      let mediaUrl = '';
      if (file.size <= 230000) {
        mediaUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
      }
      if (!mediaUrl) {
        videoPreviewCache.set(`${file.name}|${sizeLabel}`, URL.createObjectURL(file));
      }
      playSoftTone('send');
      await onSendMessage(conversation.id, {
        type: 'text',
        text: docText,
        ...(mediaUrl && mediaUrl.length <= 345000 ? { mediaUrl } : {}),
      });
    } finally {
      setSendingMedia(false);
    }
  };

  const getMessageSnippet = (m: Message) => {
    if (m.deletedForEveryone || m.text === 'This message was deleted') {
      return 'This message was deleted';
    }
    if (m.text.startsWith(STICKER_TAG)) {
      const parts = m.text.slice(STICKER_TAG.length).split('|');
      return `Sticker: ${parts[1] || 'Animated'}`;
    }
    const decodedStk = decodeStickerToken(m.text);
    if (decodedStk) {
      return `Sticker: ${decodedStk.label}`;
    }
    if (m.text.startsWith(GIF_TAG)) {
      return `GIF: ${m.text.slice(GIF_TAG.length) || 'Animated'}`;
    }
    if (m.text.startsWith(DOC_TAG)) {
      const parts = m.text.slice(DOC_TAG.length).split('|');
      return `Document: ${parts[0] || 'File'}`;
    }
    if (m.text.startsWith(VIDEO_TAG)) {
      const parts = m.text.slice(VIDEO_TAG.length).split('|');
      return `Video: ${parts[0] || 'Clip'}`;
    }
    if (m.text.trim()) return m.text.trim().slice(0, 280);
    if (m.type === 'image') return 'Photo';
    if (m.type === 'audio') return 'Voice message';
    if (m.type === 'call') return m.callType === 'video' ? 'Video call' : 'Voice call';
    return 'Message';
  };

  const handleCopyMessage = async (m: Message) => {
    const copyText =
      m.text.startsWith(STICKER_TAG) ||
      m.text.startsWith(GIF_TAG) ||
      m.text.startsWith(DOC_TAG) ||
      m.text.startsWith(VIDEO_TAG)
        ? getMessageSnippet(m)
        : m.text?.trim() || getMessageSnippet(m);
    if (!copyText) return;
    try {
      await navigator.clipboard.writeText(copyText);
      setCopiedMsgBanner(true);
      window.setTimeout(() => setCopiedMsgBanner(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
    setContextMenuMsgId(null);
    setSelectedMsgIds(new Set());
  };

  const handleStartReply = (m: Message) => {
    setContextMenuMsgId(null);
    setReactionPickerMsgId(null);
    setSelectedMsgIds(new Set());
    setReplyingToMsg(m);
    requestAnimationFrame(() => {
      composerInputRef.current?.focus();
    });
  };

  const scrollToQuotedMessage = (targetId?: string) => {
    if (!targetId) return;
    const el = document.getElementById(`msg-${targetId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === targetId ? null : prev));
    }, 1500);
  };

  const openGroupMemberProfile = (
    uid: string,
    displayName: string,
    photoUrl = '',
    sourceMsg?: Message
  ) => {
    setContextMenuMsgId(null);
    setReactionPickerMsgId(null);
    setProfileModalPerson({
      uid,
      displayName: displayName || 'Fan Member',
      photoUrl,
      sourceMsg,
    });
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const handleBubblePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    msg: Message,
    isDeleted: boolean
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    clearLongPressTimer();
    longPressTriggeredRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    if (!isDeleted && !isOfficialSystemChat) {
      swipeTrackingRef.current = {
        msgId: msg.id,
        startX: e.clientX,
        startY: e.clientY,
        pointerId: e.pointerId,
        horizontal: false,
        dx: 0,
      };
    } else {
      swipeTrackingRef.current = null;
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      swipeTrackingRef.current = null;
      setSwipeState(null);
      setReactionPickerMsgId(null);
      setSelectedMsgIds((prev) => {
        const next = new Set(prev);
        next.add(msg.id);
        return next;
      });
      setContextMenuMsgId(msg.id);
      clearLongPressTimer();
    }, 450);
  };

  const handleBubblePointerMove = (e: React.PointerEvent<HTMLDivElement>, msg: Message) => {
    if (longPressStartRef.current) {
      const absDx = Math.abs(e.clientX - longPressStartRef.current.x);
      const absDy = Math.abs(e.clientY - longPressStartRef.current.y);
      if (absDx > 8 || absDy > 8) {
        clearLongPressTimer();
      }
    }

    const track = swipeTrackingRef.current;
    if (!track || track.msgId !== msg.id || track.pointerId !== e.pointerId) return;
    const rawDx = e.clientX - track.startX;
    const rawDy = e.clientY - track.startY;

    if (!track.horizontal) {
      if (rawDx > 10 && rawDx > Math.abs(rawDy) * 1.2) {
        track.horizontal = true;
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      } else if (Math.abs(rawDy) > 12 || rawDx < -12) {
        swipeTrackingRef.current = null;
        setSwipeState(null);
        return;
      }
    }

    if (track.horizontal) {
      const clampedDx = Math.max(0, Math.min(76, rawDx));
      track.dx = clampedDx;
      setSwipeState({ msgId: msg.id, dx: clampedDx });
    }
  };

  const handleBubblePointerEnd = (e: React.PointerEvent<HTMLDivElement>, msg: Message) => {
    clearLongPressTimer();
    const track = swipeTrackingRef.current;
    if (track && track.msgId === msg.id) {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore release errors
      }
      if (track.horizontal && track.dx >= 44) {
        handleStartReply(msg);
      }
    }
    swipeTrackingRef.current = null;
    setSwipeState(null);
  };

  const handleSendText = async () => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    const activeReply = replyingToMsg;
    emitTyping(false);
    onDraftChange(conversation.id, '');
    setReplyingToMsg(null);
    setShowEmojis(false);
    playSoftTone('send');
    await onSendMessage(conversation.id, {
      type: 'text',
      text: trimmed,
      ...(activeReply
        ? {
            replyToId: activeReply.id,
            replyToSender:
              activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
            replyToText: getMessageSnippet(activeReply),
          }
        : {}),
    });

    // Instant @Mirex AI / @ai first responder directly inside the chat thread
    const mentionRegex = /(?:^|\s)@(mirex(?:\s+ai)?|ai)\b/i;
    if (mentionRegex.test(trimmed) && !isOfficialSystemChat) {
      const targetConvId = conversation.id;
      const aiQuery =
        trimmed.replace(/(?:^|\s)@(mirex(?:\s+ai)?|ai)\b[:,\s]*/gi, ' ').trim() ||
        'Help with this conversation';
      const historyTurns = buildRecentTranscript()
        .slice(-8)
        .map((m) => ({
          role: (m.sender === 'Me' ? 'user' : 'model') as 'user' | 'model',
          text: `${m.sender}: ${m.text}`,
        }));

      setInlineAiStreamText('');
      try {
        const res = await fetch('/api/mirex-ai/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: aiQuery,
            history: historyTurns,
            useSearch: true,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          setInlineAiStreamText(null);
          setAiError(errData.error || 'Could not reach Mirex AI.');
          setShowAiAssist(true);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        const sourceUrls: string[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';
          for (const rawEvent of events) {
            const line = rawEvent.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            try {
              const payload = JSON.parse(line.slice(6).trim()) as {
                type?: string;
                text?: string;
                sources?: Array<{ title: string; uri: string }>;
                error?: string;
              };
              if (payload.type === 'chunk' && payload.text) {
                accumulated += payload.text;
                setInlineAiStreamText(accumulated);
              } else if (payload.type === 'sources' && Array.isArray(payload.sources)) {
                payload.sources.slice(0, 2).forEach((s) => {
                  if (s?.uri) sourceUrls.push(s.title ? `${s.title}: ${s.uri}` : s.uri);
                });
              } else if (payload.type === 'error' && payload.error) {
                setAiError(payload.error);
                setShowAiAssist(true);
              }
            } catch {
              // Ignore malformed fragment
            }
          }
        }

        const finalReply = accumulated.trim();
        setInlineAiStreamText(null);
        if (finalReply) {
          const sourceFooter =
            sourceUrls.length > 0 ? `\n\nSources:\n${sourceUrls.join('\n')}` : '';
          const formatted = `🤖 Mirex AI:\n${finalReply}${sourceFooter}`.slice(0, 1990);
          playSoftTone('receive');
          await onSendMessage(targetConvId, { type: 'text', text: formatted });
        }
      } catch {
        setInlineAiStreamText(null);
        setAiError('Network error contacting Mirex AI.');
        setShowAiAssist(true);
      }
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isBlocked) return;
    const caption = draftText.trim();
    const activeReply = replyingToMsg;
    setSendingMedia(true);
    try {
      if (file.type.startsWith('video/')) {
        const sizeLabel = formatFileSizeLabel(file.size);
        const videoText = `${VIDEO_TAG}${file.name}|${sizeLabel}`;
        const cacheKey = `${file.name}|${sizeLabel}`;
        const localUrl = URL.createObjectURL(file);
        videoPreviewCache.set(cacheKey, localUrl);
        let dataUrl = '';
        if (file.size <= 230000) {
          dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => resolve('');
            reader.readAsDataURL(file);
          });
        }
        emitTyping(false);
        onDraftChange(conversation.id, '');
        setReplyingToMsg(null);
        playSoftTone('send');
        await onSendMessage(conversation.id, {
          type: 'text',
          text: videoText,
          ...(dataUrl && dataUrl.length <= 345000 ? { mediaUrl: dataUrl } : {}),
          ...(activeReply
            ? {
                replyToId: activeReply.id,
                replyToSender:
                  activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
                replyToText: getMessageSnippet(activeReply),
              }
            : {}),
        });
        return;
      }

      const compressed = await compressImageFile(file, 1080, 260000);
      emitTyping(false);
      onDraftChange(conversation.id, '');
      setReplyingToMsg(null);
      playSoftTone('send');
      await onSendMessage(conversation.id, {
        type: 'image',
        text: caption,
        mediaUrl: compressed,
        ...(activeReply
          ? {
              replyToId: activeReply.id,
              replyToSender:
                activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
              replyToText: getMessageSnippet(activeReply),
            }
          : {}),
      });
    } finally {
      setSendingMedia(false);
    }
  };

  const handleShareLocation = () => {
    setShowAttachMenu(false);
    if (!navigator.geolocation) {
      void onSendMessage(conversation.id, {
        type: 'text',
        text: '📍 Location shared: Kampala, Uganda',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        playSoftTone('send');
        void onSendMessage(conversation.id, {
          type: 'text',
          text: `📍 Current Location\nhttps://maps.google.com/?q=${lat},${lng}`,
        });
      },
      () => {
        playSoftTone('send');
        void onSendMessage(conversation.id, {
          type: 'text',
          text: '📍 Live Location shared on Mirex',
        });
      },
      { timeout: 6000 }
    );
  };

  const handleSendPollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2) return;
    const formatted = `📊 Poll: ${q}\n${opts.map((o, idx) => `${idx + 1}. ${o}`).join('\n')}`;
    setShowPollModal(false);
    setPollQuestion('');
    setPollOptions(['Yes', 'No', 'Maybe']);
    playSoftTone('send');
    await onSendMessage(conversation.id, { type: 'text', text: formatted });
  };

  const toggleVoiceRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      await onSendMessage(conversation.id, {
        type: 'audio',
        text: 'Voice message (0:04)',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size < 220000) {
          const reader = new FileReader();
          reader.onload = async () => {
            await onSendMessage(conversation.id, {
              type: 'audio',
              text: 'Voice message',
              mediaUrl: String(reader.result || ''),
            });
          };
          reader.readAsDataURL(blob);
        } else {
          await onSendMessage(conversation.id, {
            type: 'audio',
            text: 'Voice message',
          });
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  };

  const visibleMessages = useMemo(() => {
    if (!searchQuery.trim()) return effectiveMessages;
    const q = searchQuery.toLowerCase();
    return effectiveMessages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q)
    );
  }, [effectiveMessages, searchQuery]);

  // Group messages with clean WhatsApp long-date separator labels
  const messagesWithDates = useMemo(() => {
    let lastDay = '';
    return visibleMessages.map((m) => {
      const d = new Date(m.createdAt);
      const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const showDate = dayKey !== lastDay;
      lastDay = dayKey;
      return { msg: m, showDate, dateLabel: formatLongDate(m.createdAt) };
    });
  }, [visibleMessages]);

  const addableContacts = useMemo(() => {
    return contacts.filter((c) => {
      const candidateUid = c.linkedUid || `contact_${c.id}`;
      return !conversation.participantIds.includes(candidateUid);
    });
  }, [contacts, conversation.participantIds]);

  const selectedMsgs = useMemo(
    () => effectiveMessages.filter((m) => selectedMsgIds.has(m.id)),
    [effectiveMessages, selectedMsgIds]
  );
  const selectedMsg = selectedMsgs.length === 1 ? selectedMsgs[0] : null;
  const isSelectingMessages = selectedMsgs.length > 0;
  const allSelectedAreMine =
    selectedMsgs.length > 0 &&
    selectedMsgs.every(
      (m) =>
        m.senderId === currentUid &&
        !m.deletedForEveryone &&
        m.text !== 'This message was deleted'
    );

  const handleMessageReaction = (msgId: string, emoji: string) => {
    void onToggleReaction(conversation.id, msgId, emoji);
  };

  const showUnknownBanner =
    conversation.type === 'direct' &&
    !isOfficialSystemChat &&
    Boolean(peerUid) &&
    !isPeerContact &&
    !isBlocked &&
    !unknownBannerDismissed;

  return (
    <div className="flex h-full w-full relative overflow-hidden">
      {/* Main Chat Column */}
      <div className="flex-1 flex flex-col h-full min-w-0">
        {/* Multi-Select Top Bar OR Standard Chat Header */}
        {isSelectingMessages ? (
          <header
            aria-label="Selected message actions"
            className="h-[60px] px-3 bg-[#008069] dark:bg-[#202C33] text-white border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedMsgIds(new Set());
                  setContextMenuMsgId(null);
                }}
                aria-label="Clear selection"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="font-semibold text-[16px] tabular-nums">
                {selectedMsgs.length} selected
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {selectedMsg &&
                !(selectedMsg.deletedForEveryone || selectedMsg.text === 'This message was deleted') && (
                  <button
                    type="button"
                    onClick={() => handleStartReply(selectedMsg)}
                    aria-label="Reply to selected message"
                    title="Reply"
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <Reply className="w-5 h-5" />
                  </button>
                )}

              <button
                type="button"
                onClick={async () => {
                  const text = selectedMsgs.map((m) => getMessageSnippet(m)).join('\n');
                  if (!text) return;
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedMsgBanner(true);
                    window.setTimeout(() => setCopiedMsgBanner(false), 1600);
                  } catch {
                    // Ignore clipboard failure
                  }
                  setSelectedMsgIds(new Set());
                  setContextMenuMsgId(null);
                }}
                aria-label="Copy selected messages"
                title="Copy"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <Copy className="w-5 h-5" />
              </button>

              {selectedMsg &&
                !(selectedMsg.deletedForEveryone || selectedMsg.text === 'This message was deleted') && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleStar(selectedMsg, conversation.title);
                      setSelectedMsgIds(new Set());
                      setContextMenuMsgId(null);
                    }}
                    aria-label="Star selected message"
                    title="Star"
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        starredIdSet.has(selectedMsg.id) ? 'fill-amber-300 text-amber-300' : ''
                      }`}
                    />
                  </button>
                )}

              {selectedMsg &&
                onForwardMessage &&
                !(selectedMsg.deletedForEveryone || selectedMsg.text === 'This message was deleted') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMsgIds(new Set());
                      setContextMenuMsgId(null);
                      setForwardMsg(selectedMsg);
                      setForwardSelectedIds(new Set());
                      setForwardSearch('');
                    }}
                    aria-label="Forward selected message"
                    title="Forward"
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <Forward className="w-5 h-5" />
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  setContextMenuMsgId(null);
                  setDeleteConfirm({
                    msgs: selectedMsgs,
                    mode: allSelectedAreMine ? 'choose' : 'me',
                  });
                }}
                aria-label="Delete selected messages"
                title="Delete"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 text-white cursor-pointer"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </header>
        ) : (
        <header className="h-[60px] px-2.5 bg-white dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chats"
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-1 px-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <Avatar
                name={conversation.title}
                photoUrl={visiblePhoto}
                isGroup={conversation.type === 'group'}
                isOnline={peerOnline && !isBlocked}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2
                    className={`font-semibold text-[16px] truncate leading-tight ${
                      (conversation.type === 'direct' && peerUid && (goldMapByUid[peerUid] || promCrownForUid(peerUid)))
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-[#111B21] dark:text-[#E9EDEF]'
                    }`}
                  >
                    {conversation.title}
                  </h2>
                  {conversation.type === 'direct' && peerUid && promCrownForUid(peerUid) && (
                    <span
                      title={`Prom ${promCrownForUid(peerUid)?.role === 'queen' ? 'Queen' : 'King'} of the Week`}
                      className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-[#451A03] text-[10px] font-black shadow-[0_0_10px_rgba(245,158,11,0.75)] shrink-0"
                    >
                      👑
                    </span>
                  )}
                  {conversation.type === 'direct' && peerUid && goldMapByUid[peerUid] && !promCrownForUid(peerUid) && (
                    <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  {isOfficialSystemChat && (
                    <BadgeCheck className="w-4 h-4 text-[#1DAA61] dark:text-[#25D366] shrink-0" />
                  )}
                  {isMuted && (
                    <BellOff className="w-3.5 h-3.5 text-[#8696A0] shrink-0" />
                  )}
                </div>
                <p
                  className={`text-xs truncate ${
                    isBlocked
                      ? 'text-rose-500 font-semibold'
                      : typingSummary
                        ? 'text-[#1DAA61] dark:text-[#25D366] font-semibold'
                        : 'text-[#667781] dark:text-[#8696A0]'
                  }`}
                >
                  {isBlocked ? 'Blocked contact' : subtitle}
                </p>
              </div>
            </button>
          </div>

          {/* Music, Video Call, Voice Call, Invite Contacts (Groups) & 3-Dots Overflow Menu */}
          <div className="flex items-center gap-0.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => {
                if (onOpenMusic) {
                  onOpenMusic();
                } else {
                  music.openFullPlayer();
                }
              }}
              aria-label="Back to Music player"
              title="Tap to go back to Music to see player and stop/pause song"
              className={`relative min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                music.isPlaying
                  ? 'text-[#008069] dark:text-[#25D366] bg-[#D8FDD2]/60 dark:bg-[#005C4B]/40'
                  : 'text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Music className="w-5 h-5" />
              {music.isPlaying && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#25D366] animate-pulse" />
              )}
            </button>

            {!isOfficialSystemChat && (
              <>
                {conversation.type === 'group' && (
                  <button
                    type="button"
                    onClick={() => {
                      setInviteNotice(null);
                      setInviteSelectedIds(new Set());
                      setInviteContactSearch('');
                      setShowInviteContactsModal(true);
                    }}
                    aria-label="Invite from Contacts"
                    title="Invite from Contacts"
                    className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-[#008069] dark:text-[#25D366] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBlocked}
                  onClick={() => onStartCall('video')}
                  aria-label="Start video call"
                  title={isBlocked ? 'Unblock to call' : 'Video call'}
                  className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Video className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  disabled={isBlocked}
                  onClick={() => onStartCall('audio')}
                  aria-label="Start voice call"
                  title={isBlocked ? 'Unblock to call' : 'Voice call'}
                  className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Phone className="w-5 h-5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowHeaderMenu((v) => !v)}
              aria-label="Chat options"
              title="More options"
              className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {showHeaderMenu && (
              <div
                role="menu"
                className="absolute right-0 top-12 z-40 w-60 py-1.5 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10 max-h-[75vh] overflow-y-auto"
              >
                {conversation.type === 'group' && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        setInviteNotice(null);
                        setInviteSelectedIds(new Set());
                        setInviteContactSearch('');
                        setShowInviteContactsModal(true);
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm font-semibold text-[#008069] dark:text-[#25D366] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4 shrink-0" />
                      Add members
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        setInviteLinkCopied(false);
                        setShowInviteLinkModal(true);
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                    >
                      <Link2 className="w-4 h-4 text-[#00A884] shrink-0" />
                      Invite via link or QR code
                    </button>
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    setShowInfo(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Info className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  {conversation.type === 'group' ? 'Group info' : 'View contact'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    setShowLiveScoresModal(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-[#00A884]" />
                  Live Scores
                </button>
                {!isOfficialSystemChat && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      setShowPollModal(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    <BarChart2 className="w-4 h-4 text-[#E67E22]" />
                    Create Poll
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    setSearchOpen((v) => !v);
                    setSearchQuery('');
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Search className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                  Search
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    void summarizeChatWithAi();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-[#1DAA61]" />
                  Summarize with AI
                </button>
                {onChangeWallpaper && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      setShowWallpaperPicker(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    <Palette className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                    Wallpaper
                  </button>
                )}
                {conversation.type === 'group' && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      setInviteLinkCopied(false);
                      setShowInviteLinkModal(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                    Share group
                  </button>
                )}
                {onToggleMute && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onToggleMute(conversation.id);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    {isMuted ? (
                      <>
                        <Bell className="w-4 h-4 text-[#00A884]" />
                        Unmute notifications
                      </>
                    ) : (
                      <>
                        <BellOff className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                        Mute notifications
                      </>
                    )}
                  </button>
                )}
                {onTogglePin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onTogglePin(conversation.id);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    {isPinned ? (
                      <>
                        <PinOff className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                        Unpin chat
                      </>
                    ) : (
                      <>
                        <Pin className="w-4 h-4 text-[#00A884]" />
                        Pin chat
                      </>
                    )}
                  </button>
                )}
                {onMarkUnread && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onMarkUnread(conversation.id);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    <Mail className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                    Mark as unread
                  </button>
                )}
                {onToggleArchive && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onToggleArchive(conversation.id);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
                  >
                    {isArchived ? (
                      <>
                        <ArchiveRestore className="w-4 h-4 text-[#1DAA61]" />
                        Unarchive chat
                      </>
                    ) : (
                      <>
                        <Archive className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                        Archive chat
                      </>
                    )}
                  </button>
                )}
                {onClearChat && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      setConfirmClearChat(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-rose-600 hover:bg-rose-500/10 flex items-center gap-3 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Clear chat
                  </button>
                )}
                {conversation.type === 'direct' && !isOfficialSystemChat && peerUid && (onBlockUser || onUnblockUser) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      setConfirmBlockAction(isBlocked ? 'unblock' : 'block');
                    }}
                    className={`w-full px-4 py-2.5 text-left text-sm flex items-center gap-3 cursor-pointer ${
                      isBlocked
                        ? 'text-[#008069] dark:text-[#25D366] hover:bg-[#25D366]/10'
                        : 'text-rose-600 hover:bg-rose-500/10'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                    {isBlocked ? `Unblock ${conversation.title}` : `Block ${conversation.title}`}
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
        )}

        {!isCloudMode && onSignIn && (
          <div className="px-3.5 py-1.5 bg-[#FFFBEB] dark:bg-[#1E2924] border-b border-amber-500/20 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {isGuest && userDisplayName ? (
                <>
                  <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {userDisplayName}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wide shrink-0">
                    Guest
                  </span>
                </>
              ) : (
                <span className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate">
                  Chatting locally
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="px-2.5 py-1 rounded-full bg-[#25D366] hover:bg-[#1DAA61] text-[#053322] text-[11px] font-bold shrink-0 transition-colors cursor-pointer"
            >
              Sign in to save chats
            </button>
          </div>
        )}

        {copiedMsgBanner && (
          <div className="px-3 py-1.5 bg-[#D8FDD2] dark:bg-[#005C4B] text-[#053322] dark:text-[#E9EDEF] text-xs font-semibold text-center shrink-0">
            Message copied to clipboard
          </div>
        )}

        {/* Unknown Number Top Safety Banner */}
        {showUnknownBanner && (
          <div className="px-3 py-2 bg-[#FFF8E1] dark:bg-[#1E2B32] border-b border-black/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <p className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                This sender is not in your contacts
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onQuickAddContact && (
                <button
                  type="button"
                  onClick={async () => {
                    await onQuickAddContact({
                      name: conversation.title,
                      linkedUid: peerUid,
                      photoUrl: visiblePhoto,
                    });
                    setUnknownBannerDismissed(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#25D366] text-[#053322] text-[11px] font-bold hover:brightness-95 cursor-pointer"
                >
                  Add
                </button>
              )}
              {onBlockUser && (
                <button
                  type="button"
                  onClick={() => setConfirmBlockAction('block')}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-bold hover:bg-rose-500/25 cursor-pointer"
                >
                  Block
                </button>
              )}
              {onReportSpam && (
                <button
                  type="button"
                  onClick={() => {
                    onReportSpam(peerUid, conversation.id, conversation.title);
                    setUnknownBannerDismissed(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10 text-[#54656F] dark:text-[#E9EDEF] text-[11px] font-semibold hover:bg-black/10 cursor-pointer"
                >
                  Report Spam
                </button>
              )}
              <button
                type="button"
                onClick={() => setUnknownBannerDismissed(true)}
                aria-label="Dismiss notice"
                className="p-1 rounded-full text-[#667781] dark:text-[#8696A0] hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* In-chat Search Bar */}
        {searchOpen && (
          <div className="px-3 py-2 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 flex items-center gap-2 shrink-0">
            <Search className="w-4 h-4 text-[#1DAA61] dark:text-[#25D366] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search in conversation..."
              className="flex-1 bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              aria-label="Close search"
              className="p-1 text-[#54656F] dark:text-[#8696A0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Prom King / Queen of the Week Banner (Group: 2 winners King & Queen; 1-1 Direct: 1 winner) */}
        {!isOfficialSystemChat && (conversation.type === 'group' || conversation.type === 'direct') && (() => {
          const msLeft = (exp: number) => Math.max(1, Math.ceil((exp - Date.now()) / (24 * 60 * 60 * 1000)));
          const canPaySlot =
            conversation.type === 'group' ? !promKing || !promQueen : !promMonarch;
          const hasAnyWinner =
            conversation.type === 'group' ? Boolean(promKing || promQueen) : Boolean(promMonarch);

          return (
            <div className="px-3 py-2 bg-gradient-to-r from-amber-50 via-[#FFFBEB] to-yellow-50 dark:from-[#231D0E] dark:via-[#1E1A10] dark:to-[#241B0B] border-b border-amber-400/35 shrink-0">
              {!hasAnyWinner ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-full bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-sm flex items-center justify-center shadow-[0_0_12px_rgba(245,158,11,0.7)] shrink-0">
                      👑
                    </span>
                    <p className="text-[11.5px] font-bold text-amber-950 dark:text-amber-200 leading-tight">
                      No Prom King/Queen yet - Be the first to pay 5000/= and wear the crown 👑
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPromModal(true)}
                    className="px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-[#451A03] text-[11px] font-black shadow-[0_0_12px_rgba(245,158,11,0.65)] hover:brightness-105 shrink-0 cursor-pointer"
                  >
                    PAY 5000/=
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {conversation.type === 'group' ? (
                      <>
                        {promKing && (
                          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-gradient-to-r from-amber-300/35 to-yellow-400/30 border border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.35)]">
                            <Avatar name={promKing.winnerName} photoUrl={promKing.winnerPhotoUrl} size="xs" />
                            <span className="text-xs">👑</span>
                            <div className="leading-none">
                              <p className="text-[11px] font-black text-amber-950 dark:text-amber-200 truncate max-w-[110px]">
                                {promKing.winnerName}
                              </p>
                              <p className="text-[9.5px] font-bold text-amber-800 dark:text-amber-300">
                                Prom King of the Week · {msLeft(promKing.expiresAt)}d left
                              </p>
                            </div>
                          </div>
                        )}
                        {promQueen && (
                          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-gradient-to-r from-amber-300/35 to-yellow-400/30 border border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.35)]">
                            <Avatar name={promQueen.winnerName} photoUrl={promQueen.winnerPhotoUrl} size="xs" />
                            <span className="text-xs">👑</span>
                            <div className="leading-none">
                              <p className="text-[11px] font-black text-amber-950 dark:text-amber-200 truncate max-w-[110px]">
                                {promQueen.winnerName}
                              </p>
                              <p className="text-[9.5px] font-bold text-amber-800 dark:text-amber-300">
                                Prom Queen of the Week · {msLeft(promQueen.expiresAt)}d left
                              </p>
                            </div>
                          </div>
                        )}
                      </>
                    ) : promMonarch ? (
                      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-300/35 to-yellow-400/30 border border-amber-400/60 shadow-[0_0_12px_rgba(245,158,11,0.4)]">
                        <Avatar name={promMonarch.winnerName} photoUrl={promMonarch.winnerPhotoUrl} size="xs" />
                        <span className="text-sm">👑</span>
                        <div className="leading-none">
                          <p className="text-[11.5px] font-black text-amber-950 dark:text-amber-200">
                            {promMonarch.winnerName}
                          </p>
                          <p className="text-[9.5px] font-bold text-amber-800 dark:text-amber-300">
                            {promMonarch.role === 'queen' ? 'Prom Queen of the Week' : 'Prom King of the Week'} · {msLeft(promMonarch.expiresAt)}d left
                          </p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                  {canPaySlot && (
                    <button
                      type="button"
                      onClick={() => setShowPromModal(true)}
                      className="px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-[#451A03] text-[10.5px] font-black shadow-[0_0_10px_rgba(245,158,11,0.6)] hover:brightness-105 shrink-0 cursor-pointer"
                    >
                      {!promKing ? 'PAY 5000/= (King 👑)' : 'PAY 5000/= (Queen 👑)'}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Pinned Fan of the Week Leaderboard Banner for Groups */}
        {conversation.type === 'group' && (activeFanAward || currentWeekFanStats?.leader) && (
          <button
            type="button"
            onClick={() => setShowInfo(true)}
            className="w-full px-3.5 py-1.5 bg-[#F6F8FA] dark:bg-[#182229] border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2 text-left hover:bg-[#EFEFEF] dark:hover:bg-[#202C33] transition-colors shrink-0 cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-4 h-4 text-amber-500 shrink-0" />
              <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                {activeFanAward
                  ? `👑 FAN OF THE WEEK: ${activeFanAward.winnerName} (+500 UGX)`
                  : `🏆 Most Active: ${currentWeekFanStats?.leader?.displayName} (${currentWeekFanStats?.leader?.messageCount} msgs)`}
              </p>
            </div>
            <span className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] shrink-0">
              Leaderboard →
            </span>
          </button>
        )}

        {/* AI Chat Summary Card */}
        {(summaryLoading || chatSummary) && (
          <div className="px-3.5 py-2.5 bg-[#EEF8F2] dark:bg-[#15241E] border-b border-[#25D366]/20 flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#075E54] dark:text-[#25D366]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {summaryLoading ? 'Summarizing conversation...' : 'AI Chat Summary'}
              </div>
              {chatSummary && (
                <>
                  <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] leading-relaxed">
                    {chatSummary.summary}
                  </p>
                  {chatSummary.actionItems.length > 0 && (
                    <ul className="list-disc list-inside text-[11px] text-[#54656F] dark:text-[#AEBAC1] space-y-0.5 pt-0.5">
                      {chatSummary.actionItems.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setChatSummary(null)}
              aria-label="Dismiss summary"
              className="p-1 rounded-full text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Message Stream + Floating Moving Stickers Rail Wrapper */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          onClick={() => {
            if (longPressTriggeredRef.current) {
              longPressTriggeredRef.current = false;
              return;
            }
            if (contextMenuMsgId) setContextMenuMsgId(null);
            if (reactionPickerMsgId) setReactionPickerMsgId(null);
          }}
          className={`flex-1 overflow-y-auto wallpaper-${wallpaper} pl-[8px] pr-[58px] py-4 space-y-2`}
        >
          {!searchQuery && (
            <div className="space-y-2 pb-1">
              {visibleMessages.length === 0 && (
                <div className="flex justify-center">
                  <span className="text-[11px] font-semibold text-[#54656F] dark:text-[#AEBAC1] bg-white/90 dark:bg-[#182229]/95 px-3 py-1 rounded-lg shadow-xs">
                    {formatLongDate(conversation.createdAt || Date.now())}
                  </span>
                </div>
              )}

              <div className="flex justify-center">
                <span className="max-w-sm inline-flex items-start gap-1.5 text-[11.5px] leading-snug text-[#54656F] dark:text-[#FFD279] bg-[#FFF5C4]/95 dark:bg-[#182229]/95 px-3.5 py-2 rounded-xl shadow-xs text-center">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.
                  </span>
                </span>
              </div>

              {conversation.type === 'group' && (
                <div className="flex justify-center">
                  <span className="text-[11.5px] font-medium text-[#54656F] dark:text-[#AEBAC1] bg-white/90 dark:bg-[#182229]/95 px-3 py-1 rounded-lg shadow-xs">
                    {conversation.creatorId === currentUid || conversation.creatorId === 'local_me'
                      ? 'You created this group'
                      : matchedFootballTeam
                        ? `Welcome to ${conversation.title}`
                        : 'Created this group'}
                  </span>
                </div>
              )}
            </div>
          )}
          {visibleMessages.length === 0 ? (
            searchQuery ? (
              <div className="h-full flex items-center justify-center">
                <div className="max-w-xs text-center bg-white/90 dark:bg-[#202C33]/90 backdrop-blur-sm rounded-2xl px-5 py-4 shadow-sm">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No matching messages
                  </p>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-1">
                    Try another keyword.
                  </p>
                </div>
              </div>
            ) : conversation.type !== 'group' ? (
              <div className="h-full flex items-center justify-center">
                <div className="max-w-xs text-center bg-white/90 dark:bg-[#202C33]/90 backdrop-blur-sm rounded-2xl px-5 py-4 shadow-sm">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Start chatting with {conversation.title}
                  </p>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-1">
                    Messages, photos, and HD voice &amp; video calls sync instantly.
                  </p>
                </div>
              </div>
            ) : null
          ) : (
            messagesWithDates.map(({ msg, showDate, dateLabel }) => {
              const isMe = msg.senderId === currentUid;
              const isDeleted = Boolean(
                msg.deletedForEveryone || msg.text === 'This message was deleted'
              );
              const isSelected = selectedMsgIds.has(msg.id);
              const isStarred = !isDeleted && starredIdSet.has(msg.id);
              const myReaction = msg.reactions?.[currentUid] || '';
              const reactionGroups = (() => {
                if (isDeleted) return [];
                const counts = new Map<string, { emoji: string; count: number; reactedByMe: boolean }>();
                if (msg.reactions) {
                  for (const [uid, emoji] of Object.entries(msg.reactions)) {
                    if (!emoji) continue;
                    const existing = counts.get(emoji);
                    if (existing) {
                      existing.count += 1;
                      if (uid === currentUid) existing.reactedByMe = true;
                    } else {
                      counts.set(emoji, {
                        emoji,
                        count: 1,
                        reactedByMe: uid === currentUid,
                      });
                    }
                  }
                }
                return Array.from(counts.values());
              })();
              const pickerOpen = !isDeleted && reactionPickerMsgId === msg.id;
              const menuOpen = contextMenuMsgId === msg.id;

              const openForwardModal = (targetMsg: Message) => {
                setContextMenuMsgId(null);
                setReactionPickerMsgId(null);
                setSelectedMsgIds(new Set());
                setForwardMsg(targetMsg);
                setForwardSelectedIds(new Set());
                setForwardSearch('');
              };

              return (
                <div
                  key={msg.id}
                  className={`space-y-2 ${reactionGroups.length > 0 ? 'pb-3' : ''}`}
                >
                  {showDate && (
                    <div className="flex justify-center py-2">
                      <span className="text-[11px] font-semibold text-[#006B57] dark:text-[#D9FDD3] bg-[#E7FCE3]/95 dark:bg-[#182823]/95 border border-[#00A884]/15 px-3 py-1 rounded-lg shadow-xs">
                        {dateLabel}
                      </span>
                    </div>
                  )}

                  {unreadBanner && unreadBanner.firstUnreadMsgId === msg.id && (
                    <div className="flex justify-center py-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#053322] dark:text-[#D9FDD3] bg-[#D8FDD2] dark:bg-[#005C4B] border border-[#25D366]/30 px-3.5 py-1 rounded-full shadow-xs">
                        {unreadBanner.count} unread{' '}
                        {unreadBanner.count === 1 ? 'message' : 'messages'}
                      </span>
                    </div>
                  )}

                  <div
                    id={`msg-${msg.id}`}
                    className={`group relative flex items-end gap-1.5 rounded-xl transition-colors ${
                      isSelected || highlightedMsgId === msg.id
                        ? 'bg-[#25D366]/18 px-1.5 py-1 -mx-1.5'
                        : ''
                    } ${isMe ? 'justify-end' : 'justify-start'}`}
                  >
                    {swipeState?.msgId === msg.id && swipeState.dx > 10 && (
                      <div
                        style={{
                          opacity: Math.min(1, swipeState.dx / 42),
                          transform: `scale(${swipeState.dx >= 44 ? 1.05 : 0.94})`,
                        }}
                        className={`absolute left-1 top-1/2 -translate-y-1/2 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shadow-sm pointer-events-none transition-colors ${
                          swipeState.dx >= 44
                            ? 'bg-[#25D366] text-[#053322]'
                            : 'bg-white/95 dark:bg-[#233138] text-[#111B21] dark:text-[#E9EDEF]'
                        }`}
                      >
                        <Reply className="w-3.5 h-3.5" />
                        <span>Reply</span>
                      </div>
                    )}

                    {pickerOpen && (
                      <div
                        role="toolbar"
                        aria-label="Choose emoji reaction"
                        className={`absolute -top-11 z-20 flex items-center gap-0.5 px-2 py-1 rounded-full bg-white dark:bg-[#233138] shadow-lg border border-black/10 dark:border-white/10 ${
                          isMe ? 'right-0' : 'left-0'
                        }`}
                      >
                        {REACTION_EMOJIS.map((em) => {
                          const selected = myReaction === em;
                          return (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                setReactionPickerMsgId(null);
                                handleMessageReaction(msg.id, em);
                              }}
                              aria-label={`React with ${em}`}
                              className={`w-8 h-8 rounded-full text-lg flex items-center justify-center transition-transform hover:scale-125 cursor-pointer ${
                                selected ? 'bg-[#D9FDD3] dark:bg-[#005C4B] scale-110' : ''
                              }`}
                            >
                              {em}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setReactionPickerMsgId(null)}
                          aria-label="Close reaction picker"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10 ml-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {menuOpen && (
                      <div
                        role="menu"
                        aria-label="Message actions"
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute top-8 z-30 min-w-[186px] py-1.5 rounded-xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10 ${
                          isMe ? 'right-0' : 'left-0'
                        }`}
                      >
                        {!isDeleted && (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => handleStartReply(msg)}
                              className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                            >
                              <Reply className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                              Reply
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => void handleCopyMessage(msg)}
                              className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                            >
                              <Copy className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                              Copy
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setContextMenuMsgId(null);
                                setReactionPickerMsgId(msg.id);
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                            >
                              <SmilePlus className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                              React
                            </button>
                            {onForwardMessage && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => openForwardModal(msg)}
                                className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                              >
                                <Forward className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                                Forward
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setContextMenuMsgId(null);
                                setSelectedMsgIds(new Set());
                                onToggleStar(msg, conversation.title);
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  isStarred
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-[#54656F] dark:text-[#AEBAC1]'
                                }`}
                              />
                              {isStarred ? 'Unstar' : 'Star'}
                            </button>
                            <div className="my-1 border-t border-black/6 dark:border-white/10" />
                          </>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setContextMenuMsgId(null);
                            setDeleteConfirm({ msgs: [msg], mode: 'me' });
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          Delete for Me
                        </button>
                        {isMe && !isDeleted && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setContextMenuMsgId(null);
                              setDeleteConfirm({ msgs: [msg], mode: 'everyone' });
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            Delete for Everyone
                          </button>
                        )}
                      </div>
                    )}

                    {isMe && !isDeleted && (
                      <div
                        className={`${
                          pickerOpen || menuOpen
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        } flex items-center gap-0.5 transition-opacity pb-1`}
                      >
                        <button
                          type="button"
                          onClick={() => handleStartReply(msg)}
                          title="Reply"
                          aria-label="Reply"
                          className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-[#00A884] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setContextMenuMsgId(null);
                            setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id));
                          }}
                          title="React to message"
                          aria-label="React to message"
                          className={`p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                            myReaction
                              ? 'text-[#00A884] opacity-100'
                              : 'text-[#54656F] dark:text-[#8696A0]'
                          }`}
                        >
                          <SmilePlus className="w-3.5 h-3.5" />
                        </button>
                        {onForwardMessage && (
                          <button
                            type="button"
                            onClick={() => openForwardModal(msg)}
                            title="Forward message"
                            aria-label="Forward message"
                            className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-[#00A884] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Forward className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleStar(msg, conversation.title)}
                          title={isStarred ? 'Unstar message' : 'Star message'}
                          aria-label={isStarred ? 'Unstar message' : 'Star message'}
                          className={`p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                            isStarred ? 'text-amber-500 opacity-100' : 'text-[#54656F] dark:text-[#8696A0]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setContextMenuMsgId(null);
                            setSelectedMsgIds(new Set([msg.id]));
                            setDeleteConfirm({ msgs: [msg], mode: 'choose' });
                          }}
                          title="Delete message"
                          aria-label="Delete message"
                          className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {conversation.type === 'group' && !isMe && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const mem = members.find((m) => m.uid === msg.senderId);
                          const prof = peerProfiles[msg.senderId];
                          openGroupMemberProfile(
                            msg.senderId,
                            msg.senderName || prof?.displayName || mem?.displayName || 'Fan Member',
                            prof?.photoUrl || mem?.photoUrl || '',
                            msg
                          );
                        }}
                        aria-label={`View ${msg.senderName} profile`}
                        title={`Tap to view ${msg.senderName}`}
                        className="self-start mt-0.5 rounded-full shrink-0 hover:opacity-85 active:scale-95 transition-transform cursor-pointer"
                      >
                        <Avatar
                          name={msg.senderName}
                          photoUrl={
                            peerProfiles[msg.senderId]?.photoUrl ||
                            members.find((m) => m.uid === msg.senderId)?.photoUrl
                          }
                          isOnline={isProfileOnline(peerProfiles[msg.senderId])}
                          size="xs"
                        />
                      </button>
                    )}

                    {(() => {
                      const isVoiceBubble = msg.type === 'audio' && !isDeleted;
                      const decodedNewSticker = !isDeleted ? decodeStickerToken(msg.text) : null;
                      const isStickerMsg =
                        !isDeleted && (msg.text.startsWith(STICKER_TAG) || Boolean(decodedNewSticker));
                      const isGifMsg = !isDeleted && msg.text.startsWith(GIF_TAG);
                      const isDocMsg = !isDeleted && msg.text.startsWith(DOC_TAG);
                      const isVideoMsg = !isDeleted && msg.text.startsWith(VIDEO_TAG);

                      const isCloudConv = !conversation.id.startsWith('conv_');
                      const hasPeerMembers = members.some((m) => m.uid !== currentUid);
                      const ageMs = Date.now() - msg.createdAt;
                      const isReadByPeer =
                        isCloudConv || hasPeerMembers
                          ? readReceipts && latestPeerReadAt >= msg.createdAt
                          : readReceipts;
                      const readStatus: 'sent' | 'delivered' | 'read' = isReadByPeer
                        ? 'read'
                        : ageMs < 1200
                          ? 'sent'
                          : 'delivered';

                      const senderAvatarPhoto = isMe
                        ? ''
                        : peerProfiles[msg.senderId]?.photoUrl ||
                          members.find((m) => m.uid === msg.senderId)?.photoUrl ||
                          visiblePhoto;

                      return (
                    <div
                      onPointerDown={(e) => handleBubblePointerDown(e, msg, isDeleted)}
                      onPointerMove={(e) => handleBubblePointerMove(e, msg)}
                      onPointerUp={(e) => handleBubblePointerEnd(e, msg)}
                      onPointerCancel={(e) => handleBubblePointerEnd(e, msg)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setReactionPickerMsgId(null);
                        setSelectedMsgIds((prev) => {
                          const next = new Set(prev);
                          next.add(msg.id);
                          return next;
                        });
                        setContextMenuMsgId((prev) => (prev === msg.id ? null : msg.id));
                      }}
                      onClick={(e) => {
                        if (longPressTriggeredRef.current) {
                          e.stopPropagation();
                          longPressTriggeredRef.current = false;
                        } else if (isSelectingMessages) {
                          e.stopPropagation();
                          setContextMenuMsgId(null);
                          setSelectedMsgIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(msg.id)) {
                              next.delete(msg.id);
                            } else {
                              next.add(msg.id);
                            }
                            return next;
                          });
                        }
                      }}
                      style={{
                        touchAction: 'pan-y',
                        transform:
                          swipeState?.msgId === msg.id
                            ? `translateX(${swipeState.dx}px)`
                            : 'translateX(0px)',
                        transition:
                          swipeState?.msgId === msg.id
                            ? 'none'
                            : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                      className={`relative select-none sm:select-text ${
                        isVoiceBubble
                          ? `w-[68%] min-w-[180px] rounded-[12px] px-3 py-2 text-white shadow-xs ${
                              isMe ? 'bg-[#005C4B]' : 'bg-[#202C33]'
                            }`
                          : isStickerMsg
                            ? 'max-w-[75%] rounded-2xl p-1.5 bg-transparent'
                            : `max-w-[80%] sm:max-w-[66%] rounded-2xl px-3.5 py-2 shadow-xs ${
                                isMe
                                  ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] border border-[#BCEAC4] dark:border-[#25D366]/15 rounded-tr-xs'
                                  : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] border border-black/5 dark:border-white/5 rounded-tl-xs'
                              }`
                      } ${
                        isSelected
                          ? 'ring-2 ring-blue-500'
                          : highlightedMsgId === msg.id
                            ? 'ring-2 ring-[#25D366]'
                            : ''
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute -top-2 -left-2 z-20 w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center shadow-sm">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReactionPickerMsgId(null);
                          setSelectedMsgIds(new Set([msg.id]));
                          setContextMenuMsgId((prev) => (prev === msg.id ? null : msg.id));
                        }}
                        aria-label="Message menu"
                        title="Message menu"
                        className={`absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center transition-opacity cursor-pointer ${
                          menuOpen || isSelected
                            ? 'opacity-100 bg-black/15 dark:bg-white/15'
                            : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-black/10 dark:bg-white/10'
                        }`}
                      >
                        <ChevronDown className="w-3.5 h-3.5 text-[#54656F] dark:text-[#AEBAC1]" />
                      </button>

                      {!isDeleted && msg.forwarded && (
                        <p className="inline-flex items-center gap-1 text-[11px] italic text-[#54656F] dark:text-[#AEBAC1] mb-0.5 pr-5">
                          <Forward className="w-3 h-3" />
                          Forwarded
                        </p>
                      )}

                      {isMe && !isDeleted && !isStickerMsg && (isGuest || promCrownForUid(currentUid)) && (
                        <div className="flex items-center gap-1.5 mb-0.5 pr-5">
                          <span className="text-[11px] font-bold text-[#008069] dark:text-[#25D366] truncate">
                            {userDisplayName || msg.senderName}
                          </span>
                          {promCrownForUid(currentUid) && (
                            <span className="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-[#451A03] text-[9px] font-black shadow-[0_0_8px_rgba(245,158,11,0.75)] shrink-0">
                              👑 {promCrownForUid(currentUid)?.role === 'queen' ? 'Prom Queen' : 'Prom King'}
                            </span>
                          )}
                          {isGuest && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/25 text-[9px] font-bold uppercase tracking-wide shrink-0">
                              Guest
                            </span>
                          )}
                        </div>
                      )}

                      {conversation.type === 'group' && !isMe && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const mem = members.find((m) => m.uid === msg.senderId);
                            const prof = peerProfiles[msg.senderId];
                            openGroupMemberProfile(
                              msg.senderId,
                              msg.senderName || prof?.displayName || mem?.displayName || 'Fan Member',
                              prof?.photoUrl || mem?.photoUrl || '',
                              msg
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 text-left text-xs font-bold mb-0.5 pr-5 hover:underline cursor-pointer ${
                            goldMapByUid[msg.senderId] || promCrownForUid(msg.senderId)
                              ? 'text-amber-600 dark:text-amber-400'
                              : getSenderColorStyle(msg.senderId, msg.senderName).textClass
                          }`}
                        >
                          <span>{msg.senderName}</span>
                          {promCrownForUid(msg.senderId) && (
                            <span className="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-[#451A03] text-[9px] font-black shadow-[0_0_8px_rgba(245,158,11,0.75)] shrink-0">
                              👑 {promCrownForUid(msg.senderId)?.role === 'queen' ? 'Prom Queen' : 'Prom King'}
                            </span>
                          )}
                          {goldMapByUid[msg.senderId] && !promCrownForUid(msg.senderId) && (
                            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          {msg.senderId.startsWith('guest_') && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/25 text-[9px] font-bold uppercase tracking-wide shrink-0">
                              Guest
                            </span>
                          )}
                        </button>
                      )}

                      {!isDeleted && msg.replyToText && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollToQuotedMessage(msg.replyToId);
                          }}
                          className="w-full mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/[0.08] dark:bg-black/25 border border-black/[0.06] dark:border-white/10 text-left hover:bg-black/[0.12] dark:hover:bg-black/35 transition-colors cursor-pointer"
                        >
                          <p
                            className={`text-[11px] font-bold truncate ${
                              msg.replyToSender === 'You'
                                ? 'text-[#008069] dark:text-[#25D366]'
                                : getSenderColorStyle(undefined, msg.replyToSender).textClass
                            }`}
                          >
                            {msg.replyToSender || 'Reply'}
                          </p>
                          <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] line-clamp-2">
                            {msg.replyToText}
                          </p>
                        </button>
                      )}

                      {isDeleted ? (
                        <p className="inline-flex items-center gap-1.5 text-[14px] italic text-[#667781] dark:text-[#8696A0] pr-5 py-0.5">
                          <Ban className="w-3.5 h-3.5 shrink-0" />
                          <span>This message was deleted</span>
                        </p>
                      ) : isVoiceBubble ? (
                        <WhatsAppVoiceBubble
                          msg={msg}
                          isMe={isMe}
                          senderName={isMe ? 'You' : msg.senderName || conversation.title}
                          senderPhotoUrl={senderAvatarPhoto}
                          timeLabel={formatMessageTime(msg.createdAt)}
                          readStatus={readStatus}
                        />
                      ) : isStickerMsg ? (() => {
                        const legacyParts = msg.text.startsWith(STICKER_TAG)
                          ? msg.text.slice(STICKER_TAG.length).split('|')
                          : [];
                        const label = decodedNewSticker?.label || legacyParts[1] || 'Sticker';
                        const motion = decodedNewSticker?.motion || legacyParts[2] || 'float';
                        return (
                          <div className="flex flex-col items-center">
                            <img
                              src={msg.mediaUrl}
                              alt={label}
                              referrerPolicy="no-referrer"
                              className={`w-28 h-28 object-contain drop-shadow-md ${getStickerMotionClass(motion)}`}
                            />
                          </div>
                        );
                      })() : isGifMsg ? (() => {
                        const gifTitle = msg.text.slice(GIF_TAG.length) || 'GIF';
                        return (
                          <div className="space-y-1">
                            <div className="relative rounded-xl overflow-hidden bg-black/10 dark:bg-black/30 p-3 flex flex-col items-center justify-center min-w-[160px]">
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-bold">
                                GIF
                              </span>
                              <img
                                src={msg.mediaUrl}
                                alt={gifTitle}
                                referrerPolicy="no-referrer"
                                className="w-28 h-28 object-contain animate-sticker-bounce"
                              />
                            </div>
                            <p className="text-xs font-medium opacity-80">{gifTitle}</p>
                          </div>
                        );
                      })() : isDocMsg ? (() => {
                        const [fileName = 'Document', sizeLabel = ''] = msg.text
                          .slice(DOC_TAG.length)
                          .split('|');
                        const downloadHref =
                          msg.mediaUrl || videoPreviewCache.get(`${fileName}|${sizeLabel}`) || '';
                        return (
                          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-black/5 dark:bg-black/25 min-w-[200px]">
                            <div className="w-10 h-10 rounded-xl bg-[#008069] text-white flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold truncate">{fileName}</p>
                              <p className="text-[11px] opacity-70">{sizeLabel || 'Document'}</p>
                            </div>
                            {downloadHref && (
                              <a
                                href={downloadHref}
                                download={fileName}
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Download ${fileName}`}
                                className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center hover:bg-black/20 shrink-0"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        );
                      })() : isVideoMsg ? (() => {
                        const [fileName = 'Video.mp4', sizeLabel = ''] = msg.text
                          .slice(VIDEO_TAG.length)
                          .split('|');
                        const videoSrc =
                          msg.mediaUrl || videoPreviewCache.get(`${fileName}|${sizeLabel}`) || '';
                        return (
                          <div className="space-y-1.5 min-w-[210px]">
                            {videoSrc ? (
                              <video
                                controls
                                src={videoSrc}
                                className="max-h-64 w-full rounded-xl bg-black"
                              />
                            ) : (
                              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-black/10 dark:bg-black/25">
                                <Film className="w-5 h-5 shrink-0" />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{fileName}</p>
                                  <p className="text-[11px] opacity-70">{sizeLabel || 'Video'}</p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })() : (
                        <>
                          {msg.type === 'image' && msg.mediaUrl && (
                            <button
                              type="button"
                              onClick={() => onOpenPhoto(msg.mediaUrl, msg.text)}
                              className="block mb-1.5 rounded-lg overflow-hidden cursor-pointer focus:outline-none"
                            >
                              <img
                                src={msg.mediaUrl}
                                alt={msg.text || 'Shared photo'}
                                referrerPolicy="no-referrer"
                                className="max-h-72 w-full object-cover rounded-lg"
                              />
                            </button>
                          )}

                          {msg.type === 'call' ? (
                            <button
                              type="button"
                              onClick={() =>
                                onStartCall(msg.callType === 'video' ? 'video' : 'audio')
                              }
                              className="flex items-center gap-3 py-1 pr-2 text-left cursor-pointer"
                            >
                              <div className="w-9 h-9 rounded-full bg-[#00A884]/15 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0">
                                {msg.callType === 'video' ? (
                                  <Video className="w-4 h-4" />
                                ) : (
                                  <Phone className="w-4 h-4" />
                                )}
                              </div>
                              <div>
                                <p className="text-sm font-medium">
                                  {msg.callType === 'video' ? 'Video call' : 'Voice call'}
                                </p>
                                <p className="text-xs text-[#54656F] dark:text-[#8696A0] tabular-nums">
                                  {msg.callDurationSec > 0
                                    ? formatCallDuration(msg.callDurationSec)
                                    : 'Tap to call back'}
                                </p>
                              </div>
                            </button>
                          ) : msg.text.startsWith('🤖 Mirex AI') ? (
                            <div className="space-y-1 pr-4">
                              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#075E54] dark:text-[#25D366]">
                                <span className="w-4 h-4 rounded-full bg-gradient-to-tr from-[#25D366] via-[#00A884] to-[#2563EB] flex items-center justify-center">
                                  <Sparkles className="w-2.5 h-2.5 text-white" />
                                </span>
                                <span>Mirex AI</span>
                                <BadgeCheck className="w-3.5 h-3.5 text-[#1DAA61] dark:text-[#25D366]" />
                              </div>
                              <p className="text-[14.5px] leading-relaxed whitespace-pre-wrap break-words">
                                {msg.text.replace(/^🤖 Mirex AI(?:\s*\(First Responder\))?:\s*\n?/, '')}
                              </p>
                            </div>
                          ) : (
                            msg.text && (
                              <p className="text-[14.5px] leading-relaxed whitespace-pre-wrap break-words pr-4">
                                {msg.text}
                              </p>
                            )
                          )}
                        </>
                      )}

                      {!isVoiceBubble && (
                      <div
                        className={`flex items-center justify-end gap-1 mt-1 -mb-0.5 ${
                          isStickerMsg
                            ? 'bg-black/50 text-white px-2 py-0.5 rounded-full w-fit ml-auto mt-0.5'
                            : ''
                        }`}
                      >
                        {isStarred && (
                          <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                        )}
                        <span
                          className={`text-[10.5px] tabular-nums ${
                            isStickerMsg ? 'text-white/90' : 'text-[#667781] dark:text-[#8696A0]'
                          }`}
                        >
                          {formatMessageTime(msg.createdAt)}
                        </span>
                        {isMe &&
                          (readStatus === 'read' ? (
                            <span title="Read" className="inline-flex items-center">
                              <CheckCheck
                                aria-label="Read"
                                className="w-3.5 h-3.5 text-[#53BDEB]"
                              />
                            </span>
                          ) : readStatus === 'sent' ? (
                            <span title="Sent" className="inline-flex items-center">
                              <Check
                                aria-label="Sent"
                                className={`w-3.5 h-3.5 ${
                                  isStickerMsg ? 'text-white/80' : 'text-[#667781] dark:text-[#8696A0]'
                                }`}
                              />
                            </span>
                          ) : (
                            <span title="Delivered" className="inline-flex items-center">
                              <CheckCheck
                                aria-label="Delivered"
                                className={`w-3.5 h-3.5 ${
                                  isStickerMsg ? 'text-white/80' : 'text-[#667781] dark:text-[#8696A0]'
                                }`}
                              />
                            </span>
                          ))}
                      </div>
                      )}

                      {reactionGroups.length > 0 && (
                        <div
                          className={`flex flex-wrap items-center gap-1 mt-1.5 -mb-5 ${
                            isMe ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {reactionGroups.map((rg) => (
                            <button
                              key={rg.emoji}
                              type="button"
                              onClick={() => handleMessageReaction(msg.id, rg.emoji)}
                              aria-label={`Reaction ${rg.emoji} (${rg.count})`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs shadow-xs border transition-transform active:scale-95 cursor-pointer ${
                                rg.reactedByMe
                                  ? 'bg-[#D9FDD3] dark:bg-[#005C4B] border-[#00A884]/50 text-[#111B21] dark:text-[#E9EDEF] font-semibold'
                                  : 'bg-white dark:bg-[#202C33] border-black/10 dark:border-white/10 text-[#111B21] dark:text-[#E9EDEF]'
                              }`}
                            >
                              <span>{rg.emoji}</span>
                              {rg.count > 1 && (
                                <span className="text-[11px] tabular-nums text-[#54656F] dark:text-[#AEBAC1]">
                                  {rg.count}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                      );
                    })()}
                    {!isMe && !isDeleted && (
                      <div
                        className={`${
                          pickerOpen || menuOpen
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        } flex items-center gap-0.5 transition-opacity pb-1`}
                      >
                        <button
                          type="button"
                          onClick={() => handleStartReply(msg)}
                          title="Reply"
                          aria-label="Reply"
                          className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-[#00A884] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setContextMenuMsgId(null);
                            setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id));
                          }}
                          title="React to message"
                          aria-label="React to message"
                          className={`p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                            myReaction
                              ? 'text-[#00A884] opacity-100'
                              : 'text-[#54656F] dark:text-[#8696A0]'
                          }`}
                        >
                          <SmilePlus className="w-3.5 h-3.5" />
                        </button>
                        {onForwardMessage && (
                          <button
                            type="button"
                            onClick={() => openForwardModal(msg)}
                            title="Forward message"
                            aria-label="Forward message"
                            className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-[#00A884] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Forward className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleStar(msg, conversation.title)}
                          title={isStarred ? 'Unstar message' : 'Star message'}
                          aria-label={isStarred ? 'Unstar message' : 'Star message'}
                          className={`p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                            isStarred ? 'text-amber-500 opacity-100' : 'text-[#54656F] dark:text-[#8696A0]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-500' : ''}`} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {typingUsers.length > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="flex justify-start"
            >
              <div className="bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-xl rounded-tl-xs px-3.5 py-2.5 shadow-xs inline-flex items-center gap-2.5">
                {conversation.type === 'group' && (
                  <span className="text-xs font-semibold text-[#008069] dark:text-[#53BDEB]">
                    {typingUsers[0].displayName}
                  </span>
                )}
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00A884] animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00A884] animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00A884] animate-bounce [animation-delay:300ms]" />
                </span>
                <span className="text-xs font-medium text-[#00A884]">
                  typing...
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Single Floating Moving Stickers Rail (Right Side Only, Auto-Hides when Keyboard/Input Focused) */}
        {!isOfficialSystemChat && !isBlocked && (
          isKeyboardOpen && !railForcedVisible ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setRailForcedVisible(true)}
              aria-label="Show animated stickers"
              title="Stickers"
              className="absolute right-[4px] top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center shadow-lg border border-white/15 hover:scale-105 cursor-pointer"
            >
              <StickerIcon className="w-4 h-4 text-[#25D366]" />
            </button>
          ) : (
            <aside
              aria-label="Animated stickers rail"
              className="absolute right-[4px] top-1/2 -translate-y-1/2 z-20 w-[48px] h-[220px] rounded-full bg-black/60 backdrop-blur-md flex flex-col items-center justify-between py-1.5 shadow-xl border border-white/15"
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  setRailOffset((prev) =>
                    allRailStickers.length > 0
                      ? (prev - 4 + allRailStickers.length) % allRailStickers.length
                      : 0
                  )
                }
                aria-label="Previous stickers"
                className="w-7 h-5 flex items-center justify-center text-white/80 hover:text-white cursor-pointer shrink-0"
              >
                <ChevronUp className="w-4 h-4" />
              </button>

              <div className="flex flex-col items-center justify-center gap-1 flex-1 min-h-0">
                {railVisibleStickers.map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={() => {
                      if (stickerLongPressRef.current !== null) {
                        window.clearTimeout(stickerLongPressRef.current);
                      }
                      stickerLongPressTriggeredRef.current = false;
                      stickerLongPressRef.current = window.setTimeout(() => {
                        stickerLongPressTriggeredRef.current = true;
                        setPreviewSticker(stk);
                      }, 420);
                    }}
                    onPointerUp={() => {
                      if (stickerLongPressRef.current !== null) {
                        window.clearTimeout(stickerLongPressRef.current);
                        stickerLongPressRef.current = null;
                      }
                    }}
                    onPointerLeave={() => {
                      if (stickerLongPressRef.current !== null) {
                        window.clearTimeout(stickerLongPressRef.current);
                        stickerLongPressRef.current = null;
                      }
                    }}
                    onClick={() => {
                      if (stickerLongPressTriggeredRef.current) {
                        stickerLongPressTriggeredRef.current = false;
                        return;
                      }
                      void handleSendAnimatedSticker(stk);
                    }}
                    title={`Tap to send ${stk.label} · Hold to preview`}
                    aria-label={`Send ${stk.label} sticker`}
                    className={`w-[36px] h-[36px] rounded-full flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                      poppingStickerId === stk.id ? 'animate-sticker-pop' : ''
                    }`}
                  >
                    <img
                      src={stk.url}
                      alt={stk.label}
                      referrerPolicy="no-referrer"
                      className={`w-[36px] h-[36px] object-contain ${getStickerMotionClass(
                        stk.motion
                      )}`}
                    />
                  </button>
                ))}
              </div>

              <div className="flex flex-col items-center gap-1 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    setRailOffset((prev) =>
                      allRailStickers.length > 0 ? (prev + 4) % allRailStickers.length : 0
                    )
                  }
                  aria-label="Next stickers"
                  className="w-7 h-4 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setShowStickerStore(true)}
                  aria-label="Open Sticker Store"
                  title="Sticker Store (7 packs)"
                  className="w-[28px] h-[28px] rounded-full bg-[#25D366] text-[#053322] font-bold flex items-center justify-center shadow-sm hover:brightness-105 cursor-pointer"
                >
                  <span className="text-base leading-none">+</span>
                </button>
              </div>
            </aside>
          )
        )}
        </div>

        {/* Sticker Picker Overlay (Packs, Search, Favorites, Store +, Photo-to-Sticker) */}
        <StickerPickerOverlay
          isOpen={showStickerPicker && !isBlocked}
          onClose={() => setShowStickerPicker(false)}
          onNotify={onNotify}
          onSelectSticker={(sticker) => {
            setShowStickerPicker(false);
            const activeReply = replyingToMsg;
            setReplyingToMsg(null);
            playSoftTone('send');
            void onSendMessage(conversation.id, {
              type: 'image',
              mediaUrl: sticker.url,
              text: encodeStickerToken(sticker),
              ...(activeReply
                ? {
                    replyToId: activeReply.id,
                    replyToSender:
                      activeReply.senderId === currentUid ? 'You' : activeReply.senderName,
                    replyToText: getMessageSnippet(activeReply),
                  }
                : {}),
            });
          }}
        />

        {/* Emoji / Stickers / GIFs Tray */}
        {showEmojis && !isBlocked && (
          <div className="bg-[#F0F2F5] dark:bg-[#182622] border-t border-black/8 dark:border-white/10 shrink-0">
            <div className="flex items-center gap-1 px-3 pt-2 pb-1 border-b border-black/5 dark:border-white/5">
              {(
                [
                  ['emoji', 'Emoji'],
                  ['stickers', 'Stickers'],
                  ['gifs', 'GIFs'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setComposerTrayTab(tabKey)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    composerTrayTab === tabKey
                      ? 'bg-[#25D366] text-[#053322]'
                      : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowStickerStore(true)}
                className="ml-auto text-[11px] font-bold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
              >
                Sticker Store
              </button>
            </div>

            {composerTrayTab === 'emoji' ? (
              <div className="px-4 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      const nextVal = draftText + em;
                      onDraftChange(conversation.id, nextVal);
                      emitTyping(nextVal.trim().length > 0);
                    }}
                    className="w-9 h-9 rounded-full hover:bg-[#D9FDD3] dark:hover:bg-[#005C4B]/50 text-xl flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            ) : composerTrayTab === 'stickers' ? (
              <div className="px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {allRailStickers.slice(0, 16).map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => void handleSendAnimatedSticker(stk)}
                    title={stk.label}
                    className="w-12 h-12 rounded-xl bg-white/70 dark:bg-[#202C33] p-1 flex items-center justify-center shrink-0 hover:scale-105 cursor-pointer"
                  >
                    <img
                      src={stk.url}
                      alt={stk.label}
                      referrerPolicy="no-referrer"
                      className={`w-9 h-9 object-contain ${getStickerMotionClass(stk.motion)}`}
                    />
                  </button>
                ))}
              </div>
            ) : (
              <div className="px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {CURATED_GIFS.map((gif) => (
                  <button
                    key={gif.id}
                    type="button"
                    onClick={() => void handleSendGif(gif)}
                    className="w-20 rounded-xl bg-white dark:bg-[#202C33] p-1.5 flex flex-col items-center gap-1 shrink-0 hover:ring-2 hover:ring-[#25D366] cursor-pointer"
                  >
                    <img
                      src={gif.url}
                      alt={gif.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-contain animate-sticker-bounce"
                    />
                    <span className="text-[10px] font-medium text-[#111B21] dark:text-[#E9EDEF] truncate w-full text-center">
                      {gif.title}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Attachment Popup Menu (Document, Camera, Gallery, Location, Contact, Poll, Live Scores) */}
        {showAttachMenu && !isBlocked && (
          <div className="px-4 py-3 bg-white dark:bg-[#202C33] border-t border-black/8 dark:border-white/10 grid grid-cols-4 sm:grid-cols-7 gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                docInputRef.current?.click();
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#5F66CD] text-white flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Document</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                cameraInputRef.current?.click();
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#E91E63] text-white flex items-center justify-center">
                <Camera className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Camera</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                fileInputRef.current?.click();
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#7C4DFF] text-white flex items-center justify-center">
                <ImageIcon className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Gallery</span>
            </button>
            <button
              type="button"
              onClick={handleShareLocation}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#25D366] text-white flex items-center justify-center">
                <MapPin className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Location</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                setShowContactShareModal(true);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#027EB5] text-white flex items-center justify-center">
                <ContactIcon className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Contact</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                setShowPollModal(true);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#E67E22] text-white flex items-center justify-center">
                <BarChart2 className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Poll</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                setShowLiveScoresModal(true);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#00A884] text-white flex items-center justify-center">
                <Trophy className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">Live Scores</span>
            </button>
          </div>
        )}

        {/* @Mirex AI Mention Picker when typing @ */}
        {!isOfficialSystemChat &&
          /(?:^|\s)@(?:m(?:i(?:r(?:e(?:x(?:\s+a?i?)?)?)?)?)?|a(?:i)?)?$/i.test(draftText) && (
            <div className="px-3 py-2 bg-white dark:bg-[#1B272E] border-t border-black/8 dark:border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const replaced = draftText.replace(
                    /(?:^|\s)@([a-zA-Z0-9_ ]*)$/,
                    (match) => (match.startsWith(' ') ? ' @Mirex AI ' : '@Mirex AI ')
                  );
                  onDraftChange(conversation.id, replaced);
                }}
                className="w-full flex items-center gap-3 px-2.5 py-1.5 rounded-xl hover:bg-[#EEF8F2] dark:hover:bg-[#14221D] text-left cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#25D366] via-[#00A884] to-[#2563EB] p-[2px] shrink-0">
                  <div className="w-full h-full rounded-full bg-white dark:bg-[#111B21] flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5 text-[#1DAA61]" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                      Mirex AI
                    </span>
                    <BadgeCheck className="w-3.5 h-3.5 text-[#1DAA61] dark:text-[#25D366]" />
                  </div>
                  <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                    Tap to mention @Mirex AI — instant first responder inside this chat
                  </p>
                </div>
              </button>
            </div>
          )}

        {/* In-Chat Mirex AI Assist Tray (Smart Replies, Polish/Translate, Ask AI) */}
        {showAiAssist && !isOfficialSystemChat && (
          <div className="px-3 py-2.5 bg-[#F4FBF7] dark:bg-[#14221D] border-t border-[#25D366]/20 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#075E54] dark:text-[#25D366]">
                <Sparkles className="w-3.5 h-3.5" />
                Mirex AI Assist {aiLoading ? '· Working...' : ''}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void fetchSmartReplies()}
                  className="text-[11px] font-semibold text-[#1DAA61] dark:text-[#25D366] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  Refresh replies
                </button>
                {onOpenMirexAI && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAiAssist(false);
                      onOpenMirexAI(draftText.trim() || undefined);
                    }}
                    className="px-2 py-0.5 rounded-md bg-[#25D366]/15 text-[11px] font-semibold text-[#075E54] dark:text-[#D9FDD3] hover:bg-[#25D366]/25 cursor-pointer"
                  >
                    Full AI Chat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAiAssist(false)}
                  aria-label="Close AI Assist"
                  className="p-0.5 text-[#54656F] dark:text-[#8696A0] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {aiError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-300 bg-rose-500/10 px-2.5 py-1.5 rounded-lg">
                {aiError}
              </p>
            )}

            {/* Rewrite / Translate chips when user has typed a draft */}
            {draftText.trim() && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <span className="text-[11px] font-semibold text-[#54656F] dark:text-[#8696A0] shrink-0">
                  Draft:
                </span>
                {(
                  [
                    ['polish', 'Fix & Polish'],
                    ['friendly', 'Friendly'],
                    ['professional', 'Formal'],
                    ['shorter', 'Shorter'],
                    ['translate_en', 'English'],
                    ['translate_fr', 'French'],
                    ['translate_es', 'Spanish'],
                    ['translate_sw', 'Swahili'],
                  ] as const
                ).map(([action, label]) => (
                  <button
                    key={action}
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void rewriteDraftWithAi(action)}
                    className="px-2.5 py-1 rounded-full bg-white dark:bg-[#202C33] border border-[#25D366]/25 text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] disabled:opacity-45 shrink-0 cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Smart Reply Chips */}
            {aiReplies.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-semibold text-[#54656F] dark:text-[#8696A0] shrink-0">
                  Replies:
                </span>
                {aiReplies.map((replyText) => (
                  <button
                    key={replyText}
                    type="button"
                    onClick={() => {
                      onDraftChange(conversation.id, replyText);
                      emitTyping(true);
                    }}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-[#202C33] border border-black/10 dark:border-white/10 text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] shrink-0 cursor-pointer"
                  >
                    {replyText}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Quoted Reply Banner (WhatsApp-style small grey box above typing box) */}
        {replyingToMsg && !isOfficialSystemChat && (
          <div className="px-3 pt-2 pb-1 bg-[#F0F2F5] dark:bg-[#0B141A] border-t border-black/8 dark:border-white/10 shrink-0">
            <div className="rounded-xl bg-[#E4E6EB] dark:bg-[#202C33] px-3 py-2 flex items-center justify-between gap-2.5 border border-black/[0.06] dark:border-white/10">
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-bold truncate ${
                    replyingToMsg.senderId === currentUid
                      ? 'text-[#008069] dark:text-[#25D366]'
                      : getSenderColorStyle(replyingToMsg.senderId, replyingToMsg.senderName)
                          .textClass
                  }`}
                >
                  Replying to{' '}
                  {replyingToMsg.senderId === currentUid ? 'You' : replyingToMsg.senderName}
                </p>
                <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate mt-0.5">
                  {getMessageSnippet(replyingToMsg)}
                </p>
              </div>
              {replyingToMsg.type === 'image' && replyingToMsg.mediaUrl && (
                <img
                  src={replyingToMsg.mediaUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover shrink-0"
                />
              )}
              <button
                type="button"
                onClick={() => setReplyingToMsg(null)}
                aria-label="Cancel reply"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Composer, Blocked Banner, or Official Verification System Footer */}
        {isOfficialSystemChat ? (
          <div className="px-4 py-3 bg-[#F0F2F5] dark:bg-[#0B141A] border-t border-black/8 dark:border-white/10 flex items-center justify-center gap-2 text-xs text-[#667781] dark:text-[#8696A0] shrink-0">
            <BadgeCheck className="w-4 h-4 text-[#1DAA61] dark:text-[#25D366] shrink-0" />
            <span>Official Mirex verification notice · Your account is active and verified.</span>
          </div>
        ) : isBlocked ? (
          <div className="px-4 py-3 bg-[#F0F2F5] dark:bg-[#0B141A] border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] min-w-0">
              <Ban className="w-4 h-4 text-rose-500 shrink-0" />
              <span className="truncate">You blocked this contact. Unblock to message.</span>
            </div>
            {onUnblockUser && peerUid && (
              <button
                type="button"
                onClick={() => setConfirmBlockAction('unblock')}
                className="px-3.5 py-1.5 rounded-xl bg-[#25D366] text-[#053322] text-xs font-bold hover:brightness-95 cursor-pointer shrink-0"
              >
                Unblock
              </button>
            )}
          </div>
        ) : (
        <div className="px-2 sm:px-3 py-2 bg-[#F0F2F5] dark:bg-[#0B141A] flex items-center gap-1.5 shrink-0">
          {recording ? (
            <div className="flex-1 flex items-center justify-between px-4 py-2 bg-white dark:bg-[#2A3942] rounded-full border border-rose-500/30">
              <div className="flex items-center gap-2.5">
                <span className="w-3 h-3 rounded-full bg-rose-600 animate-ping" />
                <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  Recording {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelRecording}
                  aria-label="Discard recording"
                  className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-rose-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Stop recording"
                  className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-sm hover:brightness-105 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-white" />
                </button>
              </div>
            </div>
          ) : recordedAudioUrl ? (
            <div className="flex-1 flex items-center justify-between px-4 py-2 bg-white dark:bg-[#2A3942] rounded-full border border-[#25D366]/30">
              <audio
                ref={previewAudioRef}
                src={recordedAudioUrl}
                onEnded={() => setIsPlayingPreview(false)}
                className="hidden"
              />
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={togglePlayPreview}
                  aria-label={isPlayingPreview ? 'Pause preview' : 'Play preview'}
                  className="w-8 h-8 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-xs cursor-pointer"
                >
                  {isPlayingPreview ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 fill-white ml-0.5" />
                  )}
                </button>
                <span className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] tabular-nums">
                  {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelRecording}
                  aria-label="Discard recorded voice note"
                  className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:text-rose-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void sendRecordedVoiceNote()}
                  aria-label="Send recorded voice note"
                  className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm hover:brightness-95 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 min-w-0 flex items-center gap-1 bg-white dark:bg-[#202C33] rounded-full px-2 py-1 shadow-xs border border-black/5 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowStickerPicker(false);
                    setShowEmojis((v) => !v);
                  }}
                  aria-label="Toggle emoji tray"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                >
                  <Smile className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowEmojis(false);
                    setShowStickerPicker((v) => !v);
                  }}
                  aria-label="Stickers & Store"
                  title="Stickers, Search & Photo Sticker Maker"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    showStickerPicker
                      ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#25D366]'
                      : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <StickerIcon className="w-5 h-5" />
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.csv,.vcf,.zip,*/*"
                  onChange={handleDocumentSelect}
                  className="hidden"
                />

                <input
                  ref={composerInputRef}
                  type="text"
                  value={draftText}
                  onFocus={() => {
                    setIsKeyboardOpen(true);
                    setRailForcedVisible(false);
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    onDraftChange(conversation.id, nextVal);
                    emitTyping(nextVal.trim().length > 0);
                  }}
                  onBlur={() => {
                    emitTyping(false);
                    setIsKeyboardOpen(false);
                    setRailForcedVisible(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendText();
                    }
                  }}
                  placeholder="Message"
                  className="flex-1 min-w-0 h-9 px-1 bg-transparent text-[15px] text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
                />

                <button
                  type="button"
                  onClick={() => {
                    const next = !showAiAssist;
                    setShowEmojis(false);
                    setShowAttachMenu(false);
                    setShowAiAssist(next);
                    if (next && aiReplies.length === 0 && !draftText.trim()) {
                      void fetchSmartReplies();
                    }
                  }}
                  aria-label="Mirex AI Assist"
                  title="AI Smart Replies & Draft Helper"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    showAiAssist
                      ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#25D366]'
                      : 'text-[#1DAA61] dark:text-[#25D366] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowEmojis(false);
                    setShowAiAssist(false);
                    setShowAttachMenu((v) => !v);
                  }}
                  aria-label="Attachments"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  disabled={sendingMedia}
                  onClick={() => cameraInputRef.current?.click()}
                  aria-label="Take or send photo"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                >
                  <Camera className="w-5 h-5" />
                </button>
              </div>

              {draftText.trim() ? (
                <button
                  type="button"
                  onClick={() => void handleSendText()}
                  aria-label="Send message"
                  className="w-11 h-11 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm hover:brightness-95 active:scale-95 transition-all shrink-0 cursor-pointer"
                >
                  <Send className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  aria-label="Record voice note"
                  className="w-11 h-11 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm hover:brightness-95 transition-all shrink-0 cursor-pointer"
                >
                  <Mic className="w-5 h-5" />
                </button>
              )}
            </>
          )}
        </div>
        )}
      </div>

      {/* WhatsApp-Exact Group Info / Contact Info Page */}
      {showInfo && conversation.type === 'group' ? (
        <aside
          aria-label="Group info"
          className="w-full sm:w-96 bg-[#F0F2F5] dark:bg-[#0B141A] border-l border-black/10 dark:border-white/10 flex flex-col h-full absolute right-0 top-0 bottom-0 z-30 lg:static"
        >
          <input
            ref={groupPhotoInputRef}
            type="file"
            accept="image/*"
            onChange={handleGroupPhotoPick}
            className="hidden"
          />

          <div className="h-[60px] px-3 bg-white dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-between border-b border-black/8 dark:border-white/10 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                aria-label="Close group info"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="font-semibold text-[16px]">Group info</span>
            </div>
            {onUpdateGroupInfo && (
              <button
                type="button"
                onClick={() => {
                  setGroupNameDraft(conversation.title);
                  setEditingGroupName((v) => !v);
                }}
                aria-label="Edit group name"
                title="Edit group name"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Edit2 className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pb-6">
            {/* Hero Profile Card */}
            <div className="bg-white dark:bg-[#111B21] px-5 py-6 flex flex-col items-center text-center shadow-xs">
              <div className="relative">
                <Avatar
                  name={conversation.title}
                  photoUrl={visiblePhoto}
                  isGroup
                  size="xl"
                />
                {onUpdateGroupInfo && (
                  <button
                    type="button"
                    disabled={savingGroupEdit}
                    onClick={() => groupPhotoInputRef.current?.click()}
                    aria-label="Change group photo"
                    title="Change group photo"
                    className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#25D366] text-white border-2 border-white dark:border-[#111B21] flex items-center justify-center shadow-md hover:brightness-95 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                )}
              </div>

              {editingGroupName && onUpdateGroupInfo ? (
                <div className="w-full max-w-xs mt-3 space-y-2">
                  <input
                    type="text"
                    value={groupNameDraft}
                    onChange={(e) => setGroupNameDraft(e.target.value)}
                    placeholder="Group name"
                    className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm font-semibold text-center text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]"
                  />
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingGroupName(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingGroupEdit || !groupNameDraft.trim()}
                      onClick={async () => {
                        setSavingGroupEdit(true);
                        try {
                          await onUpdateGroupInfo(conversation.id, {
                            title: groupNameDraft.trim(),
                          });
                          setEditingGroupName(false);
                        } finally {
                          setSavingGroupEdit(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#25D366] text-[#053322] text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <h3 className="mt-3 font-bold text-xl text-[#111B21] dark:text-[#E9EDEF] leading-snug">
                  {conversation.title}
                </h3>
              )}

              <p className="text-xs text-[#667781] dark:text-[#8696A0] mt-1">
                {conversation.participantIds.length <= 1
                  ? 'Group · Only you'
                  : `Group · ${conversation.participantIds.length} members`}
              </p>

              {/* Quick Call / Search / Live Scores Buttons */}
              <div className="w-full grid grid-cols-4 gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => onStartCall('audio')}
                  className="flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] cursor-pointer"
                >
                  <Phone className="w-4 h-4 text-[#00A884]" />
                  <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Audio
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall('video')}
                  className="flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] cursor-pointer"
                >
                  <Video className="w-4 h-4 text-[#00A884]" />
                  <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Video
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInfo(false);
                    setSearchOpen(true);
                  }}
                  className="flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] cursor-pointer"
                >
                  <Search className="w-4 h-4 text-[#00A884]" />
                  <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Search
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLiveScoresModal(true)}
                  className="flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-[#00A884]" />
                  <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Scores
                  </span>
                </button>
              </div>
            </div>

            {/* Fan of the Week Live Leaderboard in Group Info */}
            {(activeFanAward || currentWeekFanStats) && (
              <div className="bg-white dark:bg-[#111B21] px-4 py-4 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-wide text-[#111B21] dark:text-[#E9EDEF]">
                      Fan of the Week
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-[#1DAA61]">
                    +500 UGX Prize
                  </span>
                </div>

                {activeFanAward && (
                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#111B21] dark:text-[#E9EDEF] truncate">
                        👑 {activeFanAward.winnerName}
                      </p>
                      <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                        Last Week Winner · {activeFanAward.messageCount} messages
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-extrabold shrink-0">
                      CROWNED
                    </span>
                  </div>
                )}

                {currentWeekFanStats && (
                  <div className="p-3 rounded-xl bg-[#F6F8FA] dark:bg-[#182229] border border-black/6 dark:border-white/8 space-y-1.5">
                    {currentWeekFanStats.leader ? (
                      <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                        This Week: {currentWeekFanStats.leader.displayName} -{' '}
                        {currentWeekFanStats.leader.messageCount} messages
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-[#667781]">
                        No messages this week yet — send the first message to take #1!
                      </p>
                    )}
                    <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366]">
                      {currentWeekFanStats.myRank?.rank === 1
                        ? `You are #1 this week (${currentWeekFanStats.myRank.messageCount} msgs) — Keep chatting to win +500 UGX on Sunday!`
                        : `You are #${
                            currentWeekFanStats.myRank?.rank ||
                            currentWeekFanStats.rankings.length + 1
                          } — Send ${
                            currentWeekFanStats.messagesToLead || 1
                          } more messages to take #1`}
                    </p>
                    {currentWeekFanStats.rankings.slice(0, 3).length > 0 && (
                      <div className="pt-1.5 border-t border-black/6 dark:border-white/8 space-y-1">
                        {currentWeekFanStats.rankings.slice(0, 3).map((rk) => (
                          <div
                            key={rk.uid}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <span className="truncate font-medium text-[#111B21] dark:text-[#E9EDEF]">
                              #{rk.rank} {rk.uid === currentUid ? 'You' : rk.displayName}
                            </span>
                            <span className="font-bold text-[#667781] dark:text-[#8696A0] tabular-nums shrink-0">
                              {rk.messageCount} msgs
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Description + Add members & Invite via link or QR code */}
            <div className="bg-white dark:bg-[#111B21] px-4 py-4 space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                    Description
                  </p>
                  {editingGroupDesc && onUpdateGroupInfo ? (
                    <div className="mt-1.5 space-y-2">
                      <textarea
                        rows={2}
                        value={groupDescDraft}
                        onChange={(e) => setGroupDescDraft(e.target.value)}
                        placeholder="Add group description..."
                        className="w-full px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingGroupDesc(false)}
                          className="px-3 py-1 rounded-lg text-xs text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingGroupEdit}
                          onClick={async () => {
                            setSavingGroupEdit(true);
                            try {
                              await onUpdateGroupInfo(conversation.id, {
                                description: groupDescDraft.trim(),
                              });
                              setEditingGroupDesc(false);
                            } finally {
                              setSavingGroupEdit(false);
                            }
                          }}
                          className="px-3 py-1 rounded-lg bg-[#25D366] text-[#053322] text-xs font-bold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] leading-relaxed mt-0.5">
                      {conversation.description ||
                        'Members can add people or invite them using a link.'}
                    </p>
                  )}
                </div>
                {onUpdateGroupInfo && !editingGroupDesc && (
                  <button
                    type="button"
                    onClick={() => {
                      setGroupDescDraft(
                        conversation.description ||
                          'Members can add people or invite them using a link.'
                      );
                      setEditingGroupDesc(true);
                    }}
                    className="text-xs font-bold text-[#008069] dark:text-[#25D366] hover:underline shrink-0 cursor-pointer"
                  >
                    Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setInviteNotice(null);
                    setInviteSelectedIds(new Set());
                    setInviteContactSearch('');
                    setShowInviteContactsModal(true);
                  }}
                  className="w-full h-10 px-4 rounded-xl border border-[#25D366] text-[#008069] dark:text-[#25D366] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-[#25D366]/10 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add members</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInviteLinkCopied(false);
                    setShowInviteLinkModal(true);
                  }}
                  className="w-full h-10 px-4 rounded-xl border border-[#25D366] text-[#008069] dark:text-[#25D366] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-[#25D366]/10 transition-colors cursor-pointer"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Invite via link or QR code</span>
                </button>
              </div>
            </div>

            {/* Interactive Group Settings Rows */}
            <div className="bg-white dark:bg-[#111B21] divide-y divide-black/[0.05] dark:divide-white/[0.06] shadow-xs">
              <button
                type="button"
                onClick={() => updateGroupPref({ muted: !groupPrefs.muted })}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {groupPrefs.muted ? (
                    <BellOff className="w-5 h-5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                  ) : (
                    <Bell className="w-5 h-5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                  )}
                  <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                    Mute notifications
                  </span>
                </div>
                <span
                  className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    groupPrefs.muted ? 'bg-[#25D366] justify-end' : 'bg-[#D1D7DB] dark:bg-[#3B4A54] justify-start'
                  }`}
                >
                  <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSharedMediaTab('media');
                  setShowSharedMediaModal(true);
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ImageIcon className="w-5 h-5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                  <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                    Media, links, and docs
                  </span>
                </div>
                <div className="flex items-center gap-1 text-xs text-[#667781] dark:text-[#8696A0] shrink-0">
                  <span className="tabular-nums">
                    {effectiveMessages.filter((m) => m.type === 'image' || /https?:\/\//i.test(m.text)).length}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowDisappearingModal(true)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Clock className="w-5 h-5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                      Disappearing messages
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                      {groupPrefs.disappearing === 'off'
                        ? 'Off'
                        : groupPrefs.disappearing === '24h'
                          ? '24 hours'
                          : groupPrefs.disappearing === '7d'
                            ? '7 days'
                            : '90 days'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#667781] dark:text-[#8696A0] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setShowPermissionsModal(true)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Shield className="w-5 h-5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                  <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                    Group permissions
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#667781] dark:text-[#8696A0] shrink-0" />
              </button>
            </div>

            {/* Members Section */}
            <div className="bg-white dark:bg-[#111B21] px-4 py-4 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                  {conversation.participantIds.length}{' '}
                  {conversation.participantIds.length === 1 ? 'member' : 'members'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInviteNotice(null);
                    setInviteSelectedIds(new Set());
                    setInviteContactSearch('');
                    setShowInviteContactsModal(true);
                  }}
                  className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                >
                  + Add
                </button>
              </div>

              <div className="space-y-1">
                {conversation.participantIds.map((pid) => {
                  const m = members.find((mem) => mem.uid === pid);
                  const p = peerProfiles[pid];
                  const isSelf = pid === currentUid;
                  const name = isSelf
                    ? 'You'
                    : m?.displayName || p?.displayName || 'Mirex Member';
                  const isMemberAdmin =
                    conversation.adminIds.includes(pid) ||
                    (isSelf && conversation.creatorId === 'local_me');
                  const memberOnline = isSelf || isProfileOnline(p);

                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between gap-2 py-1"
                    >
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => {
                          if (isSelf) return;
                          openGroupMemberProfile(pid, name, m?.photoUrl || p?.photoUrl || '');
                        }}
                        className={`flex items-center gap-3 min-w-0 flex-1 text-left rounded-xl py-1.5 px-1 ${
                          isSelf
                            ? 'cursor-default'
                            : 'hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer'
                        }`}
                      >
                        <Avatar
                          name={name}
                          photoUrl={m?.photoUrl || p?.photoUrl}
                          isOnline={memberOnline}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-sm font-semibold truncate inline-flex items-center gap-1 ${
                                goldMapByUid[pid]
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : isSelf
                                    ? 'text-[#111B21] dark:text-[#E9EDEF]'
                                    : getSenderColorStyle(pid, name).textClass
                              }`}
                            >
                              <span className="truncate">{name}</span>
                              {goldMapByUid[pid] && (
                                <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              )}
                            </p>
                            {isMemberAdmin && (
                              <span className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] shrink-0">
                                {isSelf ? 'You · Admin' : 'Admin'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                            {p?.about || (memberOnline ? 'Online · Available' : 'Hey there! I am using Mirex.')}
                          </p>
                        </div>
                      </button>

                      {isGroupAdmin && !isSelf && (
                        <button
                          type="button"
                          onClick={() => void onRemoveGroupMember(conversation.id, pid)}
                          aria-label={`Remove ${name}`}
                          title="Remove from group"
                          className="p-1.5 rounded-lg text-[#54656F] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer shrink-0"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      ) : showInfo && (
        <aside className="w-full sm:w-80 bg-white dark:bg-[#111B21] border-l border-[#008069]/12 dark:border-white/10 flex flex-col h-full absolute right-0 top-0 bottom-0 z-20 lg:static">
          <div className="h-[60px] px-4 bg-[#008069] dark:bg-[#182924] text-white flex items-center justify-between border-b border-black/5 dark:border-white/5 shrink-0">
            <span className="font-display font-semibold text-sm">Contact Info</span>
            <button
              type="button"
              onClick={() => setShowInfo(false)}
              aria-label="Close info"
              className="p-2 rounded-full text-white hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <div className="flex flex-col items-center text-center space-y-2 pt-2">
              <Avatar
                name={conversation.title}
                photoUrl={visiblePhoto}
                size="xl"
              />
              <h3 className="font-display font-bold text-lg text-[#111B21] dark:text-[#E9EDEF]">
                {conversation.title}
              </h3>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                {conversation.description || subtitle}
              </p>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onStartCall('audio')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00A884]/12 text-[#008069] dark:text-[#00A884] text-xs font-semibold hover:bg-[#00A884]/20 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  Audio
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall('video')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00A884]/12 text-[#008069] dark:text-[#00A884] text-xs font-semibold hover:bg-[#00A884]/20 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  Video
                </button>
                {onToggleArchive && (
                  <button
                    type="button"
                    onClick={() => onToggleArchive(conversation.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold hover:bg-[#E4E6E9] dark:hover:bg-[#2A3942] cursor-pointer"
                  >
                    {isArchived ? (
                      <>
                        <ArchiveRestore className="w-4 h-4 text-[#00A884]" />
                        Unarchive
                      </>
                    ) : (
                      <>
                        <Archive className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                        Archive
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Shared Media Preview in Contact Info */}
            <div className="border-t border-black/5 dark:border-white/5 pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  Shared Photos
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSharedMediaTab('media');
                    setShowSharedMediaModal(true);
                  }}
                  className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {messages
                  .filter((m) => m.type === 'image' && m.mediaUrl)
                  .slice(0, 6)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onOpenPhoto(m.mediaUrl, m.text)}
                      className="aspect-square rounded-lg overflow-hidden cursor-pointer"
                    >
                      <img
                        src={m.mediaUrl}
                        alt={m.text || 'Shared media'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
              </div>
            </div>

            {!isOfficialSystemChat && (
              <div className="border-t border-black/5 dark:border-white/5 pt-4 space-y-2">
                {onClearChat && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearChat(true)}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-2 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Clear chat messages
                  </button>
                )}
                {conversation.type === 'direct' && peerUid && (onBlockUser || onUnblockUser) && (
                  <button
                    type="button"
                    onClick={() => setConfirmBlockAction(isBlocked ? 'unblock' : 'block')}
                    className={`w-full py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
                      isBlocked
                        ? 'bg-[#EEF8F2] dark:bg-[#1B2D28] text-[#008069] dark:text-[#25D366]'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/18'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                    {isBlocked ? `Unblock ${conversation.title}` : `Block ${conversation.title}`}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Forward Message Modal */}
      {forwardMsg && onForwardMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Forward message"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-[#202C33] rounded-2xl w-full max-w-md shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 bg-[#008069] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-black/5 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2.5">
                <Forward className="w-5 h-5" />
                <h2 className="font-display font-semibold text-base">Forward message to</h2>
              </div>
              <button
                type="button"
                onClick={() => setForwardMsg(null)}
                aria-label="Close forward modal"
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Selected Message Preview */}
            <div className="px-4 py-2.5 bg-[#F0F2F5] dark:bg-[#111B21] border-b border-black/5 dark:border-white/5 shrink-0">
              <p className="text-[11px] font-semibold text-[#00A884] mb-0.5">
                Message from {forwardMsg.senderName}
              </p>
              <div className="flex items-center gap-2.5">
                {forwardMsg.type === 'image' && forwardMsg.mediaUrl && (
                  <img
                    src={forwardMsg.mediaUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                )}
                <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] line-clamp-2">
                  {forwardMsg.text ||
                    (forwardMsg.type === 'image'
                      ? 'Photo'
                      : forwardMsg.type === 'audio'
                        ? 'Voice note'
                        : `${forwardMsg.callType === 'video' ? 'Video' : 'Voice'} call`)}
                </p>
              </div>
            </div>

            {/* Search Recent Chats */}
            <div className="p-3 border-b border-black/5 dark:border-white/5 shrink-0">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#54656F] dark:text-[#8696A0] absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  autoFocus
                  value={forwardSearch}
                  onChange={(e) => setForwardSearch(e.target.value)}
                  placeholder="Search recent chats..."
                  className="w-full h-9 pl-9 pr-3 rounded-full bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#54656F] dark:placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#00A884]/40"
                />
              </div>
            </div>

            {/* Conversation Multi-Select List */}
            <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
              {(() => {
                const q = forwardSearch.trim().toLowerCase();
                const recentList = [...conversations]
                  .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
                  .filter(
                    (c) =>
                      !q ||
                      c.title.toLowerCase().includes(q) ||
                      c.lastMessageText.toLowerCase().includes(q)
                  );

                if (recentList.length === 0) {
                  return (
                    <div className="px-6 py-10 text-center text-xs text-[#54656F] dark:text-[#8696A0]">
                      No matching conversations found.
                    </div>
                  );
                }

                return recentList.map((conv) => {
                  const checked = forwardSelectedIds.has(conv.id);
                  const peerUid =
                    conv.type === 'direct'
                      ? conv.participantIds.find((id) => id !== currentUid) || ''
                      : '';
                  const peerProf = peerUid ? peerProfiles[peerUid] : undefined;
                  const isPeerCont = peerUid ? contactUids.has(peerUid) : false;
                  const convPhoto =
                    conv.type === 'group'
                      ? conv.photoUrl
                      : resolveVisiblePhoto(peerProf, false, isPeerCont) || conv.photoUrl;

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setForwardSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(conv.id)) {
                            next.delete(conv.id);
                          } else {
                            next.add(conv.id);
                          }
                          return next;
                        });
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[#E7FCE3]/60 dark:bg-[#005C4B]/25'
                          : 'hover:bg-[#F5F6F6] dark:hover:bg-[#182229]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={conv.title}
                          photoUrl={convPhoto}
                          isGroup={conv.type === 'group'}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {conv.title}
                          </p>
                          <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] truncate">
                            {conv.id === conversation.id
                              ? 'Current chat'
                              : conv.type === 'group'
                                ? `${conv.participantIds.length} participants`
                                : conv.lastMessageText || 'Direct chat'}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-[#00A884] border-[#00A884] text-white'
                            : 'border-[#54656F]/40 dark:border-[#8696A0]/40'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                });
              })()}
            </div>

            {/* Footer Send Action */}
            <div className="px-4 py-3 bg-[#F0F2F5] dark:bg-[#111B21] border-t border-black/5 dark:border-white/5 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-[#54656F] dark:text-[#8696A0] truncate">
                {forwardSelectedIds.size === 0
                  ? 'Select one or more chats'
                  : `${forwardSelectedIds.size} ${
                      forwardSelectedIds.size === 1 ? 'chat' : 'chats'
                    } selected`}
              </span>
              <button
                type="button"
                disabled={forwardSelectedIds.size === 0 || forwarding}
                onClick={async () => {
                  if (!forwardMsg || forwardSelectedIds.size === 0) return;
                  setForwarding(true);
                  try {
                    await onForwardMessage(forwardMsg, Array.from(forwardSelectedIds));
                    setForwardMsg(null);
                    setForwardSelectedIds(new Set());
                  } finally {
                    setForwarding(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#25D366] text-[#053322] text-xs font-bold hover:brightness-95 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {forwarding ? 'Forwarding...' : 'Forward'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Contact Modal */}
      {showContactShareModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[75vh]">
            <div className="px-4 py-3 bg-white dark:bg-[#202C33] border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                Send Contact
              </h3>
              <button
                type="button"
                onClick={() => setShowContactShareModal(false)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
              {contacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setShowContactShareModal(false);
                    playSoftTone('send');
                    void onSendMessage(conversation.id, {
                      type: 'text',
                      text: `👤 Contact Card\n${c.name}${c.phone ? `\n📞 ${c.phone}` : ''}${c.email ? `\n✉️ ${c.email}` : ''}`,
                    });
                  }}
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left cursor-pointer"
                >
                  <Avatar name={c.name} photoUrl={c.photoUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {c.name}
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                      {c.phone || c.email || 'Mirex contact'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Create Poll Modal */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSendPollSubmit}
            className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                Create Poll
              </h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                required
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a question..."
                className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
              />
              <div className="space-y-2">
                {pollOptions.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const copy = [...pollOptions];
                      copy[idx] = e.target.value;
                      setPollOptions(copy);
                    }}
                    placeholder={`Option ${idx + 1}`}
                    className="w-full h-9 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
                  />
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPollModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-[#667781] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#25D366] text-[#053322] text-xs font-bold cursor-pointer"
                >
                  Send Poll
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Chat Wallpaper Picker Modal */}
      {showWallpaperPicker && onChangeWallpaper && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                Chat Wallpaper
              </h3>
              <button
                type="button"
                onClick={() => setShowWallpaperPicker(false)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-3 gap-3">
              {WALLPAPER_OPTIONS.map((opt) => {
                const selected = wallpaper === opt.id;
                const lockedGold = opt.id === 'gold_premium' && !isGoldActive;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (lockedGold) {
                        setShowWallpaperPicker(false);
                        onOpenGoldModal?.();
                        return;
                      }
                      onChangeWallpaper(opt.id);
                      setShowWallpaperPicker(false);
                    }}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-all cursor-pointer ${
                      selected
                        ? 'border-[#25D366] ring-2 ring-[#25D366]/30'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    <div
                      className={`w-full h-14 rounded-lg wallpaper-${opt.id} border border-black/10 relative flex items-center justify-center`}
                      style={{ backgroundColor: opt.swatch }}
                    >
                      {lockedGold && (
                        <Crown className="w-5 h-5 text-amber-950/80" />
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF] text-center">
                      {lockedGold ? 'Gold 🔒' : opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp-Style Delete Confirmation Modal (Single & Multi-Message) */}
      {deleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete message confirmation"
          onClick={() => setDeleteConfirm(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  {deleteConfirm.msgs.length > 1
                    ? `Delete ${deleteConfirm.msgs.length} messages?`
                    : 'Are you sure you want to delete?'}
                </h3>
                <p className="text-xs text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                  {deleteConfirm.mode === 'everyone'
                    ? 'Selected messages will be deleted for everyone in this chat.'
                    : deleteConfirm.mode === 'me'
                      ? 'Selected messages will be removed only on your phone.'
                      : 'Choose whether to remove selected messages only on your phone or for everyone in this chat.'}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {(deleteConfirm.mode === 'everyone' || deleteConfirm.mode === 'choose') && (
                <button
                  type="button"
                  onClick={async () => {
                    const targetIds = deleteConfirm.msgs.map((m) => m.id);
                    setDeleteConfirm(null);
                    setSelectedMsgIds(new Set());
                    if (onDeleteMultipleMessages) {
                      await onDeleteMultipleMessages(conversation.id, targetIds, 'everyone');
                    } else {
                      for (const id of targetIds) {
                        await onDeleteForEveryone(conversation.id, id);
                      }
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                >
                  Delete for Everyone
                </button>
              )}

              {(deleteConfirm.mode === 'me' || deleteConfirm.mode === 'choose') && (
                <button
                  type="button"
                  onClick={async () => {
                    const targetIds = deleteConfirm.msgs.map((m) => m.id);
                    setDeleteConfirm(null);
                    setSelectedMsgIds(new Set());
                    if (targetIds.length > 0) {
                      if (onDeleteMultipleMessages) {
                        await onDeleteMultipleMessages(conversation.id, targetIds, 'me');
                      } else {
                        for (const id of targetIds) {
                          await onDeleteForMe(conversation.id, id);
                        }
                      }
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#F0F2F5] dark:bg-[#182229] text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-[#E4E8EB] dark:hover:bg-[#111B21] transition-colors cursor-pointer"
                >
                  Delete for Me
                </button>
              )}

              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Chat Confirmation Modal */}
      {confirmClearChat && onClearChat && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Clear chat confirmation"
          onClick={() => setConfirmClearChat(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  Clear this chat?
                </h3>
                <p className="text-xs text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                  All messages in {conversation.title} will be cleared from your screen. The chat will remain in your list.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearChat(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearChat(false);
                  onClearChat(conversation.id);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Clear Chat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Block / Unblock Contact Confirmation Modal */}
      {confirmBlockAction && peerUid && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Block confirmation"
          onClick={() => setConfirmBlockAction(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 flex items-center justify-center shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  {confirmBlockAction === 'block'
                    ? `Block ${conversation.title}?`
                    : `Unblock ${conversation.title}?`}
                </h3>
                <p className="text-xs text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                  {confirmBlockAction === 'block'
                    ? 'Blocked contacts will no longer be able to call you or send you messages.'
                    : 'You will be able to send messages and make calls again.'}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBlockAction(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmBlockAction;
                  setConfirmBlockAction(null);
                  if (action === 'block') {
                    onBlockUser?.(peerUid, conversation.title);
                  } else {
                    onUnblockUser?.(peerUid, conversation.title);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer ${
                  confirmBlockAction === 'block'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#008069] hover:bg-[#075E54]'
                }`}
              >
                {confirmBlockAction === 'block' ? 'Block' : 'Unblock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Long-Press Animated Sticker Preview Modal */}
      {previewSticker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sticker preview"
          onClick={() => setPreviewSticker(null)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-xs w-full bg-white dark:bg-[#202C33] rounded-3xl shadow-2xl border border-white/10 p-6 flex flex-col items-center text-center space-y-4"
          >
            <img
              src={previewSticker.url}
              alt={previewSticker.label}
              referrerPolicy="no-referrer"
              className={`w-32 h-32 object-contain ${getStickerMotionClass(previewSticker.motion)}`}
            />
            <div>
              <p className="font-bold text-base text-[#111B21] dark:text-[#E9EDEF]">
                {previewSticker.label}
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                {previewSticker.packName} Pack
              </p>
            </div>
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPreviewSticker(null)}
                className="h-10 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = previewSticker;
                  setPreviewSticker(null);
                  void handleSendAnimatedSticker(target);
                }}
                className="h-10 rounded-xl bg-[#25D366] text-[#053322] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send Sticker
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sticker Store Modal (My Stickers + 7 Animated Packs + Search) */}
      {showStickerStore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sticker Store"
          onClick={() => setShowStickerStore(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <StickerIcon className="w-5 h-5" />
                <h3 className="font-semibold text-sm">Mirex Sticker Store</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStickerStore(false)}
                aria-label="Close sticker store"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-black/8 dark:border-white/10 space-y-2.5 shrink-0">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#667781] absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  value={stickerStoreSearch}
                  onChange={(e) => setStickerStoreSearch(e.target.value)}
                  placeholder="Search animated stickers..."
                  className="w-full h-9 pl-9 pr-3 rounded-full bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]"
                />
              </div>

              {!stickerStoreSearch.trim() && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setStickerStoreTab('my_stickers')}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                      stickerStoreTab === 'my_stickers'
                        ? 'bg-[#25D366] text-[#053322]'
                        : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F] dark:text-[#AEBAC1]'
                    }`}
                  >
                    ⭐ My Stickers ({myStickers.length})
                  </button>
                  {stickerPacks.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => setStickerStoreTab(pack.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                        stickerStoreTab === pack.id
                          ? 'bg-[#25D366] text-[#053322]'
                          : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F] dark:text-[#AEBAC1]'
                      }`}
                    >
                      {pack.badge} {pack.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {(() => {
                const items = stickerStoreSearch.trim()
                  ? stickerSearchResults || []
                  : stickerStoreTab === 'my_stickers'
                    ? myStickers
                    : stickerPacks.find((p) => p.id === stickerStoreTab)?.stickers || [];

                if (items.length === 0) {
                  return (
                    <div className="py-12 text-center space-y-1.5">
                      <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                        {stickerStoreTab === 'my_stickers'
                          ? 'No favorite stickers yet'
                          : 'No stickers matched'}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                        Tap any sticker in the packs to send and save it to My Stickers.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {items.map((stk) => (
                      <button
                        key={stk.id}
                        type="button"
                        onClick={() => {
                          setShowStickerStore(false);
                          void handleSendAnimatedSticker(stk);
                        }}
                        className="p-2.5 rounded-2xl bg-[#F0F2F5] dark:bg-[#111B21] hover:ring-2 hover:ring-[#25D366] flex flex-col items-center gap-1.5 cursor-pointer"
                      >
                        <img
                          src={stk.url}
                          alt={stk.label}
                          referrerPolicy="no-referrer"
                          className={`w-14 h-14 object-contain ${getStickerMotionClass(stk.motion)}`}
                        />
                        <span className="text-[11px] font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate w-full text-center">
                          {stk.label}
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Invite from Contacts Modal (Group Chats) */}
      {showInviteContactsModal && conversation.type === 'group' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invite from Contacts"
          onClick={() => setShowInviteContactsModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-semibold text-sm truncate">
                  Invite from Contacts
                </h3>
                <p className="text-[11px] text-white/85 truncate">
                  Add friends to {conversation.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteContactsModal(false)}
                aria-label="Close invite modal"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-black/8 dark:border-white/10 space-y-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inviteContactSearch}
                    onChange={(e) => setInviteContactSearch(e.target.value)}
                    placeholder="Search contacts by name or phone..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                  />
                </div>
                {onSyncPhoneContacts && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onSyncPhoneContacts();
                      if (res.blockedByFrame) {
                        setInviteNotice(
                          'Phonebook access requires opening Mirex directly in your mobile browser tab.'
                        );
                      } else if (!res.supported) {
                        setInviteNotice(
                          'Direct phone contact picker works on Android Chrome. Use Contacts to import vCard or numbers.'
                        );
                      } else if (res.importedCount > 0) {
                        setInviteNotice(`Synced ${res.importedCount} phone contact(s).`);
                      }
                    }}
                    className="h-9 px-3 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Phone Contacts</span>
                  </button>
                )}
              </div>

              {inviteNotice && (
                <p className="text-[11px] text-[#008069] dark:text-[#25D366] bg-[#E7FCE3]/70 dark:bg-[#005C4B]/40 rounded-lg px-3 py-2">
                  {inviteNotice}
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.05]">
              {contacts.filter((c) => {
                const q = inviteContactSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  c.name.toLowerCase().includes(q) ||
                  c.phone.toLowerCase().includes(q) ||
                  c.email.toLowerCase().includes(q)
                );
              }).length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No contacts found
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Tap Phone Contacts above or add contacts in Mirex Contacts to invite friends.
                  </p>
                </div>
              ) : (
                contacts
                  .filter((c) => {
                    const q = inviteContactSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      c.name.toLowerCase().includes(q) ||
                      c.phone.toLowerCase().includes(q) ||
                      c.email.toLowerCase().includes(q)
                    );
                  })
                  .map((c) => {
                    const candidateUid = c.linkedUid || `contact_${c.id}`;
                    const alreadyIn = conversation.participantIds.includes(candidateUid);
                    const isChecked = inviteSelectedIds.has(c.id);
                    const contactOnline = Boolean(
                      c.linkedUid && isProfileOnline(peerProfiles[c.linkedUid])
                    );

                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={alreadyIn}
                        onClick={() => {
                          setInviteSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.id)) next.delete(c.id);
                            else next.add(c.id);
                            return next;
                          });
                        }}
                        className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                          alreadyIn
                            ? 'opacity-65 cursor-default'
                            : 'hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={c.name}
                            photoUrl={c.photoUrl}
                            isOnline={contactOnline}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                              {c.name}
                            </p>
                            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                              {contactOnline
                                ? 'Online on Mirex'
                                : c.phone || c.email || 'Mirex contact'}
                            </p>
                          </div>
                        </div>

                        {alreadyIn ? (
                          <span className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] shrink-0">
                            Joined
                          </span>
                        ) : (
                          <div
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isChecked
                                ? 'bg-[#00A884] border-[#00A884] text-white'
                                : 'border-[#8696A0]/50'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                        )}
                      </button>
                    );
                  })
              )}
            </div>

            <div className="p-3 border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowInviteContactsModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={inviteSelectedIds.size === 0 || invitingContacts}
                onClick={async () => {
                  const chosen = contacts.filter((c) => inviteSelectedIds.has(c.id));
                  if (chosen.length === 0) return;
                  setInvitingContacts(true);
                  try {
                    const canModifyGroup =
                      isGroupAdmin ||
                      !conversation.id ||
                      conversation.id.startsWith('conv_');
                    if (canModifyGroup) {
                      for (const contact of chosen) {
                        await onAddGroupMember(conversation.id, contact);
                      }
                    }
                    await onSendMessage(conversation.id, {
                      type: 'text',
                      text: `⚽ Invited ${chosen.map((c) => c.name).join(', ')} to join ${conversation.title}!`,
                    });
                    setShowInviteContactsModal(false);
                  } finally {
                    setInvitingContacts(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#008069] hover:bg-[#006B57] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {invitingContacts
                    ? 'Inviting...'
                    : `Invite to Group (${inviteSelectedIds.size})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Group Member Profile Sheet (Tap Name or Photo -> Chat Privately or Reply) */}
      {profileModalPerson && (() => {
        const prof = peerProfiles[profileModalPerson.uid];
        const matchedContact = contacts.find(
          (c) =>
            c.linkedUid === profileModalPerson.uid ||
            c.name.toLowerCase() === profileModalPerson.displayName.toLowerCase()
        );
        const memberOnline = isProfileOnline(prof);
        const aboutText =
          prof?.about ||
          matchedContact?.phone ||
          'Hey there! I am using Mirex.';
        const colorStyle = getSenderColorStyle(
          profileModalPerson.uid,
          profileModalPerson.displayName
        );
        const latestMsgFromMember =
          profileModalPerson.sourceMsg ||
          [...effectiveMessages]
            .reverse()
            .find(
              (m) =>
                m.senderId === profileModalPerson.uid &&
                !m.deletedForEveryone &&
                m.text !== 'This message was deleted'
            );

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${profileModalPerson.displayName} profile`}
            onClick={() => setProfileModalPerson(null)}
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm bg-white dark:bg-[#202C33] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden"
            >
              <div className="px-4 py-3 bg-[#008069] dark:bg-[#182924] text-white flex items-center justify-between">
                <span className="font-semibold text-sm">Member Profile</span>
                <button
                  type="button"
                  onClick={() => setProfileModalPerson(null)}
                  aria-label="Close member profile"
                  className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 flex flex-col items-center text-center space-y-3">
                <Avatar
                  name={profileModalPerson.displayName}
                  photoUrl={
                    profileModalPerson.photoUrl ||
                    prof?.photoUrl ||
                    matchedContact?.photoUrl
                  }
                  isOnline={memberOnline}
                  size="xl"
                />
                <div className="space-y-0.5">
                  <h3 className={`text-lg font-bold ${colorStyle.textClass}`}>
                    {profileModalPerson.displayName}
                  </h3>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    {memberOnline ? 'Online · ' : ''}
                    {conversation.title}
                  </p>
                </div>

                <div className="w-full rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] px-3.5 py-2.5 text-left">
                  <p className="text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                    About
                  </p>
                  <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] mt-0.5">
                    {aboutText}
                  </p>
                </div>

                {latestMsgFromMember && (
                  <div className="w-full rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] px-3.5 py-2 text-left">
                    <p className="text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                      Message in group
                    </p>
                    <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] line-clamp-2 mt-0.5">
                      {getMessageSnippet(latestMsgFromMember)}
                    </p>
                  </div>
                )}

                <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
                  {onStartPrivateChat && (
                    <button
                      type="button"
                      disabled={openingPrivateChat}
                      onClick={async () => {
                        setOpeningPrivateChat(true);
                        try {
                          await onStartPrivateChat({
                            uid: profileModalPerson.uid,
                            displayName: profileModalPerson.displayName,
                            photoUrl:
                              profileModalPerson.photoUrl ||
                              prof?.photoUrl ||
                              matchedContact?.photoUrl ||
                              '',
                          });
                          setProfileModalPerson(null);
                        } finally {
                          setOpeningPrivateChat(false);
                        }
                      }}
                      className="h-11 px-3 rounded-xl bg-[#25D366] text-[#053322] font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-95 disabled:opacity-50 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>{openingPrivateChat ? 'Opening...' : 'Chat privately'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const target = latestMsgFromMember;
                      const personName = profileModalPerson.displayName;
                      setProfileModalPerson(null);
                      if (target) {
                        handleStartReply(target);
                      } else {
                        const prefix = `@${personName} `;
                        if (!draftText.includes(prefix)) {
                          onDraftChange(conversation.id, `${prefix}${draftText}`);
                        }
                        requestAnimationFrame(() => {
                          composerInputRef.current?.focus();
                        });
                      }
                    }}
                    className={`h-11 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-[#E4E6EB] dark:hover:bg-[#344651] cursor-pointer ${
                      onStartPrivateChat ? '' : 'col-span-2'
                    }`}
                  >
                    <Reply className="w-4 h-4 shrink-0" />
                    <span>Reply to them</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Invite via Link or QR Code Modal */}
      {showInviteLinkModal && conversation.type === 'group' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invite via link or QR code"
          onClick={() => setShowInviteLinkModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <QrCode className="w-5 h-5 shrink-0" />
                <h3 className="font-semibold text-sm truncate">Invite via link or QR code</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteLinkModal(false)}
                aria-label="Close invite link modal"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col items-center text-center space-y-4">
              <div className="bg-white p-3.5 rounded-2xl border border-black/10 shadow-xs">
                <svg
                  viewBox="0 0 21 21"
                  className="w-40 h-40 block"
                  role="img"
                  aria-label={`QR code for ${conversation.title}`}
                >
                  <rect width="21" height="21" fill="#FFFFFF" />
                  {groupQrCells.map((row, rIdx) =>
                    row.map((filled, cIdx) =>
                      filled ? (
                        <rect
                          key={`${rIdx}-${cIdx}`}
                          x={cIdx}
                          y={rIdx}
                          width="1"
                          height="1"
                          fill="#111B21"
                        />
                      ) : null
                    )
                  )}
                </svg>
              </div>

              <div className="space-y-1 w-full">
                <p className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {conversation.title}
                </p>
                <p className="text-[11px] text-[#667781] dark:text-[#8696A0] break-all bg-[#F0F2F5] dark:bg-[#111B21] rounded-xl px-3 py-2">
                  {groupInviteUrl}
                </p>
              </div>

              <div className="w-full space-y-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(groupInviteUrl);
                      setInviteLinkCopied(true);
                      window.setTimeout(() => setInviteLinkCopied(false), 2000);
                    } catch {
                      setInviteLinkCopied(true);
                    }
                  }}
                  className="w-full h-10 rounded-xl bg-[#25D366] text-[#053322] font-bold text-xs flex items-center justify-center gap-2 hover:brightness-95 cursor-pointer"
                >
                  {inviteLinkCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{inviteLinkCopied ? 'Link copied!' : 'Copy Link'}</span>
                </button>

                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Join our "${conversation.title}" group on Mirex! ${groupInviteUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-10 rounded-xl border border-[#25D366] text-[#008069] dark:text-[#25D366] font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#25D366]/10"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share to WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={async () => {
                    await onSendMessage(conversation.id, {
                      type: 'text',
                      text: `🔗 Group Invite Link for ${conversation.title}:\n${groupInviteUrl}`,
                    });
                    setShowInviteLinkModal(false);
                  }}
                  className="w-full h-9 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Post link in chat</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Media, Links, and Docs Modal */}
      {showSharedMediaModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Media, links, and docs"
          onClick={() => setShowSharedMediaModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="px-4 py-3 bg-[#008069] text-white flex items-center justify-between shrink-0">
              <h3 className="font-semibold text-sm">Media, links, and docs</h3>
              <button
                type="button"
                onClick={() => setShowSharedMediaModal(false)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 border-b border-black/8 dark:border-white/10 shrink-0">
              {(['media', 'links', 'docs'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSharedMediaTab(tab)}
                  className={`py-2.5 text-xs font-bold capitalize border-b-2 cursor-pointer ${
                    sharedMediaTab === tab
                      ? 'border-[#25D366] text-[#008069] dark:text-[#25D366]'
                      : 'border-transparent text-[#667781] dark:text-[#8696A0]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {sharedMediaTab === 'media' && (() => {
                const imgs = effectiveMessages.filter((m) => m.type === 'image' && m.mediaUrl);
                if (imgs.length === 0) {
                  return (
                    <p className="text-xs text-center text-[#667781] dark:text-[#8696A0] py-10">
                      No shared photos in this chat yet.
                    </p>
                  );
                }
                return (
                  <div className="grid grid-cols-3 gap-2">
                    {imgs.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setShowSharedMediaModal(false);
                          onOpenPhoto(m.mediaUrl, m.text);
                        }}
                        className="aspect-square rounded-xl overflow-hidden cursor-pointer"
                      >
                        <img
                          src={m.mediaUrl}
                          alt={m.text || 'Shared photo'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                );
              })()}
              {sharedMediaTab === 'links' && (() => {
                const linkMsgs = effectiveMessages.filter((m) => /https?:\/\//i.test(m.text));
                if (linkMsgs.length === 0) {
                  return (
                    <p className="text-xs text-center text-[#667781] dark:text-[#8696A0] py-10">
                      No links shared in this chat yet.
                    </p>
                  );
                }
                return (
                  <div className="space-y-2">
                    {linkMsgs.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] space-y-1"
                      >
                        <p className="text-xs font-semibold text-[#008069] dark:text-[#25D366]">
                          {m.senderId === currentUid ? 'You' : m.senderName}
                        </p>
                        <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] break-all">
                          {m.text}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              })()}
              {sharedMediaTab === 'docs' && (() => {
                const docMsgs = effectiveMessages.filter(
                  (m) =>
                    m.type === 'audio' ||
                    m.text.startsWith('📊 Poll:') ||
                    m.text.startsWith('👤 Contact Card')
                );
                if (docMsgs.length === 0) {
                  return (
                    <p className="text-xs text-center text-[#667781] dark:text-[#8696A0] py-10">
                      No polls, voice notes, or contact cards yet.
                    </p>
                  );
                }
                return (
                  <div className="space-y-2">
                    {docMsgs.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] space-y-1"
                      >
                        <p className="text-xs font-semibold text-[#008069] dark:text-[#25D366]">
                          {m.senderId === currentUid ? 'You' : m.senderName}
                        </p>
                        <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] whitespace-pre-wrap">
                          {m.text}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Disappearing Messages Modal */}
      {showDisappearingModal && conversation.type === 'group' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Disappearing messages"
          onClick={() => setShowDisappearingModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4" />
                <h3 className="font-semibold text-sm">Disappearing messages</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDisappearingModal(false)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              <p className="text-xs text-[#667781] dark:text-[#8696A0] pb-1">
                New messages sent in this group will disappear after the selected duration.
              </p>
              {(
                [
                  ['24h', '24 hours'],
                  ['7d', '7 days'],
                  ['90d', '90 days'],
                  ['off', 'Off'],
                ] as const
              ).map(([val, label]) => {
                const active = groupPrefs.disappearing === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      updateGroupPref({ disappearing: val });
                      setShowDisappearingModal(false);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#111B21] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                      {label}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        active ? 'border-[#25D366] bg-[#25D366] text-white' : 'border-[#8696A0]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Group Permissions Modal */}
      {showPermissionsModal && conversation.type === 'group' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Group permissions"
          onClick={() => setShowPermissionsModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4" />
                <h3 className="font-semibold text-sm">Group permissions</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPermissionsModal(false)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                Members can:
              </p>
              {(
                [
                  ['editSettings', 'Edit group settings'],
                  ['sendMessages', 'Send messages'],
                  ['addMembers', 'Add other members'],
                ] as const
              ).map(([key, label]) => {
                const enabled = groupPrefs.perms[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      updateGroupPref({
                        perms: { ...groupPrefs.perms, [key]: !enabled },
                      })
                    }
                    className="w-full py-2 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                      {label}
                    </span>
                    <span
                      className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        enabled
                          ? 'bg-[#25D366] justify-end'
                          : 'bg-[#D1D7DB] dark:bg-[#3B4A54] justify-start'
                      }`}
                    >
                      <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                );
              })}

              <div className="border-t border-black/8 dark:border-white/10 pt-3">
                <p className="text-xs font-semibold text-[#667781] dark:text-[#8696A0] mb-2">
                  Admins can:
                </p>
                <button
                  type="button"
                  onClick={() =>
                    updateGroupPref({
                      perms: {
                        ...groupPrefs.perms,
                        approveMembers: !groupPrefs.perms.approveMembers,
                      },
                    })
                  }
                  className="w-full py-2 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Approve new members
                  </span>
                  <span
                    className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      groupPrefs.perms.approveMembers
                        ? 'bg-[#25D366] justify-end'
                        : 'bg-[#D1D7DB] dark:bg-[#3B4A54] justify-start'
                    }`}
                  >
                    <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Scores Modal (Inside Chat & Group Info) */}
      {showLiveScoresModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live football scores"
          onClick={() => setShowLiveScoresModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden flex flex-col max-h-[82vh]"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5" />
                <h3 className="font-semibold text-sm">Live Football Scores</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLiveScoresModal(false)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {chatLiveLoading ? (
                <div className="p-6 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                  Loading real live scores from API-Football...
                </div>
              ) : chatLiveError ? (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/40 text-xs text-rose-700 dark:text-rose-200">
                  {chatLiveError}
                </div>
              ) : chatLiveMatches.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                  No Live Matches right now.
                </div>
              ) : (
                chatLiveMatches.map((fx) => {
                  const scoreText =
                    fx.status === 'UPCOMING' ? 'VS' : `${fx.homeScore} - ${fx.awayScore}`;
                  return (
                    <div
                      key={fx.id}
                      className="p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] border border-black/5 dark:border-white/5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#008069] dark:text-[#25D366]">
                          {fx.leagueName}
                        </span>
                        <span
                          className={`font-bold ${
                            fx.status === 'LIVE'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-[#667781] dark:text-[#8696A0]'
                          }`}
                        >
                          {fx.status === 'LIVE'
                            ? `LIVE · ${fx.minute || 'LIVE'}`
                            : `${fx.status} · ${fx.minute || formatMessageTime(new Date(fx.kickoffIso).getTime())}`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {fx.homeTeam} vs {fx.awayTeam}
                        </span>
                        <span className="text-sm font-extrabold text-[#111B21] dark:text-[#E9EDEF] tabular-nums shrink-0">
                          {scoreText}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const summary = `⚽ ${fx.leagueName} (${
                            fx.status === 'LIVE' ? `LIVE ${fx.minute}` : fx.status
                          })\n${fx.homeTeam} ${scoreText} ${fx.awayTeam}`;
                          setShowLiveScoresModal(false);
                          playSoftTone('send');
                          await onSendMessage(conversation.id, {
                            type: 'text',
                            text: summary,
                          });
                        }}
                        className="w-full h-8 rounded-lg bg-[#25D366] text-[#053322] text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-95 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Post score to {conversation.title}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {onOpenFootballLive && (
              <div className="p-3 border-t border-black/8 dark:border-white/10 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowLiveScoresModal(false);
                    onOpenFootballLive();
                  }}
                  className="w-full h-10 rounded-xl bg-[#008069] text-white text-xs font-bold flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                >
                  <Trophy className="w-4 h-4" />
                  <span>Open Full Football Hub Live</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {onClaimPromCrownAfterPayment && (
        <PromPaymentModal
          open={showPromModal}
          onClose={() => setShowPromModal(false)}
          conversationId={conversation.id}
          conversationTitle={conversation.title}
          chatType={conversation.type === 'group' ? 'group' : 'direct'}
          currentUid={currentUid}
          userDisplayName={userDisplayName || 'Mirex User'}
          isCloudMode={isCloudMode}
          activeKing={promKing}
          activeQueen={promQueen}
          activeMonarch={promMonarch}
          onClaimCrownAfterPayment={onClaimPromCrownAfterPayment}
          onRequireSignIn={onSignIn}
        />
      )}
    </div>
  );
}
