export type ChatWallpaperTheme =
  | 'doodle'
  | 'solid_emerald'
  | 'solid_dark'
  | 'solid_sage'
  | 'pattern_dots'
  | 'pattern_geometry'
  | 'gold_premium';

export type PrivacyLevel = 'everyone' | 'contacts' | 'nobody';
export type MediaQuality = 'hd' | 'standard';
export type AppTheme = 'light' | 'dark';
export type ActiveTab =
  | 'vibes'
  | 'chats'
  | 'music'
  | 'livechat'
  | 'updates'
  | 'communities'
  | 'calls'
  | 'football'
  | 'worldroom';

export interface UserPublic {
  uid: string;
  displayName: string;
  about: string;
  photoUrl: string;
  isOnline: boolean;
  lastSeen: number; // epoch ms
  photoPrivacy: PrivacyLevel;
  statusPrivacy: PrivacyLevel;
  lastSeenPrivacy: PrivacyLevel;
  createdAt: number;
  updatedAt: number;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone: string;
  theme: AppTheme;
  mediaQuality: MediaQuality;
  noiseSuppression: boolean;
  readReceipts: boolean;
  archivedConvIds?: string[];
  blockedUids?: string[];
  mutedConvIds?: string[];
  pinnedConvIds?: string[];
  deletedConvIds?: string[];
  clearedBeforeByConv?: Record<string, number>;
  musicWhileChatting?: boolean;
  favoriteContactIds?: string[];
  chatWallpaper?: ChatWallpaperTheme;
  notificationSound?: boolean;
  aiAutoResponder?: boolean;
  aiAwayNote?: string;
  updatedAt: number;
}

export interface Contact {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  linkedUid: string;
  photoUrl: string;
  source: 'phone' | 'manual' | 'vcf' | 'directory';
  isFavorite?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  description: string;
  photoUrl: string;
  creatorId: string;
  participantIds: string[];
  adminIds: string[];
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: number;
  unreadCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationMember {
  uid: string;
  displayName: string;
  photoUrl: string;
  role: 'admin' | 'member';
  isTyping?: boolean;
  typingAt?: number;
  joinedAt: number;
  updatedAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'image' | 'audio' | 'call';
  text: string;
  mediaUrl: string;
  callType: '' | 'audio' | 'video';
  callDurationSec: number;
  reactions?: Record<string, string>;
  forwarded?: boolean;
  deletedForEveryone?: boolean;
  replyToId?: string;
  replyToSender?: string;
  replyToText?: string;
  createdAt: number;
}

export interface StatusUpdate {
  id: string;
  authorId: string;
  authorName: string;
  authorPhotoUrl: string;
  type: 'image' | 'text';
  mediaUrl: string;
  caption: string;
  bgColor: string;
  visibleToIds: string[];
  viewerIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CallSession {
  id: string;
  conversationId: string;
  hostId: string;
  hostName: string;
  title: string;
  type: 'audio' | 'video';
  mode: 'direct' | 'group';
  status: 'ringing' | 'active' | 'ended';
  participantIds: string[];
  activeParticipantIds: string[];
  durationSec: number;
  missedCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ScheduledCall {
  id: string;
  title: string;
  description?: string;
  contactId?: string;
  conversationId?: string;
  type: 'audio' | 'video';
  durationMin?: number;
  scheduledFor: number;
  createdAt: number;
}

export interface CallParticipant {
  uid: string;
  displayName: string;
  photoUrl: string;
  micEnabled: boolean;
  camEnabled: boolean;
  joinedAt: number;
  updatedAt: number;
}

export interface CallSignal {
  id: string;
  fromUid: string;
  toUid: string;
  kind: 'offer' | 'answer' | 'ice';
  payload: string;
  createdAt: number;
}

export interface PhotoItem {
  id: string;
  source: 'chat' | 'group' | 'status' | 'upload';
  sourceTitle: string;
  senderName: string;
  mediaUrl: string;
  caption: string;
  createdAt: number;
  conversationId?: string;
}

export interface Channel {
  id: string;
  title: string;
  description: string;
  photoUrl: string;
  creatorId: string;
  followerIds: string[];
  isPublic: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ChannelPost {
  id: string;
  channelId: string;
  authorId: string;
  text: string;
  mediaUrl: string;
  createdAt: number;
}

export interface Community {
  id: string;
  title: string;
  description: string;
  photoUrl: string;
  creatorId: string;
  memberIds: string[];
  adminIds: string[];
  groupIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface StarredMessageItem {
  id: string;
  conversationId: string;
  conversationTitle: string;
  senderName: string;
  text: string;
  type: Message['type'];
  mediaUrl: string;
  createdAt: number;
}

export interface RewardProfile {
  uid: string;
  displayName: string;
  photoUrl: string;
  balanceUgx: number;
  totalEarnedUgx: number;
  commissionEarnedUgx: number;
  quizStreak: number;
  lastQuizDate: string;
  referralCount: number;
  isCaptain: boolean;
  referredBy: string;
  isGold: boolean;
  goldExpiresAt: number;
  goldPaymentRef?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RewardLedgerEntry {
  id: string;
  uid: string;
  type:
    | 'quiz'
    | 'referral'
    | 'captain_commission'
    | 'fan_of_week'
    | 'gift_sent'
    | 'gift_received'
    | 'gold_subscription'
    | 'video_boost'
    | 'tv_gift_sent'
    | 'tv_gift_received';
  amountUgx: number;
  description: string;
  relatedUid: string;
  createdAt: number;
}

export interface ReferralRecord {
  id: string;
  captainUid: string;
  referredUid: string;
  referredName: string;
  referredPhotoUrl: string;
  signupBonusUgx: number;
  teamMemberEarningsUgx: number;
  captainCommissionUgx: number;
  createdAt: number;
  updatedAt: number;
}

export interface GroupFanAward {
  id: string;
  conversationId: string;
  weekKey: string;
  winnerUid: string;
  winnerName: string;
  winnerPhotoUrl: string;
  messageCount: number;
  rewardUgx: number;
  awardedByUid: string;
  expiresAt: number;
  createdAt: number;
}

export interface WeeklyFanRank {
  uid: string;
  displayName: string;
  photoUrl: string;
  messageCount: number;
  rank: number;
}

export type WorldInterest = 'Football' | 'Music' | 'Movies' | 'Jazz';

export interface WorldProfile {
  uid: string;
  username: string;
  displayName: string;
  photoUrl: string;
  countryCode: string;
  countryName: string;
  countryFlag: string;
  interests: WorldInterest[];
  bio: string;
  isOnline: boolean;
  isGold: boolean;
  lastSeen: number;
  updatedAt: number;
}

export interface WorldRoomInfo {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  interest: WorldInterest | 'Uganda';
}

export interface WorldRoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderFlag: string;
  senderCountry: string;
  senderPhotoUrl: string;
  senderIsGold: boolean;
  type: 'text' | 'image' | 'audio' | 'sticker' | 'gift';
  text: string;
  mediaUrl: string;
  reactions?: Record<string, string>;
  replyToId?: string;
  replyToSender?: string;
  replyToText?: string;
  giftAmountUgx?: number;
  giftToUid?: string;
  giftToName?: string;
  createdAt: number;
}

export interface WorldFriendRequest {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhotoUrl: string;
  fromFlag: string;
  toUid: string;
  toName: string;
  toPhotoUrl: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  updatedAt: number;
}

export interface LiveMatchItem {
  id: string;
  leagueCode: string;
  leagueName: string;
  leagueCountry?: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string;
  awayLogo: string;
  homeScore: number;
  awayScore: number;
  status: 'LIVE' | 'HT' | 'FT' | 'UPCOMING';
  minute: string;
  kickoffIso: string;
  venue: string;
  detail: string;
  league?: string;
  clock?: string;
  events?: Array<{ minute: string; player: string; redCard?: boolean }>;
  homeShort?: string;
  awayShort?: string;
  startTimeMs?: number;
}

export interface LiveNewsItem {
  id: string;
  headline: string;
  description: string;
  publishedAt: string;
  imageUrl: string;
  url: string;
  league: string;
  category: 'transfer' | 'injury' | 'breaking' | 'news';
  isBreaking: boolean;
}

export interface LiveStandingItem {
  rank: number;
  team: string;
  shortName: string;
  logo: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gd: string;
  points: number;
  note: string;
}

export interface DailyQuizQuestion {
  dateKey: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  category: string;
  sourceLabel: string;
  sourceUrl: string;
  unlockLabel: string;
  nextUnlockMs: number;
}

export interface DiscoverableGroup {
  id: string;
  conversationId: string;
  title: string;
  description: string;
  photoUrl: string;
  category: 'official' | 'community';
  groupKind: 'football' | 'empire' | 'community';
  teamId?: string;
  creatorId: string;
  creatorName?: string;
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface PromCrown {
  id: string;
  conversationId: string;
  conversationTitle: string;
  chatType: 'direct' | 'group';
  role: 'king' | 'queen';
  gender: 'male' | 'female';
  winnerUid: string;
  winnerName: string;
  winnerPhotoUrl: string;
  amountUgx: number;
  provider: 'mtn' | 'airtel';
  paymentRef: string;
  paidAt: number;
  expiresAt: number;
}

export interface PromHistoryEntry {
  id: string;
  conversationId: string;
  conversationTitle: string;
  chatType: 'direct' | 'group';
  role: 'king' | 'queen';
  gender: 'male' | 'female';
  winnerUid: string;
  winnerName: string;
  winnerPhotoUrl: string;
  amountUgx: number;
  provider: 'mtn' | 'airtel';
  paymentRef: string;
  paidAt: number;
  expiresAt: number;
}

export type MirexTVGiftKind = 'rose' | 'crown' | 'diamond';

export interface MirexTVVideo {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorPhotoUrl: string;
  videoUrl: string;
  thumbnailUrl: string;
  caption: string;
  hashtags: string[];
  groupId: string;
  groupTitle: string;
  durationLimitSec: 15 | 30 | 60 | 180;
  filterCss: string;
  playbackRate: number;
  overlayText: string;
  overlayColor: string;
  musicTrackId: string;
  musicTitle: string;
  musicArtist: string;
  musicPreviewUrl: string;
  trimStartSec: number;
  trimEndSec: number;
  viewsCount: number;
  likedByIds: string[];
  commentsCount: number;
  giftsUgxTotal: number;
  boostedUntil: number;
  boostPaymentRef?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MirexTVComment {
  id: string;
  videoId: string;
  authorId: string;
  authorName: string;
  authorPhotoUrl: string;
  text: string;
  createdAt: number;
}

export interface MirexTVFollow {
  id: string;
  followerUid: string;
  targetUid: string;
  createdAt: number;
}

export interface MirexTVGift {
  id: string;
  videoId: string;
  senderUid: string;
  senderName: string;
  creatorUid: string;
  creatorName: string;
  giftKind: MirexTVGiftKind;
  amountUgx: number;
  creatorShareUgx: number;
  ownerShareUgx: number;
  paymentMethod: 'wallet' | 'momo';
  paymentRef: string;
  createdAt: number;
}

export interface MirexTVAd {
  id: string;
  title: string;
  subtitle: string;
  sponsorName: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  ctaLabel: string;
  ctaUrl: string;
  active: boolean;
  createdByUid: string;
  createdByEmail: string;
  createdAt: number;
  updatedAt: number;
}

export interface MirexTVReport {
  id: string;
  videoId: string;
  reporterUid: string;
  creatorUid: string;
  reason: string;
  createdAt: number;
}

export interface MirexOwnerLedgerEntry {
  id: string;
  source: 'gift_commission' | 'video_boost' | 'sponsored_ad';
  amountUgx: number;
  description: string;
  fromUid: string;
  videoId: string;
  paymentRef: string;
  createdAt: number;
}

export interface IncomingSharePayload {
  title: string;
  text: string;
  url: string;
  file: File | null;
  previewUrl: string;
  mimeType: string;
}


