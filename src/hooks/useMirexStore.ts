import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile as updateFirebaseAuthProfile,
  type ConfirmationResult,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  onDisconnect,
  onValue,
  ref as rtdbRef,
  remove as rtdbRemove,
  serverTimestamp as rtdbServerTimestamp,
  set as rtdbSet,
} from 'firebase/database';
import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  buildPhoneLookupCandidates,
  db,
  googleProvider,
  handleFirestoreError,
  normalizePhone,
  OperationType,
  rtdb,
  sha256Hex,
  toMillis,
} from '../lib/firebase';
import {
  parseCsvContactsFile,
  parsePhoneNumberLines,
  parseVCardFile,
  playSoftTone,
  safeId,
  showIncomingMessageBrowserNotification,
  unlockAudioContext,
} from '../lib/mediaUtils';
import {
  clearStoredGuestUser,
  getOrCreateGuestUser,
  getStoredGuestUser,
  updateStoredGuestDisplayName,
  type MirexGuestUser,
} from '../lib/guestUser';
import {
  STARTER_CALLS,
  STARTER_CHANNEL_POSTS,
  STARTER_CHANNELS,
  STARTER_COMMUNITIES,
  STARTER_CONTACTS,
  STARTER_CONVERSATIONS,
  STARTER_MEMBERS,
  STARTER_MESSAGES,
  STARTER_PROFILES,
  STARTER_SCHEDULED_CALLS,
  STARTER_STATUSES,
  STARTER_USER_PRIVATE,
  STARTER_USER_PUBLIC,
} from '../data/starterData';
import type {
  AppTheme,
  CallSession,
  Channel,
  ChannelPost,
  ChatWallpaperTheme,
  Community,
  Contact,
  Conversation,
  ConversationMember,
  DiscoverableGroup,
  MediaQuality,
  Message,
  PhotoItem,
  PrivacyLevel,
  ScheduledCall,
  StarredMessageItem,
  StatusUpdate,
  UserPrivate,
  UserPublic,
} from '../types/mirex';

const LOCAL_STORAGE_KEY = 'mirex_local_workspace_v3';
const STATUS_TTL_MS = 24 * 60 * 60 * 1000;
const CLOUD_READ_STORAGE_KEY = 'mirex_cloud_last_read_v1';
const DRAFT_STORAGE_KEY = 'mirex_drafts_v1';
const VERIFICATION_INBOX_KEY = 'mirex_verification_inbox_v1';
const DELETED_FOR_ME_KEY = 'mirex_deleted_for_me_v1';
const USER_PREFS_BY_UID_KEY = 'mirex_prefs_by_uid_v1';
const CLOUD_SNAPSHOT_CACHE_KEY = 'mirex_cloud_snapshot_v1';

interface CloudSnapshotCache {
  uid: string;
  userPublic: UserPublic | null;
  userPrivate: UserPrivate | null;
  contacts: Contact[];
  conversations: Conversation[];
  messagesByConv: Record<string, Message[]>;
  profiles: Record<string, UserPublic>;
  calls: CallSession[];
  savedAt: number;
}

function loadCloudSnapshotCache(): CloudSnapshotCache | null {
  try {
    const raw = localStorage.getItem(CLOUD_SNAPSHOT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudSnapshotCache;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.uid !== 'string' || !parsed.uid) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface PerUidPrefs {
  blockedUids?: string[];
  mutedConvIds?: string[];
  pinnedConvIds?: string[];
  deletedConvIds?: string[];
  clearedBeforeByConv?: Record<string, number>;
  musicWhileChatting?: boolean;
}

function loadUserPrefsByUidMap(): Record<string, PerUidPrefs> {
  try {
    const raw = localStorage.getItem(USER_PREFS_BY_UID_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PerUidPrefs>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const isLocalOnlyConvId = (id?: string | null): boolean =>
  Boolean(id && (id.startsWith('conv_') || id.startsWith('sys_')));

interface LocalWorkspace {
  userPublic: UserPublic;
  userPrivate: UserPrivate;
  contacts: Contact[];
  conversations: Conversation[];
  membersByConv: Record<string, ConversationMember[]>;
  messagesByConv: Record<string, Message[]>;
  statuses: StatusUpdate[];
  calls: CallSession[];
  scheduledCalls: ScheduledCall[];
  extraPhotos: PhotoItem[];
  channels: Channel[];
  channelPostsById: Record<string, ChannelPost[]>;
  communities: Community[];
  starredMessages: StarredMessageItem[];
}

function applyGuestIdentityToWorkspace(
  ws: LocalWorkspace,
  guest: MirexGuestUser
): LocalWorkspace {
  const prevUid = ws.userPublic.uid || 'local_me';
  const remapId = (id: string) =>
    id === 'local_me' || id === prevUid ? guest.uid : id;
  const shouldSetName =
    !ws.userPublic.displayName ||
    ws.userPublic.displayName === 'You (Mirex)' ||
    ws.userPublic.displayName === 'Mirex User' ||
    prevUid === 'local_me';

  const nextName = shouldSetName ? guest.displayName : ws.userPublic.displayName;

  const nextMembersByConv: Record<string, ConversationMember[]> = {};
  for (const [cid, list] of Object.entries(ws.membersByConv || {})) {
    nextMembersByConv[cid] = list.map((m) =>
      m.uid === 'local_me' || m.uid === prevUid
        ? { ...m, uid: guest.uid, displayName: nextName }
        : m
    );
  }

  const nextMessagesByConv: Record<string, Message[]> = {};
  for (const [cid, list] of Object.entries(ws.messagesByConv || {})) {
    nextMessagesByConv[cid] = list.map((msg) => {
      let reactions = msg.reactions;
      if (reactions && (reactions.local_me || reactions[prevUid])) {
        reactions = { ...reactions };
        const val = reactions[prevUid] || reactions.local_me;
        delete reactions.local_me;
        delete reactions[prevUid];
        if (val) reactions[guest.uid] = val;
      }
      return msg.senderId === 'local_me' || msg.senderId === prevUid
        ? { ...msg, senderId: guest.uid, senderName: nextName, reactions }
        : { ...msg, reactions };
    });
  }

  return {
    ...ws,
    userPublic: {
      ...ws.userPublic,
      uid: guest.uid,
      displayName: nextName,
      isOnline: true,
      updatedAt: Date.now(),
    },
    userPrivate: {
      ...ws.userPrivate,
      uid: guest.uid,
    },
    contacts: (ws.contacts || []).map((c) => ({
      ...c,
      ownerId: remapId(c.ownerId),
    })),
    conversations: (ws.conversations || []).map((c) => ({
      ...c,
      creatorId: remapId(c.creatorId),
      participantIds: c.participantIds.map(remapId),
      adminIds: c.adminIds.map(remapId),
      lastMessageSenderId: remapId(c.lastMessageSenderId),
    })),
    membersByConv: nextMembersByConv,
    messagesByConv: nextMessagesByConv,
    statuses: (ws.statuses || []).map((s) => ({
      ...s,
      authorId: remapId(s.authorId),
      visibleToIds: s.visibleToIds.map(remapId),
      viewerIds: s.viewerIds.map(remapId),
    })),
    calls: (ws.calls || []).map((call) => ({
      ...call,
      hostId: remapId(call.hostId),
      participantIds: call.participantIds.map(remapId),
    })),
    scheduledCalls: ws.scheduledCalls || [],
    channels: (ws.channels || []).map((ch) => ({
      ...ch,
      creatorId: remapId(ch.creatorId),
      followerIds: ch.followerIds.map(remapId),
    })),
    communities: (ws.communities || []).map((com) => ({
      ...com,
      creatorId: remapId(com.creatorId),
      memberIds: com.memberIds.map(remapId),
      adminIds: com.adminIds.map(remapId),
    })),
  };
}

function loadLocalWorkspace(): LocalWorkspace {
  let baseWs: LocalWorkspace = {
    userPublic: STARTER_USER_PUBLIC,
    userPrivate: STARTER_USER_PRIVATE,
    contacts: STARTER_CONTACTS,
    conversations: STARTER_CONVERSATIONS,
    membersByConv: STARTER_MEMBERS,
    messagesByConv: STARTER_MESSAGES,
    statuses: STARTER_STATUSES,
    calls: STARTER_CALLS,
    scheduledCalls: STARTER_SCHEDULED_CALLS,
    extraPhotos: [],
    channels: STARTER_CHANNELS,
    channelPostsById: STARTER_CHANNEL_POSTS,
    communities: STARTER_COMMUNITIES,
    starredMessages: [],
  };

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalWorkspace;
      if (parsed && parsed.userPublic && Array.isArray(parsed.conversations)) {
        baseWs = {
          ...parsed,
          membersByConv: {
            ...STARTER_MEMBERS,
            ...(parsed.membersByConv || {}),
          },
          scheduledCalls: parsed.scheduledCalls || [],
          channels: parsed.channels || STARTER_CHANNELS,
          channelPostsById: parsed.channelPostsById || STARTER_CHANNEL_POSTS,
          communities: parsed.communities || STARTER_COMMUNITIES,
          starredMessages: parsed.starredMessages || [],
        };
      }
    }
  } catch {
    // Fallback to default starter state
  }

  const savedGuest = getStoredGuestUser();
  if (savedGuest) {
    return applyGuestIdentityToWorkspace(baseWs, savedGuest);
  }
  return baseWs;
}

function loadCloudReadMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(CLOUD_READ_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function loadDraftsMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.length > 0) {
        clean[key] = value.slice(0, 2000);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

interface VerificationInboxEntry {
  conv: Conversation;
  messages: Message[];
}

function loadVerificationInboxMap(): Record<string, VerificationInboxEntry> {
  try {
    const raw = localStorage.getItem(VERIFICATION_INBOX_KEY);
    return raw ? (JSON.parse(raw) as Record<string, VerificationInboxEntry>) : {};
  } catch {
    return {};
  }
}

function loadDeletedForMeMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(DELETED_FOR_ME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, string[]> = {};
    for (const [uid, list] of Object.entries(parsed)) {
      if (Array.isArray(list)) {
        clean[uid] = list.filter((id): id is string => typeof id === 'string');
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/invalid-phone-number':
      return 'Enter a full phone number with country code (e.g. +14155550199).';
    case 'auth/invalid-verification-code':
      return 'That 6-digit SMS code is invalid. Please double-check and try again.';
    case 'auth/code-expired':
      return 'Verification code expired. Please request a new SMS code.';
    case 'auth/operation-not-allowed':
      return 'Enable this sign-in provider (Email/Password or Phone) in your Firebase Console Authentication settings.';
    case 'auth/unauthorized-domain':
      return 'Add this app domain to Firebase Console -> Authentication -> Settings -> Authorized domains.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function useMirexStore() {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [guestUser, setGuestUser] = useState<MirexGuestUser | null>(() => getStoredGuestUser());
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [localWs, setLocalWs] = useState<LocalWorkspace>(() => loadLocalWorkspace());
  const [cloudReadAtByConv, setCloudReadAtByConv] = useState<Record<string, number>>(() =>
    loadCloudReadMap()
  );
  const [draftsByConv, setDraftsByConv] = useState<Record<string, string>>(() =>
    loadDraftsMap()
  );
  const [verificationInboxByUid, setVerificationInboxByUid] = useState<
    Record<string, VerificationInboxEntry>
  >(() => loadVerificationInboxMap());
  const [deletedForMeByUid, setDeletedForMeByUid] = useState<Record<string, string[]>>(() =>
    loadDeletedForMeMap()
  );
  const [userPrefsByUid, setUserPrefsByUid] = useState<Record<string, PerUidPrefs>>(() =>
    loadUserPrefsByUidMap()
  );

  // Temporary signup seed (displayName + optional phone) applied during initial profile creation
  const signupSeedRef = useRef<{ displayName?: string; phone?: string } | null>(null);
  const pendingVerifyMethodRef = useRef<'google' | 'phone' | 'email' | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const lastConvPingRef = useRef<Record<string, number>>({});
  const initializedConvFeedRef = useRef(false);
  const initializedMsgConvsRef = useRef<Set<string>>(new Set());
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const lastChimeByConvRef = useRef<Record<string, number>>({});
  const notificationSoundRef = useRef(true);
  const autoDirCheckedUidRef = useRef<string | null>(null);
  const typingWriteAtRef = useRef<Record<string, number>>({});

  const [initialCloudSnapshot] = useState<CloudSnapshotCache | null>(() =>
    loadCloudSnapshotCache()
  );
  const [cachedCloudUid, setCachedCloudUid] = useState<string | null>(
    () => initialCloudSnapshot?.uid || null
  );

  // Firestore-backed live state when signed in (hydrated immediately from localStorage cache)
  const [cloudUserPublic, setCloudUserPublic] = useState<UserPublic | null>(
    () => initialCloudSnapshot?.userPublic || null
  );
  const [cloudUserPrivate, setCloudUserPrivate] = useState<UserPrivate | null>(
    () => initialCloudSnapshot?.userPrivate || null
  );
  const [cloudContacts, setCloudContacts] = useState<Contact[]>(() =>
    Array.isArray(initialCloudSnapshot?.contacts) ? initialCloudSnapshot.contacts : []
  );
  const [cloudConversations, setCloudConversations] = useState<Conversation[]>(() =>
    Array.isArray(initialCloudSnapshot?.conversations) ? initialCloudSnapshot.conversations : []
  );
  const [cloudStatuses, setCloudStatuses] = useState<StatusUpdate[]>([]);
  const [cloudCalls, setCloudCalls] = useState<CallSession[]>(() =>
    Array.isArray(initialCloudSnapshot?.calls) ? initialCloudSnapshot.calls : []
  );
  const [cloudChannels, setCloudChannels] = useState<Channel[]>([]);
  const [cloudChannelPostsById, setCloudChannelPostsById] = useState<Record<string, ChannelPost[]>>({});
  const [cloudCommunities, setCloudCommunities] = useState<Community[]>([]);
  const [cloudMessagesByConv, setCloudMessagesByConv] = useState<Record<string, Message[]>>(() =>
    initialCloudSnapshot?.messagesByConv && typeof initialCloudSnapshot.messagesByConv === 'object'
      ? initialCloudSnapshot.messagesByConv
      : {}
  );
  const [cloudMembersByConv, setCloudMembersByConv] = useState<Record<string, ConversationMember[]>>({});
  const [cloudProfiles, setCloudProfiles] = useState<Record<string, UserPublic>>(() =>
    initialCloudSnapshot?.profiles && typeof initialCloudSnapshot.profiles === 'object'
      ? initialCloudSnapshot.profiles
      : {}
  );
  const [cloudDirectoryUsers, setCloudDirectoryUsers] = useState<UserPublic[]>([]);
  const [rtdbPresenceByUid, setRtdbPresenceByUid] = useState<
    Record<string, { state: 'online' | 'offline'; lastChanged: number }>
  >({});
  const [typingUsersByConv, setTypingUsersByConv] = useState<
    Record<string, Array<{ uid: string; displayName: string; updatedAt: number }>>
  >({});
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [forcedUnreadByConv, setForcedUnreadByConv] = useState<Record<string, number>>({});
  const [activeUnreadBanner, setActiveUnreadBanner] = useState<{
    convId: string;
    firstUnreadMsgId: string;
    count: number;
  } | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  activeConvIdRef.current = activeConvId;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  useEffect(() => {
    unlockAudioContext();
  }, []);

  const mutedConvSetRef = useRef<Set<string>>(new Set());

  const notifyReceivedMessage = useCallback(
    (params: {
      convId: string;
      convTitle?: string;
      senderName: string;
      previewText: string;
    }) => {
      if (mutedConvSetRef.current.has(params.convId)) return;
      const now = Date.now();
      const lastChime = lastChimeByConvRef.current[params.convId] || 0;
      if (now - lastChime < 750) return;
      lastChimeByConvRef.current[params.convId] = now;

      if (notificationSoundRef.current) {
        playSoftTone('receive');
      }

      const cleanPreview = (params.previewText || 'New message').trim().slice(0, 72);
      const senderLabel = params.senderName || params.convTitle || 'New message';

      if (params.convId !== activeConvIdRef.current) {
        notify(`${senderLabel}: ${cleanPreview}`);
      }

      showIncomingMessageBrowserNotification({
        title: params.convTitle || senderLabel,
        body:
          params.convTitle && params.convTitle !== senderLabel
            ? `${senderLabel}: ${cleanPreview}`
            : cleanPreview,
        tag:
          params.convId !== activeConvIdRef.current
            ? `mirex-msg-${params.convId}`
            : undefined,
      });
    },
    [notify]
  );

  // Persist local workspace
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localWs));
    } catch {
      // Ignore quota errors
    }
  }, [localWs]);

  useEffect(() => {
    try {
      localStorage.setItem(CLOUD_READ_STORAGE_KEY, JSON.stringify(cloudReadAtByConv));
    } catch {
      // Ignore quota errors
    }
  }, [cloudReadAtByConv]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftsByConv));
    } catch {
      // Ignore quota errors
    }
  }, [draftsByConv]);

  useEffect(() => {
    try {
      localStorage.setItem(
        VERIFICATION_INBOX_KEY,
        JSON.stringify(verificationInboxByUid)
      );
    } catch {
      // Ignore quota errors
    }
  }, [verificationInboxByUid]);

  useEffect(() => {
    try {
      localStorage.setItem(DELETED_FOR_ME_KEY, JSON.stringify(deletedForMeByUid));
    } catch {
      // Ignore quota errors
    }
  }, [deletedForMeByUid]);

  useEffect(() => {
    try {
      localStorage.setItem(USER_PREFS_BY_UID_KEY, JSON.stringify(userPrefsByUid));
    } catch {
      // Ignore quota errors
    }
  }, [userPrefsByUid]);

  const deliverVerificationMessage = useCallback(
    (params: {
      uid: string;
      method: 'google' | 'phone' | 'email';
      displayName: string;
      email?: string;
      phone?: string;
      emailVerified?: boolean;
      forceNewMessage?: boolean;
    }) => {
      if (!params.uid) return;
      const convId = `sys_mirex_verification_${params.uid}`;
      const nowMs = Date.now();
      const methodLabel =
        params.method === 'google'
          ? 'Google Account'
          : params.method === 'phone'
          ? 'Phone SMS OTP'
          : params.emailVerified
          ? 'Verified Email'
          : 'Email (Verification Link Sent)';

      const detailLines = [
        `✅ Mirex Verification Message`,
        ``,
        `Hello ${params.displayName || 'there'}, your sign-in is confirmed.`,
        `• Method: ${methodLabel}`,
        params.email ? `• Email: ${params.email}` : '',
        params.phone ? `• Phone: ${params.phone}` : '',
        params.method === 'email' && !params.emailVerified
          ? `• Action: Open the verification email in your inbox to verify your email address.`
          : `• Status: Verified & Ready for live encrypted chats, voice & video calls`,
        `• Signed in at: ${new Date(nowMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
      ]
        .filter((line) => line !== undefined)
        .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
        .join('\n');

      const summary =
        params.method === 'google'
          ? `Verified via Google (${params.email || 'Account ready'})`
          : params.method === 'phone'
          ? `Verified phone ${params.phone || ''}`.trim()
          : params.emailVerified
          ? `Verified email (${params.email || ''})`
          : `Verification email sent to ${params.email || 'your inbox'}`;

      let didDeliver = false;
      setVerificationInboxByUid((prev) => {
        const existing = prev[params.uid];
        if (existing && !params.forceNewMessage) {
          return prev;
        }
        didDeliver = true;
        const msgId = `msg_verify_${nowMs}`;
        const newMsg: Message = {
          id: msgId,
          conversationId: convId,
          senderId: 'mirex_official',
          senderName: 'Mirex Verification',
          type: 'text',
          text: detailLines,
          mediaUrl: '',
          callType: '',
          callDurationSec: 0,
          createdAt: nowMs,
        };
        const nextConv: Conversation = {
          id: convId,
          type: 'direct',
          title: 'Mirex Verification',
          description: 'Official Mirex account verification & security alerts',
          photoUrl: '',
          creatorId: 'mirex_official',
          participantIds: [params.uid, 'mirex_official'],
          adminIds: ['mirex_official'],
          lastMessageText: summary.slice(0, 500),
          lastMessageSenderId: 'mirex_official',
          lastMessageAt: nowMs,
          unreadCount: 1,
          createdAt: existing?.conv.createdAt || nowMs,
          updatedAt: nowMs,
        };
        return {
          ...prev,
          [params.uid]: {
            conv: nextConv,
            messages: [...(existing?.messages || []), newMsg].slice(-20),
          },
        };
      });

      if (didDeliver || params.forceNewMessage) {
        if (notificationSoundRef.current) {
          playSoftTone('receive');
        }
        showIncomingMessageBrowserNotification({
          title: 'Mirex Verification',
          body: summary,
        });
      }
    },
    []
  );

  const setDraftForConv = useCallback((convId: string, rawText: string) => {
    if (!convId) return;
    const nextText = rawText.slice(0, 2000);
    setDraftsByConv((prev) => {
      if (nextText.length === 0) {
        if (!(convId in prev)) return prev;
        const copy = { ...prev };
        delete copy[convId];
        return copy;
      }
      if (prev[convId] === nextText) return prev;
      return { ...prev, [convId]: nextText };
    });
  }, []);

  // Listen for Firebase Auth state & mobile redirect completion
  useEffect(() => {
    void getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          pendingVerifyMethodRef.current = 'google';
          notify('Verified with Google · Welcome to Mirex');
        }
      })
      .catch((err) => {
        const msg = formatAuthError(err);
        setAuthError(msg);
      });

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCachedCloudUid((prevCached) => {
          if (prevCached) {
            setCloudUserPublic(null);
            setCloudUserPrivate(null);
            setCloudContacts([]);
            setCloudConversations([]);
            setCloudMessagesByConv({});
            setCloudCalls([]);
            setCloudProfiles({});
          }
          return null;
        });
        try {
          localStorage.removeItem(CLOUD_SNAPSHOT_CACHE_KEY);
        } catch {
          // Ignore
        }
        return;
      }

      setCachedCloudUid((prevCached) => {
        if (prevCached && prevCached !== user.uid) {
          setCloudUserPublic(null);
          setCloudUserPrivate(null);
          setCloudContacts([]);
          setCloudConversations([]);
          setCloudMessagesByConv({});
          setCloudCalls([]);
          setCloudProfiles({});
          try {
            localStorage.removeItem(CLOUD_SNAPSHOT_CACHE_KEY);
          } catch {
            // Ignore
          }
        }
        return user.uid;
      });

      clearStoredGuestUser();
      setGuestUser(null);
      if (!user.isAnonymous) {
        const providerId = user.providerData?.[0]?.providerId || '';
        const inferredMethod: 'google' | 'phone' | 'email' =
          pendingVerifyMethodRef.current ||
          (providerId === 'phone' || user.phoneNumber
            ? 'phone'
            : providerId === 'password'
            ? 'email'
            : 'google');
        const forceNew = Boolean(pendingVerifyMethodRef.current);
        pendingVerifyMethodRef.current = null;
        deliverVerificationMessage({
          uid: user.uid,
          method: inferredMethod,
          displayName:
            user.displayName ||
            signupSeedRef.current?.displayName ||
            user.email?.split('@')[0] ||
            user.phoneNumber ||
            'Mirex User',
          email: user.email || '',
          phone: user.phoneNumber || signupSeedRef.current?.phone || '',
          emailVerified: user.emailVerified,
          forceNewMessage: forceNew,
        });
      }
    });
    return () => unsub();
  }, [deliverVerificationMessage, notify]);

  // Persist lightweight cloud snapshot (chats, messages, contacts, profile) for instant cold-boot & offline startup
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    const timer = window.setTimeout(() => {
      try {
        const recentConvs = cloudConversations.slice(0, 50);
        const trimmedMsgs: Record<string, Message[]> = {};
        recentConvs.slice(0, 25).forEach((conv) => {
          const list = cloudMessagesByConv[conv.id];
          if (Array.isArray(list) && list.length > 0) {
            trimmedMsgs[conv.id] = list.slice(-25).map((m) =>
              m.mediaUrl && m.mediaUrl.length > 32768 ? { ...m, mediaUrl: '' } : m
            );
          }
        });
        const trimmedProfiles: Record<string, UserPublic> = {};
        Object.entries(cloudProfiles)
          .slice(0, 80)
          .forEach(([pid, prof]) => {
            trimmedProfiles[pid] =
              prof.photoUrl && prof.photoUrl.length > 24576
                ? { ...prof, photoUrl: '' }
                : prof;
          });
        const cleanUserPublic =
          cloudUserPublic && cloudUserPublic.photoUrl && cloudUserPublic.photoUrl.length > 48000
            ? { ...cloudUserPublic, photoUrl: '' }
            : cloudUserPublic;
        const snapshot: CloudSnapshotCache = {
          uid: firebaseUser.uid,
          userPublic: cleanUserPublic,
          userPrivate: cloudUserPrivate,
          contacts: cloudContacts.slice(0, 100),
          conversations: recentConvs,
          messagesByConv: trimmedMsgs,
          profiles: trimmedProfiles,
          calls: cloudCalls.slice(0, 30),
          savedAt: Date.now(),
        };
        localStorage.setItem(CLOUD_SNAPSHOT_CACHE_KEY, JSON.stringify(snapshot));
      } catch {
        // Ignore storage quota errors
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    firebaseUser?.uid,
    cloudUserPublic,
    cloudUserPrivate,
    cloudContacts,
    cloudConversations,
    cloudMessagesByConv,
    cloudProfiles,
    cloudCalls,
  ]);

  const isCloudMode = Boolean(firebaseUser);
  const useCloudRead = isCloudMode || (!authReady && Boolean(cachedCloudUid));
  const isGuest = Boolean(firebaseUser ? firebaseUser.isAnonymous : guestUser);
  const currentUid =
    firebaseUser?.uid || (!authReady && cachedCloudUid ? cachedCloudUid : localWs.userPublic.uid);
  const userPublic = useCloudRead
    ? cloudUserPublic || {
        ...STARTER_USER_PUBLIC,
        uid: currentUid,
        displayName:
          firebaseUser?.displayName ||
          signupSeedRef.current?.displayName ||
          firebaseUser?.email?.split('@')[0] ||
          firebaseUser?.phoneNumber ||
          'Mirex User',
        photoUrl: firebaseUser?.photoURL || '',
      }
    : localWs.userPublic;
  const currentUidPrefs = userPrefsByUid[currentUid] || {};
  const userPrivate: UserPrivate = useCloudRead
    ? {
        ...(cloudUserPrivate || {
          ...STARTER_USER_PRIVATE,
          uid: currentUid,
          email: firebaseUser?.email || '',
          phone: firebaseUser?.phoneNumber || signupSeedRef.current?.phone || '',
        }),
        chatWallpaper: localWs.userPrivate.chatWallpaper || 'doodle',
        favoriteContactIds: localWs.userPrivate.favoriteContactIds || [],
        notificationSound: localWs.userPrivate.notificationSound !== false,
        blockedUids: currentUidPrefs.blockedUids || [],
        mutedConvIds: currentUidPrefs.mutedConvIds || [],
        pinnedConvIds: currentUidPrefs.pinnedConvIds || [],
        deletedConvIds: currentUidPrefs.deletedConvIds || [],
        clearedBeforeByConv: currentUidPrefs.clearedBeforeByConv || {},
        musicWhileChatting: currentUidPrefs.musicWhileChatting ?? true,
      }
    : {
        ...localWs.userPrivate,
        notificationSound: localWs.userPrivate.notificationSound !== false,
        blockedUids: currentUidPrefs.blockedUids || localWs.userPrivate.blockedUids || [],
        mutedConvIds: currentUidPrefs.mutedConvIds || localWs.userPrivate.mutedConvIds || [],
        pinnedConvIds: currentUidPrefs.pinnedConvIds || localWs.userPrivate.pinnedConvIds || [],
        deletedConvIds: currentUidPrefs.deletedConvIds || localWs.userPrivate.deletedConvIds || [],
        clearedBeforeByConv:
          currentUidPrefs.clearedBeforeByConv || localWs.userPrivate.clearedBeforeByConv || {},
        musicWhileChatting:
          currentUidPrefs.musicWhileChatting ?? localWs.userPrivate.musicWhileChatting ?? true,
      };
  notificationSoundRef.current = userPrivate.notificationSound !== false;
  mutedConvSetRef.current = new Set(userPrivate.mutedConvIds || []);

  const updateCurrentUidPrefs = useCallback(
    (updater: (prev: PerUidPrefs) => PerUidPrefs) => {
      setUserPrefsByUid((prev) => ({
        ...prev,
        [currentUid]: updater(prev[currentUid] || {}),
      }));
    },
    [currentUid]
  );

  // Apply theme class cleanly to documentElement
  useEffect(() => {
    const theme: AppTheme = userPrivate.theme || 'light';
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [userPrivate.theme]);

  // Ensure cloud user profile, directory hashes & live online presence heartbeat run
  useEffect(() => {
    if (!firebaseUser) return;
    let cancelled = false;

    const bootstrapUser = async () => {
      const uid = firebaseUser.uid;
      const publicRef = doc(db, 'users', uid);
      const privateRef = doc(db, 'users', uid, 'private', 'info');

      try {
        const snap = await getDoc(publicRef);
        const seed = signupSeedRef.current;
        const displayName = (
          seed?.displayName ||
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          firebaseUser.phoneNumber ||
          'Mirex User'
        )
          .trim()
          .slice(0, 80);
        const photoUrl = (firebaseUser.photoURL || '').slice(0, 300000);
        const email = (firebaseUser.email || '').trim().slice(0, 160);
        const phone = (seed?.phone || firebaseUser.phoneNumber || '').trim().slice(0, 32);

        let effectiveName = displayName;
        let effectiveAbout = 'Hey there! I am using Mirex.';
        let effectivePhoto = photoUrl;
        let effectivePhone = phone;

        if (!snap.exists()) {
          await setDoc(publicRef, {
            uid,
            displayName: effectiveName,
            about: effectiveAbout,
            photoUrl: effectivePhoto,
            isOnline: true,
            lastSeen: serverTimestamp(),
            photoPrivacy: 'everyone',
            statusPrivacy: 'contacts',
            lastSeenPrivacy: 'everyone',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(privateRef, {
            uid,
            email,
            phone: effectivePhone,
            theme: localWs.userPrivate.theme || 'light',
            mediaQuality: localWs.userPrivate.mediaQuality || 'hd',
            noiseSuppression: true,
            readReceipts: true,
            archivedConvIds: [],
            updatedAt: serverTimestamp(),
          });
        } else {
          const pData = snap.data();
          const existingName = (pData?.displayName as string) || '';
          const shouldApplySeedName =
            Boolean(seed?.displayName) &&
            (!existingName || existingName === 'Mirex User' || existingName.startsWith('Guest_'));
          effectiveName = (
            shouldApplySeedName ? seed!.displayName! : existingName || effectiveName
          ).slice(0, 80);
          effectiveAbout = ((pData?.about as string) || effectiveAbout).slice(0, 160);
          effectivePhoto = ((pData?.photoUrl as string) || effectivePhoto).slice(0, 300000);

          await updateDoc(publicRef, {
            ...(shouldApplySeedName ? { displayName: effectiveName } : {}),
            isOnline: true,
            lastSeen: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const privSnap = await getDoc(privateRef);
          if (!privSnap.exists()) {
            await setDoc(privateRef, {
              uid,
              email,
              phone: effectivePhone,
              theme: localWs.userPrivate.theme || 'light',
              mediaQuality: localWs.userPrivate.mediaQuality || 'hd',
              noiseSuppression: true,
              readReceipts: true,
              archivedConvIds: [],
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingPhone = (privSnap.data()?.phone as string) || '';
            effectivePhone = (existingPhone || effectivePhone).slice(0, 32);
            if (!existingPhone && effectivePhone) {
              await updateDoc(privateRef, {
                phone: effectivePhone,
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }
          }
        }

        if (email && !cancelled) {
          const emailHash = await sha256Hex(email);
          await setDoc(doc(db, 'directory_hashes', emailHash), {
            uid,
            displayName: effectiveName,
            about: effectiveAbout,
            photoUrl: effectivePhoto,
            updatedAt: serverTimestamp(),
          });
        }

        const phoneCandidates = buildPhoneLookupCandidates(effectivePhone);
        if (phoneCandidates.length > 0 && !cancelled) {
          await Promise.all(
            phoneCandidates.map(async (candidate) => {
              const phoneHash = await sha256Hex(candidate);
              await setDoc(doc(db, 'directory_hashes', phoneHash), {
                uid,
                displayName: effectiveName,
                about: effectiveAbout,
                photoUrl: effectivePhoto,
                updatedAt: serverTimestamp(),
              });
            })
          );
        }

        signupSeedRef.current = null;
      } catch (err) {
        console.error('Bootstrap user profile error:', err);
      }
    };

    void bootstrapUser();

    const syncPresence = (online: boolean) => {
      if (!auth.currentUser) return;
      const uid = auth.currentUser.uid;
      void updateDoc(doc(db, 'users', uid), {
        isOnline: online,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };

    const handleVisibility = () => {
      syncPresence(document.visibilityState === 'visible');
    };

    const handleUnload = () => {
      syncPresence(false);
    };

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncPresence(true);
      }
    }, 25_000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [firebaseUser, localWs.userPrivate.mediaQuality, localWs.userPrivate.theme]);

  // Optional Firebase Realtime Database .info/connected + onDisconnect instant presence
  useEffect(() => {
    if (!firebaseUser || !rtdb) return;
    const uid = firebaseUser.uid;
    const connectedRef = rtdbRef(rtdb, '.info/connected');
    const userStatusRef = rtdbRef(rtdb, `status/${uid}`);

    const unsub = onValue(connectedRef, (snap) => {
      if (snap.val() === true) {
        void onDisconnect(userStatusRef)
          .set({ state: 'offline', lastChanged: rtdbServerTimestamp() })
          .then(() =>
            rtdbSet(userStatusRef, { state: 'online', lastChanged: rtdbServerTimestamp() })
          )
          .catch(() => {});
      }
    });

    return () => {
      unsub();
      void rtdbSet(userStatusRef, {
        state: 'offline',
        lastChanged: rtdbServerTimestamp(),
      }).catch(() => {});
    };
  }, [firebaseUser]);

  // Cloud Firestore real-time listeners
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;

    const unsubPub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setCloudUserPublic({
          uid: d.uid,
          displayName: d.displayName,
          about: d.about,
          photoUrl: d.photoUrl,
          isOnline: Boolean(d.isOnline),
          lastSeen: toMillis(d.lastSeen),
          photoPrivacy: d.photoPrivacy || 'everyone',
          statusPrivacy: d.statusPrivacy || 'contacts',
          lastSeenPrivacy: d.lastSeenPrivacy || 'everyone',
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubPriv = onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setCloudUserPrivate({
          uid: d.uid,
          email: d.email || '',
          phone: d.phone || '',
          theme: d.theme === 'dark' ? 'dark' : 'light',
          mediaQuality: d.mediaQuality === 'standard' ? 'standard' : 'hd',
          noiseSuppression: d.noiseSuppression !== false,
          readReceipts: d.readReceipts !== false,
          archivedConvIds: Array.isArray(d.archivedConvIds)
            ? d.archivedConvIds.filter((x: unknown): x is string => typeof x === 'string')
            : [],
          updatedAt: toMillis(d.updatedAt),
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`)
    );

    const contactsPath = `users/${uid}/contacts`;
    const unsubContacts = onSnapshot(
      query(collection(db, contactsPath), orderBy('name', 'asc')),
      (snap) => {
        setCloudContacts(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              ownerId: d.ownerId,
              name: d.name,
              phone: d.phone || '',
              email: d.email || '',
              linkedUid: d.linkedUid || '',
              photoUrl: d.photoUrl || '',
              source: d.source || 'manual',
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, contactsPath)
    );

    const unsubConvs = onSnapshot(
      query(
        collection(db, 'conversations'),
        where('participantIds', 'array-contains', uid)
      ),
      (snap) => {
        const wasInitialized = initializedConvFeedRef.current;
        const list = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            const convId = d.id;
            const lastAt = toMillis(d.lastMessageAt);
            const senderId = d.lastMessageSenderId || '';
            const prevPing = lastConvPingRef.current[convId] || 0;
            if (wasInitialized && lastAt > prevPing && senderId && senderId !== uid) {
              notifyReceivedMessage({
                convId,
                convTitle: d.title || 'New message',
                senderName: d.title || 'New message',
                previewText: d.lastMessageText || 'New message',
              });
            }
            lastConvPingRef.current[convId] = lastAt;

            return {
              id: convId,
              type: d.type,
              title: d.title,
              description: d.description || '',
              photoUrl: d.photoUrl || '',
              creatorId: d.creatorId,
              participantIds: d.participantIds || [],
              adminIds: d.adminIds || [],
              lastMessageText: d.lastMessageText || '',
              lastMessageSenderId: senderId,
              lastMessageAt: lastAt,
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            } as Conversation;
          })
          .sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        initializedConvFeedRef.current = true;
        setCloudConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    const unsubStatuses = onSnapshot(
      query(
        collection(db, 'statuses'),
        where('visibleToIds', 'array-contains', uid)
      ),
      (snap) => {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const list = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              authorId: d.authorId,
              authorName: d.authorName,
              authorPhotoUrl: d.authorPhotoUrl || '',
              type: d.type,
              mediaUrl: d.mediaUrl || '',
              caption: d.caption || '',
              bgColor: d.bgColor || '#075E54',
              visibleToIds: d.visibleToIds || [],
              viewerIds: d.viewerIds || [],
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            } as StatusUpdate;
          })
          .filter((s) => s.createdAt >= cutoff)
          .sort((a, b) => b.createdAt - a.createdAt);
        setCloudStatuses(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'statuses')
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('participantIds', 'array-contains', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              conversationId: d.conversationId,
              hostId: d.hostId,
              hostName: d.hostName,
              title: d.title,
              type: d.type,
              mode: d.mode,
              status: d.status,
              participantIds: d.participantIds || [],
              activeParticipantIds: d.activeParticipantIds || [],
              durationSec: Number(d.durationSec || 0),
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            } as CallSession;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setCloudCalls(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls')
    );

    const unsubChannels = onSnapshot(
      query(collection(db, 'channels'), where('isPublic', '==', true)),
      (snap) => {
        const list = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              title: d.title,
              description: d.description || '',
              photoUrl: d.photoUrl || '',
              creatorId: d.creatorId,
              followerIds: d.followerIds || [],
              isPublic: Boolean(d.isPublic),
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            } as Channel;
          })
          .sort((a, b) => b.updatedAt - a.updatedAt);
        setCloudChannels(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'channels')
    );

    const unsubCommunities = onSnapshot(
      query(collection(db, 'communities'), where('memberIds', 'array-contains', uid)),
      (snap) => {
        const list = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              title: d.title,
              description: d.description || '',
              photoUrl: d.photoUrl || '',
              creatorId: d.creatorId,
              memberIds: d.memberIds || [],
              adminIds: d.adminIds || [],
              groupIds: d.groupIds || [],
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            } as Community;
          })
          .sort((a, b) => b.updatedAt - a.updatedAt);
        setCloudCommunities(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'communities')
    );

    const unsubDirectory = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list: UserPublic[] = [];
        const profileUpdates: Record<string, UserPublic> = {};
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data();
          if (!d?.uid || d.uid === uid) return;
          const prof: UserPublic = {
            uid: d.uid,
            displayName: d.displayName || 'Mirex User',
            about: d.about || '',
            photoUrl: d.photoUrl || '',
            isOnline: Boolean(d.isOnline),
            lastSeen: toMillis(d.lastSeen),
            photoPrivacy: d.photoPrivacy || 'everyone',
            statusPrivacy: d.statusPrivacy || 'contacts',
            lastSeenPrivacy: d.lastSeenPrivacy || 'everyone',
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          };
          list.push(prof);
          profileUpdates[prof.uid] = prof;
        });
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setCloudDirectoryUsers(list);
        if (Object.keys(profileUpdates).length > 0) {
          setCloudProfiles((prev) => ({ ...profileUpdates, ...prev }));
        }
      },
      () => {}
    );

    return () => {
      unsubPub();
      unsubPriv();
      unsubContacts();
      unsubConvs();
      unsubStatuses();
      unsubCalls();
      unsubChannels();
      unsubCommunities();
      unsubDirectory();
      initializedConvFeedRef.current = false;
      lastConvPingRef.current = {};
    };
  }, [firebaseUser, notifyReceivedMessage]);

  // Listen to posts for active cloud channel
  useEffect(() => {
    if (!firebaseUser || !activeChannelId || activeChannelId.startsWith('ch_')) return;
    const postPath = `channels/${activeChannelId}/posts`;
    const unsub = onSnapshot(
      query(collection(db, postPath), orderBy('createdAt', 'asc')),
      (snap) => {
        const posts: ChannelPost[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            channelId: d.channelId,
            authorId: d.authorId,
            text: d.text,
            mediaUrl: d.mediaUrl || '',
            createdAt: toMillis(d.createdAt),
          };
        });
        setCloudChannelPostsById((prev) => ({ ...prev, [activeChannelId]: posts }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, postPath)
    );
    return () => unsub();
  }, [firebaseUser, activeChannelId]);

  // Update member read timestamp whenever user reads an active cloud conversation
  const touchConversationReadReceipt = useCallback(
    async (convId: string) => {
      if (!firebaseUser || !convId || isLocalOnlyConvId(convId)) return;
      const uid = firebaseUser.uid;
      try {
        const memRef = doc(db, 'conversations', convId, 'members', uid);
        const snap = await getDoc(memRef);
        if (snap.exists()) {
          await updateDoc(memRef, {
            displayName: userPublic.displayName.slice(0, 80),
            photoUrl: userPublic.photoUrl.slice(0, 300000),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memRef, {
            uid,
            displayName: userPublic.displayName.slice(0, 80),
            photoUrl: userPublic.photoUrl.slice(0, 300000),
            role: 'member',
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Ignore transient read receipt errors
      }
    },
    [firebaseUser, userPublic.displayName, userPublic.photoUrl]
  );

  const touchConversationReadReceiptRef = useRef(touchConversationReadReceipt);
  touchConversationReadReceiptRef.current = touchConversationReadReceipt;

  const cloudConvIdsKey = useMemo(
    () =>
      Array.from(
        new Set([
          ...cloudConversations.map((c) => c.id),
          ...(activeConvId && !isLocalOnlyConvId(activeConvId) ? [activeConvId] : []),
        ])
      )
        .filter((id) => id && !isLocalOnlyConvId(id))
        .sort()
        .join(','),
    [cloudConversations, activeConvId]
  );

  // Listen in real time to messages & members across ALL cloud conversations
  // so unreviewed incoming message counts and read receipts stay accurate on the chat list.
  useEffect(() => {
    if (!firebaseUser || !cloudConvIdsKey) return;
    const convIds = cloudConvIdsKey.split(',').filter(Boolean);
    if (convIds.length === 0) return;

    const unsubs: Array<() => void> = [];

    convIds.forEach((convId) => {
      const msgPath = `conversations/${convId}/messages`;
      const unsubMsgs = onSnapshot(
        query(collection(db, msgPath), orderBy('createdAt', 'asc')),
        (snap) => {
          const msgs: Message[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            const rawReactions =
              d.reactions && typeof d.reactions === 'object'
                ? (d.reactions as Record<string, unknown>)
                : undefined;
            const reactions: Record<string, string> | undefined = rawReactions
              ? Object.fromEntries(
                  Object.entries(rawReactions).filter(
                    (entry): entry is [string, string] =>
                      typeof entry[0] === 'string' &&
                      typeof entry[1] === 'string' &&
                      entry[1].length > 0 &&
                      entry[1].length <= 16
                  )
                )
              : undefined;
            return {
              id: d.id,
              conversationId: d.conversationId,
              senderId: d.senderId,
              senderName: d.senderName,
              type: d.type,
              text: d.text || '',
              mediaUrl: d.mediaUrl || '',
              callType: d.callType || '',
              callDurationSec: Number(d.callDurationSec || 0),
              reactions,
              forwarded: Boolean(d.forwarded),
              deletedForEveryone: Boolean(d.deletedForEveryone),
              replyToId: typeof d.replyToId === 'string' && d.replyToId ? d.replyToId : undefined,
              replyToSender:
                typeof d.replyToSender === 'string' && d.replyToSender ? d.replyToSender : undefined,
              replyToText:
                typeof d.replyToText === 'string' && d.replyToText ? d.replyToText : undefined,
              createdAt: toMillis(d.createdAt),
            };
          });
          const wasInitialized = initializedMsgConvsRef.current.has(convId);
          const newlyReceived = wasInitialized
            ? msgs.filter(
                (m) =>
                  !seenMessageIdsRef.current.has(m.id) &&
                  m.senderId !== firebaseUser.uid
              )
            : [];

          msgs.forEach((m) => seenMessageIdsRef.current.add(m.id));
          if (!wasInitialized) {
            initializedMsgConvsRef.current.add(convId);
          }

          setCloudMessagesByConv((prev) => ({ ...prev, [convId]: msgs }));

          if (newlyReceived.length > 0) {
            const latestIncoming = newlyReceived[newlyReceived.length - 1];
            const previewText =
              latestIncoming.text ||
              (latestIncoming.type === 'image'
                ? 'Sent a photo'
                : latestIncoming.type === 'audio'
                ? 'Sent a voice message'
                : latestIncoming.type === 'call'
                ? `${latestIncoming.callType === 'video' ? 'Video' : 'Voice'} call`
                : 'New message');
            notifyReceivedMessage({
              convId,
              senderName: latestIncoming.senderName || 'New message',
              previewText,
            });
          }

          const latestAnyAt = msgs.reduce(
            (max, m) => (m.createdAt > max ? m.createdAt : max),
            0
          );
          const hasPeerMsgs = msgs.some((m) => m.senderId !== firebaseUser.uid);

          if (activeConvIdRef.current === convId) {
            setCloudReadAtByConv((prev) => ({
              ...prev,
              [convId]: Math.max(prev[convId] || 0, Date.now(), latestAnyAt),
            }));
            if (hasPeerMsgs) {
              void touchConversationReadReceiptRef.current(convId);
            }
          } else if (newlyReceived.length > 0) {
            // If a new incoming message arrived after a manual "Mark as unread", let live count take over
            setForcedUnreadByConv((prev) => {
              if (!(convId in prev)) return prev;
              const next = { ...prev };
              delete next[convId];
              return next;
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
      );
      unsubs.push(unsubMsgs);

      const memPath = `conversations/${convId}/members`;
      const unsubMems = onSnapshot(
        collection(db, memPath),
        (snap) => {
          const mems: ConversationMember[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              uid: d.uid,
              displayName: d.displayName,
              photoUrl: d.photoUrl || '',
              role: d.role || 'member',
              isTyping: Boolean(d.isTyping),
              typingAt: d.typingAt ? toMillis(d.typingAt) : 0,
              joinedAt: toMillis(d.joinedAt),
              updatedAt: toMillis(d.updatedAt),
            };
          });
          setCloudMembersByConv((prev) => ({ ...prev, [convId]: mems }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, memPath)
      );
      unsubs.push(unsubMems);
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, cloudConvIdsKey, notifyReceivedMessage]);

  // Fetch public profiles (and optional RTDB presence) for friends in contacts or conversations
  useEffect(() => {
    if (!firebaseUser) return;
    const uids = new Set<string>();
    cloudContacts.forEach((c) => {
      if (c.linkedUid) uids.add(c.linkedUid);
    });
    cloudConversations.forEach((conv) => {
      conv.participantIds.forEach((id) => {
        if (id !== firebaseUser.uid) uids.add(id);
      });
    });

    const unsubs: Array<() => void> = [];
    uids.forEach((peerUid) => {
      if (!peerUid || peerUid.startsWith('offline_')) return;
      const unsub = onSnapshot(
        doc(db, 'users', peerUid),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          setCloudProfiles((prev) => ({
            ...prev,
            [peerUid]: {
              uid: d.uid,
              displayName: d.displayName,
              about: d.about || '',
              photoUrl: d.photoUrl || '',
              isOnline: Boolean(d.isOnline),
              lastSeen: toMillis(d.lastSeen),
              photoPrivacy: d.photoPrivacy || 'everyone',
              statusPrivacy: d.statusPrivacy || 'contacts',
              lastSeenPrivacy: d.lastSeenPrivacy || 'everyone',
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            },
          }));
        },
        () => {}
      );
      unsubs.push(unsub);

      if (rtdb) {
        const unsubRtdb = onValue(rtdbRef(rtdb, `status/${peerUid}`), (snap) => {
          const val = snap.val() as { state?: 'online' | 'offline'; lastChanged?: number } | null;
          if (!val) return;
          setRtdbPresenceByUid((prev) => ({
            ...prev,
            [peerUid]: {
              state: val.state === 'online' ? 'online' : 'offline',
              lastChanged: typeof val.lastChanged === 'number' ? val.lastChanged : Date.now(),
            },
          }));
        });
        unsubs.push(unsubRtdb);
      }
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, cloudContacts, cloudConversations]);

  // Listen to typing state via RTDB (if configured) or Firestore conversation members fallback
  useEffect(() => {
    if (!firebaseUser) {
      setTypingUsersByConv({});
      return;
    }

    if (!rtdb) {
      const computeFirestoreTyping = () => {
        const now = Date.now();
        const next: Record<string, Array<{ uid: string; displayName: string; updatedAt: number }>> = {};
        Object.entries(cloudMembersByConv).forEach(([convId, members]) => {
          const active = members
            .filter(
              (m) =>
                m.uid !== firebaseUser.uid &&
                m.isTyping === true &&
                (m.typingAt || m.updatedAt) > now - 8_000
            )
            .map((m) => ({
              uid: m.uid,
              displayName: m.displayName || 'Someone',
              updatedAt: m.typingAt || m.updatedAt || now,
            }));
          if (active.length > 0) {
            next[convId] = active;
          }
        });
        setTypingUsersByConv(next);
      };

      computeFirestoreTyping();
      const expiryTimer = window.setInterval(computeFirestoreTyping, 2500);
      return () => window.clearInterval(expiryTimer);
    }

    const convIds = Array.from(
      new Set([
        ...cloudConversations.map((c) => c.id),
        ...(activeConvId && !isLocalOnlyConvId(activeConvId) ? [activeConvId] : []),
      ])
    ).filter((id) => id && !isLocalOnlyConvId(id));

    const unsubs: Array<() => void> = [];
    convIds.forEach((convId) => {
      const tRef = rtdbRef(rtdb!, `typing/${convId}`);
      const unsub = onValue(
        tRef,
        (snap) => {
          const val = snap.val() as Record<
            string,
            { isTyping?: boolean; displayName?: string; updatedAt?: number }
          > | null;
          if (!val) {
            setTypingUsersByConv((prev) => {
              if (!prev[convId] || prev[convId].length === 0) return prev;
              const next = { ...prev };
              delete next[convId];
              return next;
            });
            return;
          }

          const now = Date.now();
          const activeList = Object.entries(val)
            .filter(([uid, entry]) => {
              if (uid === firebaseUser.uid) return false;
              if (!entry?.isTyping) return false;
              const updatedAt = typeof entry.updatedAt === 'number' ? entry.updatedAt : now;
              return now - updatedAt < 10_000;
            })
            .map(([uid, entry]) => ({
              uid,
              displayName: entry.displayName || 'Someone',
              updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : now,
            }));

          setTypingUsersByConv((prev) => ({
            ...prev,
            [convId]: activeList,
          }));
        },
        () => {}
      );
      unsubs.push(unsub);
    });

    const expiryTimer = window.setInterval(() => {
      const now = Date.now();
      setTypingUsersByConv((prev) => {
        let changed = false;
        const next: typeof prev = {};
        Object.entries(prev).forEach(([cid, list]) => {
          const kept = list.filter((item) => now - item.updatedAt < 10_000);
          if (kept.length !== list.length) changed = true;
          if (kept.length > 0) next[cid] = kept;
        });
        return changed ? next : prev;
      });
    }, 3000);

    return () => {
      window.clearInterval(expiryTimer);
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, cloudConversations, cloudMembersByConv, activeConvId]);

  const setTypingState = useCallback(
    (convId: string, isTyping: boolean) => {
      if (!firebaseUser || !convId || isLocalOnlyConvId(convId)) return;
      if (rtdb) {
        const userTypingRef = rtdbRef(rtdb, `typing/${convId}/${firebaseUser.uid}`);
        if (isTyping) {
          void onDisconnect(userTypingRef).remove().catch(() => {});
          void rtdbSet(userTypingRef, {
            isTyping: true,
            displayName: userPublic.displayName.slice(0, 80),
            updatedAt: rtdbServerTimestamp(),
          }).catch(() => {});
        } else {
          void rtdbRemove(userTypingRef).catch(() => {});
        }
        return;
      }

      const now = Date.now();
      if (isTyping && now - (typingWriteAtRef.current[convId] || 0) < 2200) {
        return;
      }
      if (isTyping) {
        typingWriteAtRef.current[convId] = now;
      } else {
        delete typingWriteAtRef.current[convId];
      }

      const memRef = doc(db, 'conversations', convId, 'members', firebaseUser.uid);
      const hasMemberDoc = (cloudMembersByConv[convId] || []).some(
        (m) => m.uid === firebaseUser.uid
      );
      if (hasMemberDoc) {
        void updateDoc(memRef, {
          isTyping,
          typingAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      } else if (isTyping) {
        void setDoc(memRef, {
          uid: firebaseUser.uid,
          displayName: (userPublic.displayName || 'Mirex User').slice(0, 80),
          photoUrl: (userPublic.photoUrl || '').slice(0, 300000),
          role: 'member',
          isTyping: true,
          typingAt: serverTimestamp(),
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [cloudMembersByConv, firebaseUser, userPublic.displayName, userPublic.photoUrl]
  );

  // Derived unified lists (render immediately from cached snapshot while Firebase initializes)
  const contacts = useMemo(
    () => (useCloudRead ? cloudContacts : localWs.contacts),
    [useCloudRead, cloudContacts, localWs.contacts]
  );

  const directoryUsers = useMemo(
    () => (useCloudRead ? cloudDirectoryUsers : []),
    [useCloudRead, cloudDirectoryUsers]
  );

  const peerProfiles = useMemo(() => {
    if (!useCloudRead) return STARTER_PROFILES;
    const merged: Record<string, UserPublic> = { ...STARTER_PROFILES, ...cloudProfiles };
    Object.entries(rtdbPresenceByUid).forEach(([uid, rt]) => {
      if (merged[uid]) {
        merged[uid] = {
          ...merged[uid],
          isOnline: rt.state === 'online',
          lastSeen: rt.lastChanged || merged[uid].lastSeen,
        };
      }
    });
    return merged;
  }, [useCloudRead, cloudProfiles, rtdbPresenceByUid]);

  const deletedForMeSet = useMemo(
    () => new Set(deletedForMeByUid[currentUid] || []),
    [deletedForMeByUid, currentUid]
  );

  const blockedUidSet = useMemo(
    () => new Set(userPrivate.blockedUids || []),
    [userPrivate.blockedUids]
  );
  const mutedConvIdSet = useMemo(
    () => new Set(userPrivate.mutedConvIds || []),
    [userPrivate.mutedConvIds]
  );
  const pinnedConvIdSet = useMemo(
    () => new Set(userPrivate.pinnedConvIds || []),
    [userPrivate.pinnedConvIds]
  );
  const deletedConvIdSet = useMemo(
    () => new Set(userPrivate.deletedConvIds || []),
    [userPrivate.deletedConvIds]
  );
  const clearedBeforeByConv = useMemo(
    () => userPrivate.clearedBeforeByConv || {},
    [userPrivate.clearedBeforeByConv]
  );

  // Resolve peer-accurate display titles & exact unreviewed incoming message counts
  const conversations = useMemo(() => {
    const resolveVisiblePreview = (conv: Conversation, rawMsgs?: Message[]) => {
      const clearCutoff = clearedBeforeByConv[conv.id] || 0;
      if (clearCutoff > 0 && conv.lastMessageAt <= clearCutoff) {
        return 'Messages cleared';
      }
      if (!rawMsgs || rawMsgs.length === 0 || (deletedForMeSet.size === 0 && clearCutoff === 0)) {
        return conv.lastMessageText;
      }
      const visible = rawMsgs.filter(
        (m) => !deletedForMeSet.has(m.id) && m.createdAt > clearCutoff
      );
      const latestVisible = visible[visible.length - 1];
      if (!latestVisible) return clearCutoff > 0 ? 'Messages cleared' : 'Tap to message';
      if (latestVisible.deletedForEveryone) return 'This message was deleted';
      return (
        latestVisible.text ||
        (latestVisible.type === 'image'
          ? 'Photo'
          : latestVisible.type === 'audio'
            ? 'Voice message'
            : 'Call')
      );
    };

    const sortByPinnedThenRecent = (list: Conversation[]) =>
      [...list].sort((a, b) => {
        const aPinned = pinnedConvIdSet.has(a.id) ? 1 : 0;
        const bPinned = pinnedConvIdSet.has(b.id) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return b.lastMessageAt - a.lastMessageAt;
      });

    if (!useCloudRead) {
      return sortByPinnedThenRecent(
        localWs.conversations
          .filter((conv) => !deletedConvIdSet.has(conv.id))
          .map((conv) => ({
            ...conv,
            lastMessageText: resolveVisiblePreview(conv, localWs.messagesByConv[conv.id]),
            unreadCount: conv.id === activeConvId ? 0 : conv.unreadCount || 0,
          }))
      );
    }

    const mappedCloud = cloudConversations
      .filter((conv) => !deletedConvIdSet.has(conv.id))
      .map((conv) => {
        const localReadAt = cloudReadAtByConv[conv.id] || 0;
        const clearCutoff = clearedBeforeByConv[conv.id] || 0;
        const myMember = (cloudMembersByConv[conv.id] || []).find(
          (m) => m.uid === currentUid
        );
        const serverReadAt =
          myMember && myMember.updatedAt > myMember.joinedAt + 1000
            ? myMember.updatedAt
            : 0;
        const effectiveReadAt = Math.max(localReadAt, serverReadAt, clearCutoff);
        const rawConvMsgs = cloudMessagesByConv[conv.id];
        const convMsgs = Array.isArray(rawConvMsgs)
          ? rawConvMsgs.filter((m) => !deletedForMeSet.has(m.id) && m.createdAt > clearCutoff)
          : undefined;
        const manualUnread = forcedUnreadByConv[conv.id] || 0;
        const lastMessageText = resolveVisiblePreview(conv, rawConvMsgs);

        let unreadCount = 0;
        if (conv.id !== activeConvId) {
          if (manualUnread > 0) {
            unreadCount = manualUnread;
          } else if (Array.isArray(convMsgs)) {
            unreadCount = convMsgs.filter(
              (m) => m.senderId !== currentUid && m.createdAt > effectiveReadAt
            ).length;
          } else if (
            Boolean(conv.lastMessageSenderId) &&
            conv.lastMessageSenderId !== currentUid &&
            conv.lastMessageAt > effectiveReadAt
          ) {
            unreadCount = 1;
          }
        }

        if (conv.type !== 'direct') {
          return { ...conv, lastMessageText, unreadCount };
        }

        const peerUid = conv.participantIds.find((id) => id !== currentUid) || '';
        const contactMatch = peerUid ? cloudContacts.find((c) => c.linkedUid === peerUid) : undefined;
        const profileMatch = peerUid ? peerProfiles[peerUid] : undefined;
        const resolvedTitle =
          contactMatch?.name || profileMatch?.displayName || conv.title;
        const resolvedPhoto =
          profileMatch?.photoUrl || contactMatch?.photoUrl || conv.photoUrl;

        return {
          ...conv,
          title: resolvedTitle,
          photoUrl: resolvedPhoto,
          lastMessageText,
          unreadCount,
        };
      });

    localWs.conversations
      .filter(
        (conv) =>
          conv.id.startsWith('conv_offline_') &&
          conv.creatorId === currentUid &&
          !deletedConvIdSet.has(conv.id)
      )
      .forEach((conv) => {
        mappedCloud.push({
          ...conv,
          lastMessageText: resolveVisiblePreview(conv, localWs.messagesByConv[conv.id]),
          unreadCount: conv.id === activeConvId ? 0 : conv.unreadCount || 0,
        });
      });

    const verifyEntry = verificationInboxByUid[currentUid];
    if (verifyEntry && !deletedConvIdSet.has(verifyEntry.conv.id)) {
      const vConv = verifyEntry.conv;
      const clearCutoff = clearedBeforeByConv[vConv.id] || 0;
      const visibleVerifyMsgs = verifyEntry.messages.filter(
        (m) => !deletedForMeSet.has(m.id) && m.createdAt > clearCutoff
      );
      const localReadAt = cloudReadAtByConv[vConv.id] || 0;
      const manualUnread = forcedUnreadByConv[vConv.id] || 0;
      const unreadCount =
        vConv.id === activeConvId
          ? 0
          : manualUnread > 0
          ? manualUnread
          : visibleVerifyMsgs.filter(
              (m) => m.senderId !== currentUid && m.createdAt > Math.max(localReadAt, clearCutoff)
            ).length;
      mappedCloud.push({
        ...vConv,
        lastMessageText: resolveVisiblePreview(vConv, verifyEntry.messages),
        unreadCount,
      });
    }

    return sortByPinnedThenRecent(mappedCloud);
  }, [
    useCloudRead,
    localWs.conversations,
    localWs.messagesByConv,
    cloudConversations,
    cloudMessagesByConv,
    cloudMembersByConv,
    cloudReadAtByConv,
    forcedUnreadByConv,
    activeConvId,
    currentUid,
    cloudContacts,
    peerProfiles,
    verificationInboxByUid,
    deletedForMeSet,
    deletedConvIdSet,
    clearedBeforeByConv,
    pinnedConvIdSet,
  ]);

  const statuses = useMemo(() => {
    const raw = useCloudRead ? cloudStatuses : localWs.statuses;
    const cutoff = Date.now() - STATUS_TTL_MS;
    return raw.filter(
      (s) => (!s.createdAt || s.createdAt >= cutoff) && !blockedUidSet.has(s.authorId)
    );
  }, [useCloudRead, cloudStatuses, localWs.statuses, blockedUidSet]);

  const calls = useMemo(
    () => (useCloudRead ? cloudCalls : localWs.calls),
    [useCloudRead, cloudCalls, localWs.calls]
  );

  const scheduledCalls = localWs.scheduledCalls || [];

  const messagesByConv = useMemo(() => {
    const rawMap = !useCloudRead
      ? localWs.messagesByConv
      : (() => {
          const merged: Record<string, Message[]> = { ...cloudMessagesByConv };
          Object.entries(localWs.messagesByConv).forEach(([cid, list]) => {
            if (cid.startsWith('conv_offline_')) {
              merged[cid] = list;
            }
          });
          const verifyEntry = verificationInboxByUid[currentUid];
          if (verifyEntry) {
            merged[verifyEntry.conv.id] = verifyEntry.messages;
          }
          return merged;
        })();

    const hasCleared = Object.keys(clearedBeforeByConv).length > 0;
    if (deletedForMeSet.size === 0 && !hasCleared) return rawMap;
    const filtered: Record<string, Message[]> = {};
    for (const [cid, list] of Object.entries(rawMap)) {
      const cutoff = clearedBeforeByConv[cid] || 0;
      filtered[cid] = list.filter(
        (m) => !deletedForMeSet.has(m.id) && m.createdAt > cutoff
      );
    }
    return filtered;
  }, [
    useCloudRead,
    cloudMessagesByConv,
    localWs.messagesByConv,
    verificationInboxByUid,
    currentUid,
    deletedForMeSet,
    clearedBeforeByConv,
  ]);

  const membersByConv = useMemo(
    () => (useCloudRead ? cloudMembersByConv : localWs.membersByConv),
    [useCloudRead, cloudMembersByConv, localWs.membersByConv]
  );

  const channels = useMemo(
    () => (isCloudMode ? cloudChannels : localWs.channels),
    [isCloudMode, cloudChannels, localWs.channels]
  );

  const channelPostsById = useMemo(
    () => (isCloudMode ? cloudChannelPostsById : localWs.channelPostsById),
    [isCloudMode, cloudChannelPostsById, localWs.channelPostsById]
  );

  const communities = useMemo(
    () => (isCloudMode ? cloudCommunities : localWs.communities),
    [isCloudMode, cloudCommunities, localWs.communities]
  );

  const starredMessages = localWs.starredMessages;
  const starredIdSet = useMemo(
    () => new Set(starredMessages.map((m) => m.id)),
    [starredMessages]
  );

  const archivedConvIds = useMemo(
    () => userPrivate.archivedConvIds || [],
    [userPrivate.archivedConvIds]
  );
  const archivedConvIdSet = useMemo(
    () => new Set(archivedConvIds),
    [archivedConvIds]
  );

  // Aggregated Photos gallery across messages, statuses, and uploads
  const photos = useMemo<PhotoItem[]>(() => {
    const items: PhotoItem[] = [];
    const seen = new Set<string>();

    conversations.forEach((conv) => {
      const msgs = messagesByConv[conv.id] || [];
      msgs.forEach((m) => {
        if (m.type === 'image' && m.mediaUrl && !seen.has(m.id)) {
          seen.add(m.id);
          items.push({
            id: m.id,
            source: conv.type === 'group' ? 'group' : 'chat',
            sourceTitle: conv.title,
            senderName: m.senderName,
            mediaUrl: m.mediaUrl,
            caption: m.text,
            createdAt: m.createdAt,
            conversationId: conv.id,
          });
        }
      });
    });

    statuses.forEach((st) => {
      if (st.type === 'image' && st.mediaUrl && !seen.has(st.id)) {
        seen.add(st.id);
        items.push({
          id: st.id,
          source: 'status',
          sourceTitle: `${st.authorName}'s Status`,
          senderName: st.authorName,
          mediaUrl: st.mediaUrl,
          caption: st.caption,
          createdAt: st.createdAt,
        });
      }
    });

    localWs.extraPhotos.forEach((p) => {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        items.push(p);
      }
    });

    return items.sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations, messagesByConv, statuses, localWs.extraPhotos]);

  // Auth Actions: Guest (real cross-device Anonymous Auth when enabled), Google, Email/Password, Phone OTP
  const continueAsGuest = useCallback(() => {
    const guest = getOrCreateGuestUser();
    setGuestUser(guest);
    setLocalWs((prev) => applyGuestIdentityToWorkspace(prev, guest));
    if (!auth.currentUser) {
      void signInAnonymously(auth)
        .then((cred) =>
          updateFirebaseAuthProfile(cred.user, { displayName: guest.displayName }).catch(() => {})
        )
        .catch(() => {
          // Anonymous Auth not enabled in Firebase Console yet — keep local guest workspace
        });
    }
    notify(`Signed in as ${guest.displayName}`);
    return guest;
  }, [notify]);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    pendingVerifyMethodRef.current = 'google';
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Verified with Google · Welcome to Mirex');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const isStandaloneWindow = typeof window !== 'undefined' && window.self === window.top;
      if (
        isStandaloneWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/cancelled-popup-request')
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      pendingVerifyMethodRef.current = null;
      const msg = formatAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthLoading(false);
    }
  }, [notify]);

  const signUpWithEmail = useCallback(
    async (input: {
      displayName: string;
      email: string;
      password: string;
      phone?: string;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      pendingVerifyMethodRef.current = 'email';
      try {
        const cleanName = input.displayName.trim().slice(0, 80) || 'Mirex User';
        const cleanPhone = (input.phone || '').trim().slice(0, 32);
        signupSeedRef.current = { displayName: cleanName, phone: cleanPhone };

        const cred = await createUserWithEmailAndPassword(
          auth,
          input.email.trim(),
          input.password
        );
        await updateFirebaseAuthProfile(cred.user, { displayName: cleanName }).catch(() => {});
        await sendEmailVerification(cred.user).catch(() => {});
        notify('Account created! Verification message sent to your email.');
      } catch (err) {
        pendingVerifyMethodRef.current = null;
        signupSeedRef.current = null;
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [notify]
  );

  const signInWithEmail = useCallback(
    async (input: { email: string; password: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      pendingVerifyMethodRef.current = 'email';
      try {
        await signInWithEmailAndPassword(auth, input.email.trim(), input.password);
        notify('Signed in to Mirex Online');
      } catch (err) {
        pendingVerifyMethodRef.current = null;
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [notify]
  );

  const resetPassword = useCallback(
    async (email: string) => {
      setAuthError(null);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        notify('Password reset email sent');
      } catch (err) {
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [notify]
  );

  const startPhoneAuth = useCallback(
    async (phoneInput: string, containerId = 'mirex-recaptcha-container'): Promise<ConfirmationResult> => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const formatted = normalizePhone(phoneInput);
        if (!formatted.startsWith('+') || formatted.length < 8) {
          throw new Error('Include your country code, e.g. +14155550199');
        }
        if (recaptchaRef.current) {
          try {
            recaptchaRef.current.clear();
          } catch {
            // Ignore cleanup errors
          }
          recaptchaRef.current = null;
        }
        const verifier = new RecaptchaVerifier(auth, containerId, {
          size: 'invisible',
        });
        recaptchaRef.current = verifier;
        const confirmation = await signInWithPhoneNumber(auth, formatted, verifier);
        notify(`SMS verification code sent to ${formatted}`);
        return confirmation;
      } catch (err) {
        if (recaptchaRef.current) {
          try {
            recaptchaRef.current.clear();
          } catch {
            // Ignore
          }
          recaptchaRef.current = null;
        }
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [notify]
  );

  const confirmPhoneOtp = useCallback(
    async (input: {
      confirmation: ConfirmationResult;
      code: string;
      displayName: string;
      phone: string;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      pendingVerifyMethodRef.current = 'phone';
      try {
        const cleanName = input.displayName.trim().slice(0, 80);
        const cleanPhone = normalizePhone(input.phone);
        signupSeedRef.current = { displayName: cleanName || undefined, phone: cleanPhone };

        const cred = await input.confirmation.confirm(input.code.trim());
        if (!cred.user.displayName && cleanName) {
          await updateFirebaseAuthProfile(cred.user, { displayName: cleanName }).catch(() => {});
        }
        notify('Phone verified! Connected to Mirex Online.');
      } catch (err) {
        pendingVerifyMethodRef.current = null;
        signupSeedRef.current = null;
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [notify]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      notify('Verification email sent! Check your inbox.');
    } catch (err) {
      notify(formatAuthError(err));
    }
  }, [notify]);

  const refreshEmailVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      const verified = Boolean(auth.currentUser.emailVerified);
      if (verified) {
        deliverVerificationMessage({
          uid: auth.currentUser.uid,
          method: 'email',
          displayName: auth.currentUser.displayName || userPublic.displayName,
          email: auth.currentUser.email || '',
          phone: auth.currentUser.phoneNumber || userPrivate.phone,
          emailVerified: true,
          forceNewMessage: true,
        });
        notify('Email verified! Welcome to Mirex.');
      } else {
        notify('Email not verified yet — check your inbox and tap the verification link.');
      }
      return verified;
    } catch (err) {
      notify(formatAuthError(err));
      return false;
    }
  }, [deliverVerificationMessage, notify, userPrivate.phone, userPublic.displayName]);

  const signOutUser = useCallback(async () => {
    try {
      if (auth.currentUser) {
        const uid = auth.currentUser.uid;
        if (rtdb) {
          void rtdbSet(rtdbRef(rtdb, `status/${uid}`), {
            state: 'offline',
            lastChanged: rtdbServerTimestamp(),
          }).catch(() => {});
          if (activeConvId && !isLocalOnlyConvId(activeConvId)) {
            void rtdbRemove(rtdbRef(rtdb, `typing/${activeConvId}/${uid}`)).catch(() => {});
          }
        }
        await updateDoc(doc(db, 'users', uid), {
          isOnline: false,
          lastSeen: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await signOut(auth);
      autoDirCheckedUidRef.current = null;
      initializedConvFeedRef.current = false;
      initializedMsgConvsRef.current.clear();
      seenMessageIdsRef.current.clear();
      lastConvPingRef.current = {};
      lastChimeByConvRef.current = {};
      setActiveConvId(null);
      setCachedCloudUid(null);
      setCloudUserPublic(null);
      setCloudUserPrivate(null);
      setCloudConversations([]);
      setCloudContacts([]);
      setCloudMessagesByConv({});
      setCloudCalls([]);
      setCloudProfiles({});
      try {
        localStorage.removeItem(CLOUD_SNAPSHOT_CACHE_KEY);
      } catch {
        // Ignore
      }
      notify('Signed out of Mirex');
    } catch (err) {
      console.error(err);
    }
  }, [activeConvId, notify]);

  const updateProfile = useCallback(
    async (updates: {
      displayName?: string;
      about?: string;
      photoUrl?: string;
      phone?: string;
      photoPrivacy?: PrivacyLevel;
      statusPrivacy?: PrivacyLevel;
      lastSeenPrivacy?: PrivacyLevel;
      theme?: AppTheme;
      mediaQuality?: MediaQuality;
      noiseSuppression?: boolean;
      readReceipts?: boolean;
      chatWallpaper?: ChatWallpaperTheme;
      notificationSound?: boolean;
      musicWhileChatting?: boolean;
    }) => {
      const nextPublic: UserPublic = {
        ...userPublic,
        displayName:
          (updates.displayName ?? userPublic.displayName).slice(0, 80) || 'Mirex User',
        about: (updates.about ?? userPublic.about).slice(0, 160),
        photoUrl: (updates.photoUrl ?? userPublic.photoUrl).slice(0, 300000),
        photoPrivacy: updates.photoPrivacy ?? userPublic.photoPrivacy,
        statusPrivacy: updates.statusPrivacy ?? userPublic.statusPrivacy,
        lastSeenPrivacy: updates.lastSeenPrivacy ?? userPublic.lastSeenPrivacy,
        updatedAt: Date.now(),
      };

      const nextPrivate: UserPrivate = {
        ...userPrivate,
        phone: (updates.phone ?? userPrivate.phone).slice(0, 32),
        theme: updates.theme ?? userPrivate.theme,
        mediaQuality: updates.mediaQuality ?? userPrivate.mediaQuality,
        noiseSuppression: updates.noiseSuppression ?? userPrivate.noiseSuppression,
        readReceipts: updates.readReceipts ?? userPrivate.readReceipts,
        chatWallpaper: updates.chatWallpaper ?? userPrivate.chatWallpaper ?? 'doodle',
        notificationSound:
          updates.notificationSound ?? userPrivate.notificationSound ?? true,
        musicWhileChatting:
          updates.musicWhileChatting ?? userPrivate.musicWhileChatting ?? true,
        updatedAt: Date.now(),
      };

      if (updates.musicWhileChatting !== undefined) {
        updateCurrentUidPrefs((prev) => ({
          ...prev,
          musicWhileChatting: updates.musicWhileChatting,
        }));
      }

      if (isGuest && updates.displayName !== undefined) {
        updateStoredGuestDisplayName(nextPublic.displayName);
        setGuestUser((prev) =>
          prev ? { ...prev, displayName: nextPublic.displayName } : prev
        );
      }

      if (
        updates.chatWallpaper !== undefined ||
        updates.notificationSound !== undefined ||
        updates.musicWhileChatting !== undefined
      ) {
        setLocalWs((prev) => ({
          ...prev,
          userPrivate: {
            ...prev.userPrivate,
            ...(updates.chatWallpaper !== undefined
              ? { chatWallpaper: updates.chatWallpaper }
              : {}),
            ...(updates.notificationSound !== undefined
              ? { notificationSound: updates.notificationSound }
              : {}),
            ...(updates.musicWhileChatting !== undefined
              ? { musicWhileChatting: updates.musicWhileChatting }
              : {}),
          },
        }));
      }

      if (!firebaseUser) {
        setLocalWs((prev) => ({
          ...prev,
          userPublic: nextPublic,
          userPrivate: nextPrivate,
        }));
        notify(
          updates.chatWallpaper
            ? 'Chat wallpaper updated'
            : updates.musicWhileChatting !== undefined &&
              Object.keys(updates).length === 1
            ? `Music while chatting ${updates.musicWhileChatting ? 'enabled' : 'disabled'}`
            : updates.notificationSound !== undefined &&
              Object.keys(updates).length === 1
            ? `Message notification sound ${updates.notificationSound ? 'enabled' : 'muted'}`
            : 'Profile updated'
        );
        return;
      }

      const localOnlyKeys = new Set([
        'chatWallpaper',
        'notificationSound',
        'musicWhileChatting',
      ]);
      const updateKeys = Object.keys(updates);
      if (updateKeys.length > 0 && updateKeys.every((k) => localOnlyKeys.has(k))) {
        notify(
          updates.musicWhileChatting !== undefined
            ? `Music while chatting ${updates.musicWhileChatting ? 'enabled' : 'disabled'}`
            : updates.notificationSound !== undefined
            ? `Message notification sound ${updates.notificationSound ? 'enabled' : 'muted'}`
            : 'Chat wallpaper updated'
        );
        return;
      }

      const uid = firebaseUser.uid;
      const publicRef = doc(db, 'users', uid);
      const privateRef = doc(db, 'users', uid, 'private', 'info');

      try {
        try {
          await updateDoc(publicRef, {
            displayName: nextPublic.displayName,
            about: nextPublic.about,
            photoUrl: nextPublic.photoUrl,
            isOnline: true,
            lastSeen: serverTimestamp(),
            photoPrivacy: nextPublic.photoPrivacy,
            statusPrivacy: nextPublic.statusPrivacy,
            lastSeenPrivacy: nextPublic.lastSeenPrivacy,
            updatedAt: serverTimestamp(),
          });
        } catch (pubErr) {
          const code = (pubErr as { code?: string })?.code;
          if (code === 'not-found') {
            await setDoc(publicRef, {
              uid,
              displayName: nextPublic.displayName,
              about: nextPublic.about,
              photoUrl: nextPublic.photoUrl,
              isOnline: true,
              lastSeen: serverTimestamp(),
              photoPrivacy: nextPublic.photoPrivacy,
              statusPrivacy: nextPublic.statusPrivacy,
              lastSeenPrivacy: nextPublic.lastSeenPrivacy,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            throw pubErr;
          }
        }

        try {
          await updateDoc(privateRef, {
            email: firebaseUser.email || nextPrivate.email,
            phone: nextPrivate.phone,
            theme: nextPrivate.theme,
            mediaQuality: nextPrivate.mediaQuality,
            noiseSuppression: nextPrivate.noiseSuppression,
            readReceipts: nextPrivate.readReceipts,
            archivedConvIds: (nextPrivate.archivedConvIds || []).slice(0, 200),
            updatedAt: serverTimestamp(),
          });
        } catch (privErr) {
          const code = (privErr as { code?: string })?.code;
          if (code === 'not-found') {
            await setDoc(privateRef, {
              uid,
              email: firebaseUser.email || nextPrivate.email,
              phone: nextPrivate.phone,
              theme: nextPrivate.theme,
              mediaQuality: nextPrivate.mediaQuality,
              noiseSuppression: nextPrivate.noiseSuppression,
              readReceipts: nextPrivate.readReceipts,
              archivedConvIds: (nextPrivate.archivedConvIds || []).slice(0, 200),
              updatedAt: serverTimestamp(),
            });
          } else {
            throw privErr;
          }
        }

        setCloudUserPublic(nextPublic);
        setCloudUserPrivate(nextPrivate);

        if (updates.displayName !== undefined) {
          void updateFirebaseAuthProfile(firebaseUser, {
            displayName: nextPublic.displayName,
          }).catch(() => {});
        }

        try {
          if (firebaseUser.email) {
            const emailHash = await sha256Hex(firebaseUser.email);
            await setDoc(doc(db, 'directory_hashes', emailHash), {
              uid,
              displayName: nextPublic.displayName,
              about: nextPublic.about,
              photoUrl: nextPublic.photoUrl,
              updatedAt: serverTimestamp(),
            });
          }
          const phoneCandidates = buildPhoneLookupCandidates(nextPrivate.phone);
          if (phoneCandidates.length > 0) {
            await Promise.all(
              phoneCandidates.map(async (candidate) => {
                const phoneHash = await sha256Hex(candidate);
                await setDoc(doc(db, 'directory_hashes', phoneHash), {
                  uid,
                  displayName: nextPublic.displayName,
                  about: nextPublic.about,
                  photoUrl: nextPublic.photoUrl,
                  updatedAt: serverTimestamp(),
                });
              })
            );
          }
        } catch (dirErr) {
          console.warn('Directory hash sync skipped:', dirErr);
        }

        notify('Profile & privacy settings saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [firebaseUser, isGuest, notify, updateCurrentUidPrefs, userPrivate, userPublic]
  );

  // Find a registered Mirex friend by email or phone hash (supports E.164, digits-only, and last-10-digit matching)
  const lookupDirectoryFriend = useCallback(
    async (
      identifier: string
    ): Promise<{ uid: string; displayName: string; photoUrl: string; about: string } | null> => {
      if (!firebaseUser) return null;
      const trimmed = identifier.trim();
      if (!trimmed) return null;

      try {
        if (trimmed.includes('@')) {
          const hash = await sha256Hex(trimmed.toLowerCase());
          const snap = await getDoc(doc(db, 'directory_hashes', hash));
          if (!snap.exists()) return null;
          const d = snap.data();
          return {
            uid: d.uid,
            displayName: d.displayName,
            photoUrl: d.photoUrl || '',
            about: d.about || '',
          };
        }

        const candidates = buildPhoneLookupCandidates(trimmed);
        if (candidates.length === 0) return null;

        const snaps = await Promise.all(
          candidates.map(async (candidate) => {
            const hash = await sha256Hex(candidate);
            return getDoc(doc(db, 'directory_hashes', hash));
          })
        );

        const matchSnap = snaps.find((s) => s.exists());
        if (!matchSnap || !matchSnap.exists()) return null;
        const d = matchSnap.data();
        return {
          uid: d.uid,
          displayName: d.displayName,
          photoUrl: d.photoUrl || '',
          about: d.about || '',
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'directory_hashes');
      }
    },
    [firebaseUser]
  );

  // Auto-link any saved contacts whose friends joined Mirex (parallel chunks for smooth speed)
  const refreshContactsDirectory = useCallback(async () => {
    if (!firebaseUser) return 0;
    const unlinked = cloudContacts.filter((c) => !c.linkedUid && (c.email || c.phone));
    if (unlinked.length === 0) return 0;

    let linkedCount = 0;
    const chunkSize = 15;
    for (let i = 0; i < unlinked.length; i += chunkSize) {
      const chunk = unlinked.slice(i, i + chunkSize);
      const updates = await Promise.all(
        chunk.map(async (c) => {
          let match = c.email ? await lookupDirectoryFriend(c.email) : null;
          if (!match && c.phone) {
            match = await lookupDirectoryFriend(c.phone);
          }
          if (match && match.uid && match.uid !== firebaseUser.uid) {
            return { contact: c, match };
          }
          return null;
        })
      );

      const matchedItems = updates.filter(
        (u): u is { contact: Contact; match: NonNullable<Awaited<ReturnType<typeof lookupDirectoryFriend>>> } =>
          Boolean(u)
      );

      if (matchedItems.length > 0) {
        const batch = writeBatch(db);
        matchedItems.forEach(({ contact, match }) => {
          batch.update(doc(db, 'users', firebaseUser.uid, 'contacts', contact.id), {
            linkedUid: match.uid,
            photoUrl: match.photoUrl || contact.photoUrl,
            source: 'directory',
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit().catch(() => {});
        linkedCount += matchedItems.length;
      }
    }

    if (linkedCount > 0) {
      notify(`Found ${linkedCount} friend${linkedCount > 1 ? 's' : ''} on Mirex Online!`);
    }
    return linkedCount;
  }, [cloudContacts, firebaseUser, lookupDirectoryFriend, notify]);

  // Quietly match saved phone contacts against Mirex directory once per sign-in session
  useEffect(() => {
    if (!firebaseUser) {
      autoDirCheckedUidRef.current = null;
      return;
    }
    if (cloudContacts.length === 0) return;
    if (autoDirCheckedUidRef.current === firebaseUser.uid) return;
    autoDirCheckedUidRef.current = firebaseUser.uid;
    void refreshContactsDirectory();
  }, [cloudContacts.length, firebaseUser, refreshContactsDirectory]);

  const addContact = useCallback(
    async (input: {
      name: string;
      phone?: string;
      email?: string;
      linkedUid?: string;
      photoUrl?: string;
      source?: 'phone' | 'manual' | 'vcf' | 'directory';
    }): Promise<Contact> => {
      const name = input.name.trim().slice(0, 100) || 'Friend';
      const phone = (input.phone || '').trim().slice(0, 32);
      const email = (input.email || '').trim().slice(0, 160);

      let linkedUid = (input.linkedUid || '').trim().slice(0, 128);
      let photoUrl = (input.photoUrl || '').slice(0, 300000);

      if (firebaseUser && !linkedUid) {
        if (email) {
          const found = await lookupDirectoryFriend(email);
          if (found && found.uid !== firebaseUser.uid) {
            linkedUid = found.uid;
            photoUrl = found.photoUrl || photoUrl;
          }
        }
        if (!linkedUid && phone) {
          const found = await lookupDirectoryFriend(phone);
          if (found && found.uid !== firebaseUser.uid) {
            linkedUid = found.uid;
            photoUrl = found.photoUrl || photoUrl;
          }
        }
      }

      const id = safeId('ct');
      const nowMs = Date.now();
      const contact: Contact = {
        id,
        ownerId: currentUid,
        name,
        phone,
        email,
        linkedUid,
        photoUrl,
        source: input.source || 'manual',
        createdAt: nowMs,
        updatedAt: nowMs,
      };

      if (!firebaseUser) {
        setLocalWs((prev) => ({
          ...prev,
          contacts: [contact, ...prev.contacts],
        }));
        notify(`Added ${name} to contacts`);
        return contact;
      }

      const path = `users/${firebaseUser.uid}/contacts/${id}`;
      try {
        await setDoc(doc(db, path), {
          id,
          ownerId: firebaseUser.uid,
          name,
          phone,
          email,
          linkedUid,
          photoUrl,
          source: contact.source,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(
          linkedUid
            ? `${name} is on Mirex! Ready to chat & call.`
            : `Saved ${name} to contacts`
        );
        return contact;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [currentUid, firebaseUser, lookupDirectoryFriend, notify]
  );

  const saveBatchContacts = useCallback(
    async (
      entries: Array<{
        name: string;
        phone?: string;
        email?: string;
        photoUrl?: string;
        allPhones?: string[];
        source: 'phone' | 'vcf';
      }>
    ): Promise<{ importedCount: number; onlineMatchedCount: number }> => {
      const existingKeys = new Set<string>();
      contacts.forEach((c) => {
        if (c.email) existingKeys.add(c.email.trim().toLowerCase());
        if (c.phone) {
          buildPhoneLookupCandidates(c.phone).forEach((cand) => existingKeys.add(cand));
        }
      });

      const deduped: Array<{
        name: string;
        phone: string;
        email: string;
        photoUrl: string;
        allPhones: string[];
        source: 'phone' | 'vcf';
      }> = [];

      for (const item of entries.slice(0, 100)) {
        const primaryPhone = (item.phone || item.allPhones?.[0] || '').trim().slice(0, 32);
        const allPhones = (item.allPhones && item.allPhones.length > 0
          ? item.allPhones
          : primaryPhone
            ? [primaryPhone]
            : []
        )
          .map((p) => p.trim().slice(0, 32))
          .filter(Boolean);
        const email = (item.email || '').trim().slice(0, 160);
        const name = (item.name || primaryPhone || email).trim().slice(0, 100);
        if (!name || (!primaryPhone && !email)) continue;

        const phoneKeys = allPhones.flatMap((p) => buildPhoneLookupCandidates(p));
        const normEmail = email.toLowerCase();
        const alreadySaved =
          (normEmail && existingKeys.has(normEmail)) ||
          phoneKeys.some((k) => existingKeys.has(k));
        if (alreadySaved) continue;

        if (normEmail) existingKeys.add(normEmail);
        phoneKeys.forEach((k) => existingKeys.add(k));

        deduped.push({
          name,
          phone: primaryPhone,
          email,
          photoUrl: (item.photoUrl || '').slice(0, 180000),
          allPhones,
          source: item.source,
        });
      }

      if (deduped.length === 0) {
        return { importedCount: 0, onlineMatchedCount: 0 };
      }

      if (!firebaseUser) {
        const nowMs = Date.now();
        const createdList: Contact[] = deduped.map((d) => ({
          id: safeId('ct'),
          ownerId: currentUid,
          name: d.name,
          phone: d.phone,
          email: d.email,
          linkedUid: '',
          photoUrl: d.photoUrl || '',
          source: d.source,
          createdAt: nowMs,
          updatedAt: nowMs,
        }));
        setLocalWs((prev) => ({
          ...prev,
          contacts: [...createdList, ...prev.contacts],
        }));
        return { importedCount: createdList.length, onlineMatchedCount: 0 };
      }

      let onlineMatchedCount = 0;
      const chunkSize = 15;
      for (let i = 0; i < deduped.length; i += chunkSize) {
        const chunk = deduped.slice(i, i + chunkSize);
        const resolved = await Promise.all(
          chunk.map(async (entry) => {
            let linkedUid = '';
            let photoUrl = entry.photoUrl || '';

            if (entry.email) {
              const found = await lookupDirectoryFriend(entry.email);
              if (found && found.uid !== firebaseUser.uid) {
                linkedUid = found.uid;
                photoUrl = found.photoUrl || photoUrl;
              }
            }

            if (!linkedUid) {
              for (const tel of entry.allPhones) {
                const found = await lookupDirectoryFriend(tel);
                if (found && found.uid !== firebaseUser.uid) {
                  linkedUid = found.uid;
                  photoUrl = found.photoUrl || photoUrl;
                  break;
                }
              }
            }

            if (linkedUid) onlineMatchedCount++;
            return { ...entry, linkedUid, photoUrl };
          })
        );

        try {
          const batch = writeBatch(db);
          resolved.forEach((item) => {
            const id = safeId('ct');
            batch.set(doc(db, 'users', firebaseUser.uid, 'contacts', id), {
              id,
              ownerId: firebaseUser.uid,
              name: item.name,
              phone: item.phone,
              email: item.email,
              linkedUid: item.linkedUid,
              photoUrl: item.photoUrl,
              source: item.linkedUid ? 'directory' : item.source,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/contacts`);
        }
      }

      return { importedCount: deduped.length, onlineMatchedCount };
    },
    [contacts, currentUid, firebaseUser, lookupDirectoryFriend]
  );

  const deleteContact = useCallback(
    async (contactId: string) => {
      if (!firebaseUser) {
        setLocalWs((prev) => ({
          ...prev,
          contacts: prev.contacts.filter((c) => c.id !== contactId),
        }));
        return;
      }
      const path = `users/${firebaseUser.uid}/contacts/${contactId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [firebaseUser]
  );

  // Phone Contact Picker API (Android Chrome / supported mobile browsers, with iframe detection)
  const syncDevicePhoneContacts = useCallback(async (): Promise<{
    supported: boolean;
    blockedByFrame?: boolean;
    importedCount: number;
    onlineMatchedCount: number;
  }> => {
    const nav = navigator as unknown as {
      contacts?: {
        getProperties?: () => Promise<string[]>;
        select: (
          props: string[],
          opts?: { multiple?: boolean }
        ) => Promise<
          Array<{ name?: string[]; tel?: string[]; email?: string[]; icon?: Blob[] }>
        >;
      };
    };

    if (!nav.contacts || typeof nav.contacts.select !== 'function') {
      return {
        supported: false,
        blockedByFrame: false,
        importedCount: 0,
        onlineMatchedCount: 0,
      };
    }

    try {
      let requestedProps = ['name', 'tel', 'email', 'icon'];
      if (typeof nav.contacts.getProperties === 'function') {
        const available = await nav.contacts.getProperties();
        const filtered = requestedProps.filter((p) => available.includes(p));
        if (filtered.length > 0) requestedProps = filtered;
      }

      const picked = await nav.contacts.select(requestedProps, {
        multiple: true,
      });

      const blobToDataUrl = (blob: Blob): Promise<string> =>
        new Promise((resolve) => {
          if (blob.size > 160000) {
            resolve('');
            return;
          }
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        });

      const entries = await Promise.all(
        picked.map(async (item) => {
          const iconBlob = item.icon?.[0];
          const photoUrl = iconBlob ? await blobToDataUrl(iconBlob) : '';
          return {
            name: item.name?.[0] || item.tel?.[0] || item.email?.[0] || '',
            phone: (item.tel?.[0] || '').trim(),
            allPhones: (item.tel || []).map((t) => t.trim()).filter(Boolean),
            email: (item.email?.[0] || '').trim(),
            photoUrl,
            source: 'phone' as const,
          };
        })
      );

      const { importedCount, onlineMatchedCount } = await saveBatchContacts(entries);
      if (importedCount > 0) {
        notify(
          onlineMatchedCount > 0
            ? `Synced ${importedCount} phone contact${importedCount > 1 ? 's' : ''} (${onlineMatchedCount} on Mirex Online!)`
            : `Synced ${importedCount} contact${importedCount > 1 ? 's' : ''} from your phone`
        );
      } else if (picked.length > 0) {
        notify('Selected phone numbers are already in your contacts.');
      }
      return {
        supported: true,
        blockedByFrame: false,
        importedCount,
        onlineMatchedCount,
      };
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      const errMsg = err instanceof Error ? err.message : '';
      const isFrameOrSecurityBlocked =
        errName === 'SecurityError' ||
        /top-level|frame|permission|not allowed|security/i.test(errMsg);
      if (isFrameOrSecurityBlocked) {
        return {
          supported: false,
          blockedByFrame: true,
          importedCount: 0,
          onlineMatchedCount: 0,
        };
      }
      return {
        supported: true,
        blockedByFrame: false,
        importedCount: 0,
        onlineMatchedCount: 0,
      };
    }
  }, [notify, saveBatchContacts]);

  const importVCardContacts = useCallback(
    async (file: File): Promise<number> => {
      const text = await file.text();
      const isCsv =
        file.name.toLowerCase().endsWith('.csv') ||
        !text.toUpperCase().includes('BEGIN:VCARD');
      const parsed = isCsv ? parseCsvContactsFile(text) : parseVCardFile(text);

      const { importedCount, onlineMatchedCount } = await saveBatchContacts(
        parsed.map((entry) => ({
          name: entry.name,
          phone: entry.phone,
          email: entry.email,
          source: 'vcf' as const,
        }))
      );

      notify(
        importedCount > 0
          ? onlineMatchedCount > 0
            ? `Imported ${importedCount} contact${importedCount === 1 ? '' : 's'} (${onlineMatchedCount} on Mirex Online!)`
            : `Imported ${importedCount} phone contact${importedCount === 1 ? '' : 's'} from ${file.name}`
          : `No new contacts found in ${file.name}`
      );
      return importedCount;
    },
    [notify, saveBatchContacts]
  );

  const importBulkPhoneNumbers = useCallback(
    async (
      rawText: string
    ): Promise<{ importedCount: number; onlineMatchedCount: number }> => {
      const parsed = parsePhoneNumberLines(rawText);
      if (parsed.length === 0) {
        notify('Enter at least one valid phone number (e.g. +1 415 555 0199)');
        return { importedCount: 0, onlineMatchedCount: 0 };
      }

      const { importedCount, onlineMatchedCount } = await saveBatchContacts(
        parsed.map((entry) => ({
          name: entry.name,
          phone: entry.phone,
          email: entry.email,
          source: 'phone' as const,
        }))
      );

      if (importedCount > 0) {
        notify(
          onlineMatchedCount > 0
            ? `Added ${importedCount} number${importedCount === 1 ? '' : 's'} (${onlineMatchedCount} active on Mirex Online!)`
            : `Added ${importedCount} phone number${importedCount === 1 ? '' : 's'} to Mirex`
        );
      } else {
        notify('Those phone numbers are already saved in your contacts.');
      }
      return { importedCount, onlineMatchedCount };
    },
    [notify, saveBatchContacts]
  );

  // Start or open a 1-on-1 conversation (auto-resolves live Mirex account if recently registered)
  const startDirectChat = useCallback(
    async (contact: Contact): Promise<string> => {
      let effectiveContact = contact;

      if (!effectiveContact.linkedUid && firebaseUser && (effectiveContact.email || effectiveContact.phone)) {
        const liveMatch =
          (effectiveContact.email
            ? await lookupDirectoryFriend(effectiveContact.email)
            : null) ||
          (effectiveContact.phone
            ? await lookupDirectoryFriend(effectiveContact.phone)
            : null);

        if (liveMatch && liveMatch.uid && liveMatch.uid !== firebaseUser.uid) {
          effectiveContact = {
            ...effectiveContact,
            linkedUid: liveMatch.uid,
            photoUrl: liveMatch.photoUrl || effectiveContact.photoUrl,
          };
          if (!effectiveContact.id.startsWith('inv_')) {
            void updateDoc(doc(db, 'users', firebaseUser.uid, 'contacts', effectiveContact.id), {
              linkedUid: liveMatch.uid,
              photoUrl: effectiveContact.photoUrl,
              source: 'directory',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }

      const hasCloudPeer =
        Boolean(effectiveContact.linkedUid) &&
        !effectiveContact.linkedUid.startsWith('offline_') &&
        !effectiveContact.linkedUid.startsWith('offline_');
      const peerUid = hasCloudPeer
        ? effectiveContact.linkedUid
        : `offline_${effectiveContact.id}`;
      const existing = conversations.find(
        (c) =>
          c.type === 'direct' &&
          c.participantIds.includes(currentUid) &&
          c.participantIds.includes(peerUid)
      );
      if (existing) {
        if (deletedConvIdSet.has(existing.id)) {
          updateCurrentUidPrefs((prev) => ({
            ...prev,
            deletedConvIds: (prev.deletedConvIds || []).filter((id) => id !== existing.id),
          }));
        }
        setActiveConvId(existing.id);
        return existing.id;
      }

      if (!firebaseUser || !hasCloudPeer) {
        const convId = firebaseUser
          ? `conv_offline_${effectiveContact.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120)
          : safeId('conv_direct');
        const alreadyLocal = localWs.conversations.find((c) => c.id === convId);
        if (alreadyLocal) {
          if (deletedConvIdSet.has(convId)) {
            updateCurrentUidPrefs((prev) => ({
              ...prev,
              deletedConvIds: (prev.deletedConvIds || []).filter((id) => id !== convId),
            }));
          }
          setActiveConvId(convId);
          return convId;
        }
        const nowMs = Date.now();
        const newConv: Conversation = {
          id: convId,
          type: 'direct',
          title: effectiveContact.name,
          description: hasCloudPeer
            ? 'Direct conversation'
            : 'Saved on this device · Invite friend to sync across devices',
          photoUrl: effectiveContact.photoUrl,
          creatorId: currentUid,
          participantIds: [currentUid, peerUid],
          adminIds: [currentUid, peerUid],
          lastMessageText: hasCloudPeer
            ? 'Say hello to start chatting'
            : `${effectiveContact.name} is not on Mirex yet — tap Invite to chat across devices`,
          lastMessageSenderId: currentUid,
          lastMessageAt: nowMs,
          unreadCount: 0,
          createdAt: nowMs,
          updatedAt: nowMs,
        };
        setLocalWs((prev) => ({
          ...prev,
          conversations: [newConv, ...prev.conversations],
          messagesByConv: { ...prev.messagesByConv, [convId]: [] },
        }));
        if (firebaseUser && !hasCloudPeer) {
          notify(`${effectiveContact.name} is saved locally — send an invite link to chat live across devices.`);
        }
        setActiveConvId(convId);
        return convId;
      }

      const sorted = [firebaseUser.uid, peerUid].sort();
      const convId = `direct_${sorted[0]}_${sorted[1]}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 120);
      const convRef = doc(db, 'conversations', convId);

      try {
        const snap = await getDoc(convRef);
        if (!snap.exists()) {
          const participants = [firebaseUser.uid, peerUid];
          const batch = writeBatch(db);
          batch.set(convRef, {
            id: convId,
            type: 'direct',
            title: effectiveContact.name.slice(0, 100),
            description: 'Direct conversation',
            photoUrl: effectiveContact.photoUrl.slice(0, 300000),
            creatorId: firebaseUser.uid,
            participantIds: participants,
            adminIds: participants,
            lastMessageText: 'Conversation started',
            lastMessageSenderId: firebaseUser.uid,
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'conversations', convId, 'members', firebaseUser.uid), {
            uid: firebaseUser.uid,
            displayName: userPublic.displayName.slice(0, 80),
            photoUrl: userPublic.photoUrl.slice(0, 300000),
            role: 'admin',
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (peerUid !== firebaseUser.uid) {
            batch.set(doc(db, 'conversations', convId, 'members', peerUid), {
              uid: peerUid,
              displayName: effectiveContact.name.slice(0, 80),
              photoUrl: effectiveContact.photoUrl.slice(0, 300000),
              role: 'member',
              joinedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
        if (deletedConvIdSet.has(convId)) {
          updateCurrentUidPrefs((prev) => ({
            ...prev,
            deletedConvIds: (prev.deletedConvIds || []).filter((id) => id !== convId),
          }));
        }
        setActiveConvId(convId);
        return convId;
      } catch (err) {
        notify('Could not open cloud chat right now — check connection or Firestore rules.');
        handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}`);
        return '';
      }
    },
    [
      conversations,
      currentUid,
      deletedConvIdSet,
      firebaseUser,
      localWs.conversations,
      lookupDirectoryFriend,
      notify,
      updateCurrentUidPrefs,
      userPublic.displayName,
      userPublic.photoUrl,
    ]
  );

  // Create a new Group Chat
  const createGroup = useCallback(
    async (input: {
      title: string;
      description?: string;
      photoUrl?: string;
      selectedContacts: Contact[];
    }): Promise<string> => {
      const title = input.title.trim().slice(0, 100) || 'New Group';
      const description = (input.description || '').trim().slice(0, 300);
      const photoUrl = (input.photoUrl || '').slice(0, 300000);
      const groupId = safeId('grp');

      const memberUids = new Set<string>([currentUid]);
      const members: ConversationMember[] = [
        {
          uid: currentUid,
          displayName: userPublic.displayName,
          photoUrl: userPublic.photoUrl,
          role: 'admin',
          joinedAt: Date.now(),
          updatedAt: Date.now(),
        },
      ];

      input.selectedContacts.forEach((c) => {
        const uid = c.linkedUid || `contact_${c.id}`;
        if (!memberUids.has(uid) && memberUids.size < 50) {
          memberUids.add(uid);
          members.push({
            uid,
            displayName: c.name,
            photoUrl: c.photoUrl,
            role: 'member',
            joinedAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      });

      if (!firebaseUser) {
        const nowMs = Date.now();
        const conv: Conversation = {
          id: groupId,
          type: 'group',
          title,
          description,
          photoUrl,
          creatorId: currentUid,
          participantIds: Array.from(memberUids),
          adminIds: [currentUid],
          lastMessageText: `Group created with ${members.length} members`,
          lastMessageSenderId: currentUid,
          lastMessageAt: nowMs,
          unreadCount: 0,
          createdAt: nowMs,
          updatedAt: nowMs,
        };
        setLocalWs((prev) => ({
          ...prev,
          conversations: [conv, ...prev.conversations],
          membersByConv: { ...prev.membersByConv, [groupId]: members },
          messagesByConv: {
            ...prev.messagesByConv,
            [groupId]: [
              {
                id: safeId('msg'),
                conversationId: groupId,
                senderId: currentUid,
                senderName: userPublic.displayName,
                type: 'text',
                text: `Created group "${title}"`,
                mediaUrl: '',
                callType: '',
                callDurationSec: 0,
                createdAt: nowMs,
              },
            ],
          },
        }));
        setActiveConvId(groupId);
        notify(`Group "${title}" created`);
        return groupId;
      }

      try {
        const batch = writeBatch(db);
        const convRef = doc(db, 'conversations', groupId);
        batch.set(convRef, {
          id: groupId,
          type: 'group',
          title,
          description,
          photoUrl,
          creatorId: firebaseUser.uid,
          participantIds: Array.from(memberUids),
          adminIds: [firebaseUser.uid],
          lastMessageText: `Group created with ${members.length} members`,
          lastMessageSenderId: firebaseUser.uid,
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        members.forEach((m) => {
          batch.set(doc(db, 'conversations', groupId, 'members', m.uid), {
            uid: m.uid,
            displayName: m.displayName.slice(0, 80),
            photoUrl: m.photoUrl.slice(0, 300000),
            role: m.role,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });

        await batch.commit();
        setActiveConvId(groupId);
        notify(`Group "${title}" created`);
        return groupId;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `conversations/${groupId}`);
      }
    },
    [currentUid, firebaseUser, notify, userPublic.displayName, userPublic.photoUrl]
  );

  // Ensure a joined discoverable group exists in local workspace when offline / signed-out
  const ensureLocalGroupConversation = useCallback(
    (group: DiscoverableGroup): string => {
      const convId = group.conversationId || group.id;
      const exists = localWs.conversations.some((c) => c.id === convId);
      if (!exists) {
        const nowMs = Date.now();
        const conv: Conversation = {
          id: convId,
          type: 'group',
          title: group.title,
          description: group.description,
          photoUrl: group.photoUrl || '',
          creatorId: group.creatorId || 'mirex_official',
          participantIds: Array.from(new Set([...(group.memberIds || []), currentUid])),
          adminIds:
            group.creatorId === 'mirex_official'
              ? ['mirex_official', currentUid]
              : [group.creatorId || currentUid],
          lastMessageText: `Joined ${group.title}`,
          lastMessageSenderId: currentUid,
          lastMessageAt: nowMs,
          unreadCount: 0,
          createdAt: nowMs,
          updatedAt: nowMs,
        };
        const myMember: ConversationMember = {
          uid: currentUid,
          displayName: userPublic.displayName,
          photoUrl: userPublic.photoUrl,
          role: group.creatorId === currentUid ? 'admin' : 'member',
          joinedAt: nowMs,
          updatedAt: nowMs,
        };
        setLocalWs((prev) => {
          if (prev.conversations.some((c) => c.id === convId)) return prev;
          return {
            ...prev,
            conversations: [conv, ...prev.conversations],
            membersByConv: {
              ...prev.membersByConv,
              [convId]: [myMember],
            },
          };
        });
      }
      setActiveConvId(convId);
      return convId;
    },
    [currentUid, localWs.conversations, userPublic.displayName, userPublic.photoUrl]
  );

  // Add member to group
  const addGroupMember = useCallback(
    async (convId: string, contact: Contact) => {
      const targetUid = contact.linkedUid || `contact_${contact.id}`;
      const conv = conversations.find((c) => c.id === convId);
      if (!conv || conv.participantIds.includes(targetUid)) return;
      if (conv.participantIds.length >= 50) {
        notify('Group limit of 50 members reached');
        return;
      }

      if (!firebaseUser || convId.startsWith('conv_')) {
        setLocalWs((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  participantIds: [...c.participantIds, targetUid],
                  updatedAt: Date.now(),
                }
              : c
          ),
          membersByConv: {
            ...prev.membersByConv,
            [convId]: [
              ...(prev.membersByConv[convId] || []),
              {
                uid: targetUid,
                displayName: contact.name,
                photoUrl: contact.photoUrl,
                role: 'member',
                joinedAt: Date.now(),
                updatedAt: Date.now(),
              },
            ],
          },
        }));
        notify(`Added ${contact.name} to ${conv.title}`);
        return;
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'conversations', convId), {
          participantIds: [...conv.participantIds, targetUid],
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'conversations', convId, 'members', targetUid), {
          uid: targetUid,
          displayName: contact.name.slice(0, 80),
          photoUrl: contact.photoUrl.slice(0, 300000),
          role: 'member',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        notify(`Added ${contact.name} to ${conv.title}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
      }
    },
    [conversations, firebaseUser, notify]
  );

  // Remove member from group
  const removeGroupMember = useCallback(
    async (convId: string, memberUid: string) => {
      const conv = conversations.find((c) => c.id === convId);
      if (!conv) return;

      const nextParticipants = conv.participantIds.filter((id) => id !== memberUid);
      const nextAdmins = conv.adminIds.filter((id) => id !== memberUid);
      if (nextAdmins.length === 0 && nextParticipants.length > 0) {
        nextAdmins.push(nextParticipants[0]);
      }

      if (!firebaseUser || convId.startsWith('conv_')) {
        setLocalWs((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  participantIds: nextParticipants,
                  adminIds: nextAdmins,
                  updatedAt: Date.now(),
                }
              : c
          ),
          membersByConv: {
            ...prev.membersByConv,
            [convId]: (prev.membersByConv[convId] || []).filter(
              (m) => m.uid !== memberUid
            ),
          },
        }));
        notify('Member removed from group');
        return;
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'conversations', convId), {
          participantIds: nextParticipants,
          adminIds: nextAdmins,
          updatedAt: serverTimestamp(),
        });
        batch.delete(doc(db, 'conversations', convId, 'members', memberUid));
        await batch.commit();
        notify('Member removed from group');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
      }
    },
    [conversations, firebaseUser, notify]
  );

  const updateGroupInfo = useCallback(
    async (
      convId: string,
      patch: { title?: string; description?: string; photoUrl?: string }
    ) => {
      const conv = conversations.find((c) => c.id === convId && c.type === 'group');
      if (!conv) return;
      const nextTitle =
        patch.title !== undefined ? patch.title.trim().slice(0, 100) || conv.title : conv.title;
      const nextDesc =
        patch.description !== undefined ? patch.description.trim().slice(0, 300) : conv.description;
      const nextPhoto =
        patch.photoUrl !== undefined ? patch.photoUrl.slice(0, 300000) : conv.photoUrl;

      if (!firebaseUser || convId.startsWith('conv_')) {
        setLocalWs((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  title: nextTitle,
                  description: nextDesc,
                  photoUrl: nextPhoto,
                  updatedAt: Date.now(),
                }
              : c
          ),
        }));
        notify('Group info updated');
        return;
      }

      try {
        await updateDoc(doc(db, 'conversations', convId), {
          title: nextTitle,
          description: nextDesc,
          photoUrl: nextPhoto,
          updatedAt: serverTimestamp(),
        });
        notify('Group info updated');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
      }
    },
    [conversations, firebaseUser, notify]
  );

  const sendMessage = useCallback(
    async (
      convId: string,
      payload: {
        type: 'text' | 'image' | 'audio' | 'call';
        text?: string;
        mediaUrl?: string;
        callType?: '' | 'audio' | 'video';
        callDurationSec?: number;
        forwarded?: boolean;
        replyToId?: string;
        replyToSender?: string;
        replyToText?: string;
      }
    ) => {
      const targetConv = conversations.find((c) => c.id === convId);
      if (targetConv?.type === 'direct') {
        const directPeer = targetConv.participantIds.find((id) => id !== currentUid);
        if (directPeer && blockedUidSet.has(directPeer)) {
          notify('You blocked this contact. Unblock to send messages.');
          return;
        }
      }
      if (deletedConvIdSet.has(convId)) {
        updateCurrentUidPrefs((prev) => ({
          ...prev,
          deletedConvIds: (prev.deletedConvIds || []).filter((id) => id !== convId),
        }));
      }

      const msgId = safeId('msg');
      const text = (payload.text || '').slice(0, 2000);
      const mediaUrl = (payload.mediaUrl || '').slice(0, 350000);
      const callType = payload.callType || '';
      const callDurationSec = payload.callDurationSec || 0;
      const forwarded = Boolean(payload.forwarded);
      const replyToId = payload.replyToId ? payload.replyToId.slice(0, 128) : undefined;
      const replyToSender = payload.replyToSender ? payload.replyToSender.slice(0, 80) : undefined;
      const replyToText = payload.replyToText ? payload.replyToText.slice(0, 300) : undefined;
      const summary = text.startsWith('__MIREX_STICKER__|')
        ? `Sticker · ${text.split('|')[2] || 'Animated'}`
        : text.startsWith('[[MIREX_STICKER]]')
          ? `Sticker · ${text.replace('[[MIREX_STICKER]]', '').split('|')[1] || 'Animated'}`
          : text.startsWith('__MIREX_GIF__|')
          ? `GIF · ${text.split('|')[1] || 'Animated'}`
          : text.startsWith('__MIREX_DOC__|')
            ? `Document · ${text.split('|')[1] || 'File'}`
            : text.startsWith('__MIREX_VIDEO__|')
              ? `Video · ${text.split('|')[1] || 'Clip'}`
              : payload.type === 'image'
                ? text
                  ? `Photo: ${text}`
                  : 'Photo'
                : payload.type === 'audio'
                  ? text || 'Voice message'
                  : payload.type === 'call'
                    ? `${callType === 'video' ? 'Video' : 'Voice'} call`
                    : text;

      const nowMs = Date.now();
      const message: Message = {
        id: msgId,
        conversationId: convId,
        senderId: currentUid,
        senderName: userPublic.displayName,
        type: payload.type,
        text,
        mediaUrl,
        callType,
        callDurationSec,
        reactions: {},
        forwarded,
        ...(replyToId ? { replyToId, replyToSender, replyToText } : {}),
        createdAt: nowMs,
      };

      if (payload.type === 'text' || (payload.type === 'image' && text)) {
        setDraftsByConv((prev) => {
          if (!(convId in prev)) return prev;
          const copy = { ...prev };
          delete copy[convId];
          return copy;
        });
      }

      setActiveUnreadBanner((prev) => (prev?.convId === convId ? null : prev));

      if (!firebaseUser || isLocalOnlyConvId(convId)) {
        setLocalWs((prev) => ({
          ...prev,
          messagesByConv: {
            ...prev.messagesByConv,
            [convId]: [...(prev.messagesByConv[convId] || []), message],
          },
          conversations: prev.conversations
            .map((c) =>
              c.id === convId
                ? {
                    ...c,
                    lastMessageText: summary.slice(0, 500),
                    lastMessageSenderId: currentUid,
                    lastMessageAt: nowMs,
                    updatedAt: nowMs,
                    unreadCount: 0,
                  }
                : c
            )
            .sort((a, b) => b.lastMessageAt - a.lastMessageAt),
        }));
        return;
      }

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'conversations', convId, 'messages', msgId), {
          id: msgId,
          conversationId: convId,
          senderId: firebaseUser.uid,
          senderName: userPublic.displayName.slice(0, 80),
          type: payload.type,
          text,
          mediaUrl,
          callType,
          callDurationSec,
          reactions: {},
          forwarded,
          ...(replyToId
            ? {
                replyToId,
                replyToSender: replyToSender || '',
                replyToText: replyToText || '',
              }
            : {}),
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'conversations', convId), {
          lastMessageText: summary.slice(0, 500),
          lastMessageSenderId: firebaseUser.uid,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setCloudReadAtByConv((prev) => ({ ...prev, [convId]: Date.now() }));
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}/messages`);
      }
    },
    [currentUid, firebaseUser, userPublic.displayName]
  );

  const createStatus = useCallback(
    async (input: {
      type: 'image' | 'text';
      mediaUrl?: string;
      caption: string;
      bgColor?: string;
      privacyMode?: 'contacts' | 'except' | 'only';
      excludedIds?: string[];
      includedIds?: string[];
    }) => {
      const statusId = safeId('st');
      const nowMs = Date.now();
      const contactUids = contacts
        .map((c) => c.linkedUid || `contact_${c.id}`)
        .filter(Boolean);

      const privacyMode = input.privacyMode || 'contacts';
      let visibleToIds: string[] = [];

      if (privacyMode === 'contacts') {
        visibleToIds = Array.from(new Set([currentUid, ...contactUids])).slice(0, 50);
      } else if (privacyMode === 'except') {
        const excluded = new Set(input.excludedIds || []);
        const filtered = contactUids.filter((id) => !excluded.has(id));
        visibleToIds = Array.from(new Set([currentUid, ...filtered])).slice(0, 50);
      } else if (privacyMode === 'only') {
        const included = new Set(input.includedIds || []);
        const filtered = contactUids.filter((id) => included.has(id));
        visibleToIds = Array.from(new Set([currentUid, ...filtered])).slice(0, 50);
      } else {
        visibleToIds = Array.from(new Set([currentUid, ...contactUids])).slice(0, 50);
      }

      const statusItem: StatusUpdate = {
        id: statusId,
        authorId: currentUid,
        authorName: userPublic.displayName,
        authorPhotoUrl: userPublic.photoUrl,
        type: input.type,
        mediaUrl: (input.mediaUrl || '').slice(0, 350000),
        caption: input.caption.slice(0, 240),
        bgColor: input.bgColor || '#075E54',
        visibleToIds,
        viewerIds: [],
        createdAt: nowMs,
        updatedAt: nowMs,
      };

      if (!firebaseUser) {
        setLocalWs((prev) => ({
          ...prev,
          statuses: [statusItem, ...prev.statuses],
        }));
        notify('Status update shared');
        return;
      }

      try {
        await setDoc(doc(db, 'statuses', statusId), {
          id: statusId,
          authorId: firebaseUser.uid,
          authorName: userPublic.displayName.slice(0, 80),
          authorPhotoUrl: userPublic.photoUrl.slice(0, 300000),
          type: input.type,
          mediaUrl: statusItem.mediaUrl,
          caption: statusItem.caption,
          bgColor: statusItem.bgColor,
          visibleToIds,
          viewerIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify('Status update shared');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `statuses/${statusId}`);
      }
    },
    [contacts, currentUid, firebaseUser, notify, userPublic.displayName, userPublic.photoUrl]
  );

  const markStatusViewed = useCallback(
    async (statusId: string) => {
      const target = statuses.find((s) => s.id === statusId);
      if (!target || target.viewerIds.includes(currentUid)) return;

      if (!firebaseUser || statusId.startsWith('st_')) {
        setLocalWs((prev) => ({
          ...prev,
          statuses: prev.statuses.map((s) =>
            s.id === statusId && !s.viewerIds.includes(currentUid)
              ? { ...s, viewerIds: [...s.viewerIds, currentUid] }
              : s
          ),
        }));
        return;
      }

      try {
        await updateDoc(doc(db, 'statuses', statusId), {
          viewerIds: arrayUnion(firebaseUser.uid),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `statuses/${statusId}`);
      }
    },
    [currentUid, firebaseUser, statuses]
  );

  const deleteStatus = useCallback(
    async (statusId: string) => {
      if (!statusId) return;
      if (!firebaseUser || statusId.startsWith('st_')) {
        setLocalWs((prev) => ({
          ...prev,
          statuses: prev.statuses.filter((s) => s.id !== statusId),
        }));
        notify('Status update deleted');
        return;
      }

      try {
        await deleteDoc(doc(db, 'statuses', statusId));
        notify('Status update deleted');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `statuses/${statusId}`);
      }
    },
    [firebaseUser, notify]
  );

  const addLocalCallRecord = useCallback((call: CallSession) => {
    setLocalWs((prev) => ({
      ...prev,
      calls: [call, ...prev.calls],
    }));
  }, []);

  const clearLocalCalls = useCallback(() => {
    setLocalWs((prev) => ({
      ...prev,
      calls: [],
    }));
    notify('Call log cleared');
  }, [notify]);

  const scheduleCall = useCallback(
    (input: {
      title: string;
      description?: string;
      contactId?: string;
      conversationId?: string;
      type: 'audio' | 'video';
      durationMin?: number;
      scheduledFor: number;
    }): ScheduledCall => {
      const item: ScheduledCall = {
        id: safeId('sched'),
        title: input.title.trim().slice(0, 100) || 'Mirex Meeting',
        description: input.description?.trim().slice(0, 240) || undefined,
        contactId: input.contactId,
        conversationId: input.conversationId,
        type: input.type,
        durationMin: input.durationMin || 30,
        scheduledFor: input.scheduledFor,
        createdAt: Date.now(),
      };
      setLocalWs((prev) => ({
        ...prev,
        scheduledCalls: [item, ...(prev.scheduledCalls || [])].sort(
          (a, b) => a.scheduledFor - b.scheduledFor
        ),
      }));
      notify(`Scheduled "${item.title}"`);
      return item;
    },
    [notify]
  );

  const deleteScheduledCall = useCallback((id: string) => {
    setLocalWs((prev) => ({
      ...prev,
      scheduledCalls: (prev.scheduledCalls || []).filter((s) => s.id !== id),
    }));
  }, []);

  const toggleFavoriteContact = useCallback(
    (contactId: string) => {
      setLocalWs((prev) => {
        const currentFavs = prev.userPrivate.favoriteContactIds || [];
        const exists = currentFavs.includes(contactId);
        const nextFavs = exists
          ? currentFavs.filter((id) => id !== contactId)
          : [...currentFavs, contactId];
        return {
          ...prev,
          contacts: prev.contacts.map((c) =>
            c.id === contactId ? { ...c, isFavorite: !exists } : c
          ),
          userPrivate: {
            ...prev.userPrivate,
            favoriteContactIds: nextFavs,
          },
        };
      });
    },
    []
  );

  const addStandalonePhoto = useCallback(
    (mediaUrl: string, caption: string) => {
      const item: PhotoItem = {
        id: safeId('photo'),
        source: 'upload',
        sourceTitle: 'Camera Roll',
        senderName: userPublic.displayName,
        mediaUrl,
        caption,
        createdAt: Date.now(),
      };
      setLocalWs((prev) => ({
        ...prev,
        extraPhotos: [item, ...prev.extraPhotos],
      }));
      notify('Photo added to Mirex Photos');
    },
    [notify, userPublic.displayName]
  );

  const markConversationRead = useCallback(
    (convId: string) => {
      if (!convId) {
        setActiveConvId('');
        setActiveUnreadBanner(null);
        return;
      }

      // Capture unreviewed incoming messages for the in-chat divider before marking read
      const convMsgs = messagesByConv[convId] || [];
      const currentConv = conversations.find((c) => c.id === convId);
      const currentUnread = currentConv?.unreadCount || 0;
      if (convId !== activeConvId && currentUnread > 0) {
        const peerMsgs = convMsgs.filter((m) => m.senderId !== currentUid);
        const startIdx = Math.max(0, peerMsgs.length - currentUnread);
        const firstUnread = peerMsgs[startIdx];
        if (firstUnread) {
          setActiveUnreadBanner({
            convId,
            firstUnreadMsgId: firstUnread.id,
            count: currentUnread,
          });
        } else {
          setActiveUnreadBanner(null);
        }
      } else if (convId !== activeConvId) {
        setActiveUnreadBanner(null);
      }

      setActiveConvId(convId);

      const latestMsgAt = convMsgs.reduce(
        (max, m) => (m.createdAt > max ? m.createdAt : max),
        0
      );
      setForcedUnreadByConv((prev) => {
        if (!(convId in prev)) return prev;
        const next = { ...prev };
        delete next[convId];
        return next;
      });
      setCloudReadAtByConv((prev) => ({
        ...prev,
        [convId]: Math.max(prev[convId] || 0, Date.now(), latestMsgAt),
      }));
      if (firebaseUser && !isLocalOnlyConvId(convId)) {
        void touchConversationReadReceipt(convId);
      }
      setLocalWs((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId ? { ...c, unreadCount: 0 } : c
        ),
      }));
    },
    [
      activeConvId,
      conversations,
      currentUid,
      firebaseUser,
      messagesByConv,
      touchConversationReadReceipt,
    ]
  );

  const markConversationUnread = useCallback(
    (convId: string) => {
      if (!convId) return;
      const convMsgs = messagesByConv[convId] || [];
      let trailingIncoming = 0;
      let firstTrailingIncomingAt = Date.now();
      for (let i = convMsgs.length - 1; i >= 0; i -= 1) {
        if (convMsgs[i].senderId !== currentUid) {
          trailingIncoming += 1;
          firstTrailingIncomingAt = convMsgs[i].createdAt;
        } else {
          break;
        }
      }
      const nextUnreadCount = Math.max(1, trailingIncoming);

      if (activeConvId === convId) {
        setActiveConvId('');
        setActiveUnreadBanner(null);
      }

      if (!firebaseUser || isLocalOnlyConvId(convId)) {
        if (convId.startsWith('sys_')) {
          setForcedUnreadByConv((prev) => ({ ...prev, [convId]: nextUnreadCount }));
          setCloudReadAtByConv((prev) => ({
            ...prev,
            [convId]: Math.max(0, firstTrailingIncomingAt - 1),
          }));
        } else {
          setLocalWs((prev) => ({
            ...prev,
            conversations: prev.conversations.map((c) =>
              c.id === convId ? { ...c, unreadCount: nextUnreadCount } : c
            ),
          }));
        }
      } else {
        setForcedUnreadByConv((prev) => ({ ...prev, [convId]: nextUnreadCount }));
        setCloudReadAtByConv((prev) => ({
          ...prev,
          [convId]: Math.max(0, firstTrailingIncomingAt - 1),
        }));
      }
      notify('Marked as unread');
    },
    [activeConvId, currentUid, firebaseUser, messagesByConv, notify]
  );

  const deleteMessageForMe = useCallback(
    async (convId: string, messageId: string) => {
      if (!convId || !messageId) return;
      setDeletedForMeByUid((prev) => {
        const existing = prev[currentUid] || [];
        if (existing.includes(messageId)) return prev;
        return {
          ...prev,
          [currentUid]: [...existing, messageId],
        };
      });
      setLocalWs((prev) => ({
        ...prev,
        starredMessages: prev.starredMessages.filter((s) => s.id !== messageId),
      }));
      notify('Deleted for you');
    },
    [currentUid, notify]
  );

  const deleteMessageForEveryone = useCallback(
    async (convId: string, messageId: string) => {
      if (!firebaseUser || isLocalOnlyConvId(convId)) {
        setLocalWs((prev) => {
          const prevMsgs = prev.messagesByConv[convId] || [];
          const nextMsgs = prevMsgs.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  type: 'text' as const,
                  text: 'This message was deleted',
                  mediaUrl: '',
                  callType: '' as const,
                  callDurationSec: 0,
                  reactions: {},
                  deletedForEveryone: true,
                }
              : m
          );
          const wasLast = prevMsgs[prevMsgs.length - 1]?.id === messageId;
          return {
            ...prev,
            messagesByConv: { ...prev.messagesByConv, [convId]: nextMsgs },
            conversations: prev.conversations.map((c) =>
              c.id === convId && wasLast
                ? {
                    ...c,
                    lastMessageText: 'This message was deleted',
                  }
                : c
            ),
            starredMessages: prev.starredMessages.filter((s) => s.id !== messageId),
          };
        });
        notify('Deleted for everyone');
        return;
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'conversations', convId, 'messages', messageId), {
          type: 'text',
          text: 'This message was deleted',
          mediaUrl: '',
          callType: '',
          callDurationSec: 0,
          reactions: {},
          deletedForEveryone: true,
        });
        const convMsgs = cloudMessagesByConv[convId] || [];
        const lastMsg = convMsgs[convMsgs.length - 1];
        if (lastMsg && lastMsg.id === messageId) {
          batch.update(doc(db, 'conversations', convId), {
            lastMessageText: 'This message was deleted',
            lastMessageSenderId: firebaseUser.uid,
            lastMessageAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setLocalWs((prev) => ({
          ...prev,
          starredMessages: prev.starredMessages.filter((s) => s.id !== messageId),
        }));
        notify('Deleted for everyone');
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `conversations/${convId}/messages/${messageId}`
        );
      }
    },
    [cloudMessagesByConv, firebaseUser, notify]
  );

  const deleteMultipleMessages = useCallback(
    async (convId: string, messageIds: string[], mode: 'me' | 'everyone') => {
      const uniqueIds = Array.from(new Set(messageIds)).filter(Boolean);
      if (!convId || uniqueIds.length === 0) return;

      if (mode === 'me') {
        setDeletedForMeByUid((prev) => {
          const existing = prev[currentUid] || [];
          const next = Array.from(new Set([...existing, ...uniqueIds]));
          return { ...prev, [currentUid]: next };
        });
        const idSet = new Set(uniqueIds);
        setLocalWs((prev) => ({
          ...prev,
          starredMessages: prev.starredMessages.filter((s) => !idSet.has(s.id)),
        }));
        notify(`Deleted ${uniqueIds.length} ${uniqueIds.length === 1 ? 'message' : 'messages'} for you`);
        return;
      }

      for (const mid of uniqueIds) {
        await deleteMessageForEveryone(convId, mid);
      }
    },
    [currentUid, deleteMessageForEveryone, notify]
  );

  const blockUser = useCallback(
    (uid: string, name?: string) => {
      if (!uid || uid === currentUid) return;
      updateCurrentUidPrefs((prev) => {
        const list = prev.blockedUids || [];
        if (list.includes(uid)) return prev;
        return { ...prev, blockedUids: [...list, uid] };
      });
      notify(name ? `Blocked ${name}` : 'Contact blocked');
    },
    [currentUid, notify, updateCurrentUidPrefs]
  );

  const unblockUser = useCallback(
    (uid: string, name?: string) => {
      if (!uid) return;
      updateCurrentUidPrefs((prev) => ({
        ...prev,
        blockedUids: (prev.blockedUids || []).filter((id) => id !== uid),
      }));
      notify(name ? `Unblocked ${name}` : 'Contact unblocked');
    },
    [notify, updateCurrentUidPrefs]
  );

  const reportSpamUser = useCallback(
    (uid: string, convId: string, name?: string) => {
      if (uid && uid !== currentUid) {
        updateCurrentUidPrefs((prev) => {
          const list = prev.blockedUids || [];
          return {
            ...prev,
            blockedUids: list.includes(uid) ? list : [...list, uid],
            deletedConvIds: convId
              ? Array.from(new Set([...(prev.deletedConvIds || []), convId]))
              : prev.deletedConvIds,
          };
        });
      }
      if (activeConvId === convId) {
        setActiveConvId('');
      }
      notify(name ? `Reported ${name} as spam & blocked` : 'Reported spam & blocked');
    },
    [activeConvId, currentUid, notify, updateCurrentUidPrefs]
  );

  const toggleMuteConversation = useCallback(
    (convId: string) => {
      if (!convId) return;
      const isMuted = mutedConvIdSet.has(convId);
      updateCurrentUidPrefs((prev) => {
        const list = prev.mutedConvIds || [];
        return {
          ...prev,
          mutedConvIds: isMuted ? list.filter((id) => id !== convId) : [...list, convId],
        };
      });
      notify(isMuted ? 'Notifications unmuted' : 'Notifications muted');
    },
    [mutedConvIdSet, notify, updateCurrentUidPrefs]
  );

  const setConversationsMuted = useCallback(
    (convIds: string[], mute: boolean) => {
      const idSet = new Set(convIds);
      updateCurrentUidPrefs((prev) => {
        const list = prev.mutedConvIds || [];
        const next = mute
          ? Array.from(new Set([...list, ...convIds]))
          : list.filter((id) => !idSet.has(id));
        return { ...prev, mutedConvIds: next };
      });
      notify(
        mute
          ? `Muted ${convIds.length} ${convIds.length === 1 ? 'chat' : 'chats'}`
          : `Unmuted ${convIds.length} ${convIds.length === 1 ? 'chat' : 'chats'}`
      );
    },
    [notify, updateCurrentUidPrefs]
  );

  const togglePinConversation = useCallback(
    (convId: string) => {
      if (!convId) return;
      const isPinned = pinnedConvIdSet.has(convId);
      updateCurrentUidPrefs((prev) => {
        const list = prev.pinnedConvIds || [];
        return {
          ...prev,
          pinnedConvIds: isPinned ? list.filter((id) => id !== convId) : [convId, ...list],
        };
      });
      notify(isPinned ? 'Chat unpinned' : 'Chat pinned to top');
    },
    [notify, pinnedConvIdSet, updateCurrentUidPrefs]
  );

  const setConversationsPinned = useCallback(
    (convIds: string[], pin: boolean) => {
      const idSet = new Set(convIds);
      updateCurrentUidPrefs((prev) => {
        const list = prev.pinnedConvIds || [];
        const next = pin
          ? Array.from(new Set([...convIds, ...list]))
          : list.filter((id) => !idSet.has(id));
        return { ...prev, pinnedConvIds: next };
      });
      notify(
        pin
          ? `Pinned ${convIds.length} ${convIds.length === 1 ? 'chat' : 'chats'}`
          : `Unpinned ${convIds.length} ${convIds.length === 1 ? 'chat' : 'chats'}`
      );
    },
    [notify, updateCurrentUidPrefs]
  );

  const clearConversationMessages = useCallback(
    (convId: string) => {
      if (!convId) return;
      const now = Date.now();
      updateCurrentUidPrefs((prev) => ({
        ...prev,
        clearedBeforeByConv: {
          ...(prev.clearedBeforeByConv || {}),
          [convId]: now,
        },
      }));
      setLocalWs((prev) => ({
        ...prev,
        messagesByConv: { ...prev.messagesByConv, [convId]: [] },
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? { ...c, lastMessageText: 'Messages cleared', unreadCount: 0 }
            : c
        ),
        starredMessages: prev.starredMessages.filter((s) => s.conversationId !== convId),
      }));
      notify('Chat cleared');
    },
    [notify, updateCurrentUidPrefs]
  );

  const deleteConversations = useCallback(
    (convIds: string[]) => {
      const uniqueIds = Array.from(new Set(convIds)).filter(Boolean);
      if (uniqueIds.length === 0) return;
      const idSet = new Set(uniqueIds);
      updateCurrentUidPrefs((prev) => ({
        ...prev,
        deletedConvIds: Array.from(new Set([...(prev.deletedConvIds || []), ...uniqueIds])),
        pinnedConvIds: (prev.pinnedConvIds || []).filter((id) => !idSet.has(id)),
        mutedConvIds: (prev.mutedConvIds || []).filter((id) => !idSet.has(id)),
      }));
      if (activeConvId && idSet.has(activeConvId)) {
        setActiveConvId('');
        setActiveUnreadBanner(null);
      }
      setLocalWs((prev) => {
        const nextMsgs = { ...prev.messagesByConv };
        uniqueIds.forEach((id) => delete nextMsgs[id]);
        return {
          ...prev,
          conversations: prev.conversations.filter((c) => !idSet.has(c.id)),
          messagesByConv: nextMsgs,
          starredMessages: prev.starredMessages.filter((s) => !idSet.has(s.conversationId)),
        };
      });
      notify(`Deleted ${uniqueIds.length} ${uniqueIds.length === 1 ? 'chat' : 'chats'}`);
    },
    [activeConvId, notify, updateCurrentUidPrefs]
  );

  const toggleStarMessage = useCallback(
    (msg: Message, conversationTitle: string) => {
      setLocalWs((prev) => {
        const exists = prev.starredMessages.some((s) => s.id === msg.id);
        const next = exists
          ? prev.starredMessages.filter((s) => s.id !== msg.id)
          : [
              {
                id: msg.id,
                conversationId: msg.conversationId,
                conversationTitle,
                senderName: msg.senderName,
                text: msg.text,
                type: msg.type,
                mediaUrl: msg.mediaUrl,
                createdAt: msg.createdAt,
              },
              ...prev.starredMessages,
            ];
        return { ...prev, starredMessages: next };
      });
    },
    []
  );

  const toggleMessageReaction = useCallback(
    async (convId: string, messageId: string, emoji: string) => {
      const cleanEmoji = emoji.trim().slice(0, 16);
      if (!convId || !messageId || !cleanEmoji) return;

      if (!firebaseUser || isLocalOnlyConvId(convId)) {
        setLocalWs((prev) => ({
          ...prev,
          messagesByConv: {
            ...prev.messagesByConv,
            [convId]: (prev.messagesByConv[convId] || []).map((m) => {
              if (m.id !== messageId) return m;
              const nextReactions = { ...(m.reactions || {}) };
              if (nextReactions[currentUid] === cleanEmoji) {
                delete nextReactions[currentUid];
              } else {
                nextReactions[currentUid] = cleanEmoji;
              }
              return { ...m, reactions: nextReactions };
            }),
          },
        }));
        return;
      }

      const targetMsg = (cloudMessagesByConv[convId] || []).find((m) => m.id === messageId);
      const isRemoving = targetMsg?.reactions?.[firebaseUser.uid] === cleanEmoji;

      try {
        await updateDoc(doc(db, 'conversations', convId, 'messages', messageId), {
          [`reactions.${firebaseUser.uid}`]: isRemoving ? deleteField() : cleanEmoji,
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `conversations/${convId}/messages/${messageId}`
        );
      }
    },
    [cloudMessagesByConv, currentUid, firebaseUser]
  );

  const toggleArchiveConversation = useCallback(
    async (convId: string) => {
      if (!convId) return;
      const isArchived = archivedConvIdSet.has(convId);
      const nextArchived = isArchived
        ? archivedConvIds.filter((id) => id !== convId)
        : Array.from(new Set([convId, ...archivedConvIds])).slice(0, 200);

      if (!firebaseUser || isLocalOnlyConvId(convId)) {
        setLocalWs((prev) => ({
          ...prev,
          userPrivate: {
            ...prev.userPrivate,
            archivedConvIds: nextArchived,
            updatedAt: Date.now(),
          },
        }));
        notify(isArchived ? 'Chat unarchived' : 'Chat archived');
        return;
      }

      const uid = firebaseUser.uid;
      try {
        await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
          archivedConvIds: nextArchived,
          updatedAt: serverTimestamp(),
        });
        notify(isArchived ? 'Chat unarchived' : 'Chat archived');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/info`);
      }
    },
    [archivedConvIdSet, archivedConvIds, firebaseUser, notify]
  );

  const forwardMessage = useCallback(
    async (msg: Message, targetConvIds: string[]) => {
      const uniqueTargets = Array.from(new Set(targetConvIds)).filter(Boolean);
      if (uniqueTargets.length === 0) return;

      const payload: {
        type: 'text' | 'image' | 'audio';
        text?: string;
        mediaUrl?: string;
        forwarded: boolean;
      } =
        msg.type === 'call'
          ? {
              type: 'text',
              text:
                msg.text ||
                `${msg.callType === 'video' ? 'Video' : 'Voice'} call`,
              forwarded: true,
            }
          : {
              type: msg.type,
              text: msg.text,
              mediaUrl: msg.mediaUrl,
              forwarded: true,
            };

      await Promise.all(uniqueTargets.map((convId) => sendMessage(convId, payload)));
      notify(
        `Forwarded to ${uniqueTargets.length} ${uniqueTargets.length === 1 ? 'chat' : 'chats'}`
      );
    },
    [notify, sendMessage]
  );

  const createChannel = useCallback(
    async (input: { title: string; description: string; photoUrl?: string }) => {
      const id = safeId('chn');
      const title = input.title.trim().slice(0, 100) || 'New Channel';
      const description = input.description.trim().slice(0, 300);
      const photoUrl = (input.photoUrl || '').slice(0, 300000);
      const nowMs = Date.now();

      if (!firebaseUser) {
        const ch: Channel = {
          id,
          title,
          description,
          photoUrl,
          creatorId: currentUid,
          followerIds: [currentUid],
          isPublic: true,
          createdAt: nowMs,
          updatedAt: nowMs,
        };
        setLocalWs((prev) => ({
          ...prev,
          channels: [ch, ...prev.channels],
          channelPostsById: { ...prev.channelPostsById, [id]: [] },
        }));
        setActiveChannelId(id);
        notify(`Channel "${title}" created`);
        return id;
      }

      try {
        await setDoc(doc(db, 'channels', id), {
          id,
          title,
          description,
          photoUrl,
          creatorId: firebaseUser.uid,
          followerIds: [firebaseUser.uid],
          isPublic: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setActiveChannelId(id);
        notify(`Channel "${title}" created`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `channels/${id}`);
      }
    },
    [currentUid, firebaseUser, notify]
  );

  const toggleFollowChannel = useCallback(
    async (channel: Channel) => {
      const isFollowing = channel.followerIds.includes(currentUid);
      const nextFollowers = isFollowing
        ? channel.followerIds.filter((id) => id !== currentUid)
        : Array.from(new Set([...channel.followerIds, currentUid])).slice(0, 50);

      if (!firebaseUser || channel.id.startsWith('ch_')) {
        setLocalWs((prev) => ({
          ...prev,
          channels: prev.channels.map((c) =>
            c.id === channel.id ? { ...c, followerIds: nextFollowers } : c
          ),
        }));
        notify(isFollowing ? `Unfollowed ${channel.title}` : `Following ${channel.title}`);
        return;
      }

      try {
        await updateDoc(doc(db, 'channels', channel.id), {
          followerIds: nextFollowers,
          updatedAt: serverTimestamp(),
        });
        notify(isFollowing ? `Unfollowed ${channel.title}` : `Following ${channel.title}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `channels/${channel.id}`);
      }
    },
    [currentUid, firebaseUser, notify]
  );

  const postToChannel = useCallback(
    async (channelId: string, text: string, mediaUrl = '') => {
      const cleanText = text.trim().slice(0, 2000);
      if (!cleanText) return;
      const postId = safeId('cp');

      if (!firebaseUser || channelId.startsWith('ch_')) {
        const post: ChannelPost = {
          id: postId,
          channelId,
          authorId: currentUid,
          text: cleanText,
          mediaUrl: mediaUrl.slice(0, 350000),
          createdAt: Date.now(),
        };
        setLocalWs((prev) => ({
          ...prev,
          channelPostsById: {
            ...prev.channelPostsById,
            [channelId]: [...(prev.channelPostsById[channelId] || []), post],
          },
        }));
        return;
      }

      try {
        await setDoc(doc(db, 'channels', channelId, 'posts', postId), {
          id: postId,
          channelId,
          authorId: firebaseUser.uid,
          text: cleanText,
          mediaUrl: mediaUrl.slice(0, 350000),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `channels/${channelId}/posts/${postId}`
        );
      }
    },
    [currentUid, firebaseUser]
  );

  const createCommunity = useCallback(
    async (input: {
      title: string;
      description: string;
      groupIds: string[];
      photoUrl?: string;
    }) => {
      const id = safeId('comm');
      const title = input.title.trim().slice(0, 100) || 'New Community';
      const description = input.description.trim().slice(0, 300);
      const photoUrl = (input.photoUrl || '').slice(0, 300000);
      const groupIds = input.groupIds.slice(0, 20);
      const nowMs = Date.now();

      if (!firebaseUser) {
        const comm: Community = {
          id,
          title,
          description,
          photoUrl,
          creatorId: currentUid,
          memberIds: [currentUid],
          adminIds: [currentUid],
          groupIds,
          createdAt: nowMs,
          updatedAt: nowMs,
        };
        setLocalWs((prev) => ({
          ...prev,
          communities: [comm, ...prev.communities],
        }));
        notify(`Community "${title}" created`);
        return id;
      }

      try {
        await setDoc(doc(db, 'communities', id), {
          id,
          title,
          description,
          photoUrl,
          creatorId: firebaseUser.uid,
          memberIds: [firebaseUser.uid],
          adminIds: [firebaseUser.uid],
          groupIds,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(`Community "${title}" created`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `communities/${id}`);
      }
    },
    [currentUid, firebaseUser, notify]
  );

  return {
    firebaseUser,
    authReady,
    authLoading,
    authError,
    isCloudMode,
    isGuest,
    guestUser,
    currentUid,
    userPublic,
    userPrivate,
    contacts,
    conversations,
    membersByConv,
    messagesByConv,
    statuses,
    calls,
    scheduledCalls,
    photos,
    channels,
    channelPostsById,
    activeChannelId,
    setActiveChannelId,
    communities,
    starredMessages,
    starredIdSet,
    archivedConvIds,
    archivedConvIdSet,
    blockedUidSet,
    mutedConvIdSet,
    pinnedConvIdSet,
    peerProfiles,
    directoryUsers,
    typingUsersByConv,
    setTypingState,
    draftsByConv,
    setDraftForConv,
    activeConvId,
    activeUnreadBanner,
    setActiveConvId: markConversationRead,
    markConversationUnread,
    toast,
    notify,
    continueAsGuest,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    resetPassword,
    startPhoneAuth,
    confirmPhoneOtp,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    signOutUser,
    updateProfile,
    lookupDirectoryFriend,
    refreshContactsDirectory,
    addContact,
    deleteContact,
    syncDevicePhoneContacts,
    importVCardContacts,
    importBulkPhoneNumbers,
    startDirectChat,
    createGroup,
    ensureLocalGroupConversation,
    updateGroupInfo,
    addGroupMember,
    removeGroupMember,
    sendMessage,
    forwardMessage,
    deleteMessageForMe,
    deleteMessageForEveryone,
    deleteMultipleMessages,
    toggleStarMessage,
    toggleMessageReaction,
    toggleArchiveConversation,
    blockUser,
    unblockUser,
    reportSpamUser,
    toggleMuteConversation,
    setConversationsMuted,
    togglePinConversation,
    setConversationsPinned,
    clearConversationMessages,
    deleteConversations,
    createStatus,
    markStatusViewed,
    deleteStatus,
    createChannel,
    toggleFollowChannel,
    postToChannel,
    createCommunity,
    addLocalCallRecord,
    clearLocalCalls,
    scheduleCall,
    deleteScheduledCall,
    toggleFavoriteContact,
    addStandalonePhoto,
  };
}
