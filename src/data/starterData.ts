import type {
  CallSession,
  Channel,
  ChannelPost,
  Community,
  Contact,
  Conversation,
  ConversationMember,
  Message,
  ScheduledCall,
  StatusUpdate,
  UserPrivate,
  UserPublic,
} from '../types/mirex';

const now = Date.now();

export const STARTER_USER_PUBLIC: UserPublic = {
  uid: 'local_me',
  displayName: 'You (Mirex)',
  about: 'Hey there! I am using Mirex.',
  photoUrl: '',
  isOnline: true,
  lastSeen: now,
  photoPrivacy: 'everyone',
  statusPrivacy: 'contacts',
  lastSeenPrivacy: 'everyone',
  createdAt: now,
  updatedAt: now,
};

export const STARTER_USER_PRIVATE: UserPrivate = {
  uid: 'local_me',
  email: '',
  phone: '',
  theme: 'light',
  mediaQuality: 'hd',
  noiseSuppression: true,
  readReceipts: true,
  archivedConvIds: [],
  favoriteContactIds: [],
  chatWallpaper: 'doodle',
  notificationSound: true,
  updatedAt: now,
};

export const STARTER_CONTACTS: Contact[] = [];

export const STARTER_PROFILES: Record<string, UserPublic> = {};

export const STARTER_CONVERSATIONS: Conversation[] = [];

export const STARTER_MEMBERS: Record<string, ConversationMember[]> = {};

export const STARTER_MESSAGES: Record<string, Message[]> = {};

export const STARTER_STATUSES: StatusUpdate[] = [];

export const STARTER_CALLS: CallSession[] = [];

export const STARTER_SCHEDULED_CALLS: ScheduledCall[] = [];

export const STARTER_CHANNELS: Channel[] = [];

export const STARTER_CHANNEL_POSTS: Record<string, ChannelPost[]> = {};

export const STARTER_COMMUNITIES: Community[] = [];
