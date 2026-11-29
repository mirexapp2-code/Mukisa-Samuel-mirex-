import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { signInAnonymously, updateProfile, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Edit3,
  Globe,
  LogIn,
  MessageCircle,
  Music,
  Send,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  toMillis,
} from '../lib/firebase';
import { getOrCreateGuestUser, updateStoredGuestDisplayName } from '../lib/guestUser';
import {
  playSoftTone,
  showIncomingMessageBrowserNotification,
} from '../lib/mediaUtils';
import type { UserPublic } from '../types/mirex';
import { Avatar } from './Avatar';

const LIVE_GUEST_NAME_KEY = 'mirex_live_chat_guest_name_v1';
const ONLINE_FRESH_MS = 120_000;

export interface LiveUserItem {
  uid: string;
  displayName: string;
  photoUrl: string;
  isOnline: boolean;
  isGuest: boolean;
  lastSeenMs: number;
}

export interface LiveChatMessageItem {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  receiverName: string;
  text: string;
  timeMs: number;
}

function getPairChatId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

function formatClock(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function LiveChatView({
  firebaseUser,
  currentUid,
  userPublic,
  onOpenAuthModal,
  onUpdateGuestName,
  onNotify,
  onOpenMusic,
}: {
  firebaseUser: User | null;
  currentUid: string;
  userPublic: UserPublic;
  onOpenAuthModal: () => void;
  onUpdateGuestName: (name: string) => void;
  onNotify: (msg: string) => void;
  onOpenMusic?: () => void;
}) {
  const [guestNickname, setGuestNickname] = useState<string>(() => {
    try {
      return localStorage.getItem(LIVE_GUEST_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [nicknameInput, setNicknameInput] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LIVE_GUEST_NAME_KEY);
      if (saved) return saved;
    } catch {
      // Ignore storage error
    }
    return userPublic.displayName && !userPublic.displayName.startsWith('Guest_')
      ? userPublic.displayName
      : '';
  });
  const [editingNickname, setEditingNickname] = useState(false);
  const [joiningGuest, setJoiningGuest] = useState(false);

  const [liveUsers, setLiveUsers] = useState<LiveUserItem[]>([]);
  const [allMessages, setAllMessages] = useState<LiveChatMessageItem[]>([]);
  const [selectedPeerUid, setSelectedPeerUid] = useState<string>('global');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [readCountsByChat, setReadCountsByChat] = useState<Record<string, number>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initializedLiveFeedRef = useRef(false);
  const seenLiveMsgIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const isSignedInReal = Boolean(firebaseUser && !firebaseUser.isAnonymous);
  const hasGuestName = guestNickname.trim().length > 0;
  const isJoined = isSignedInReal || hasGuestName;

  const myIdentity = useMemo(() => {
    if (firebaseUser && !firebaseUser.isAnonymous) {
      return {
        uid: firebaseUser.uid,
        displayName:
          userPublic.displayName || firebaseUser.displayName || 'Mirex User',
        photoUrl: userPublic.photoUrl || firebaseUser.photoURL || '',
        isGuest: false,
      };
    }
    const fallbackGuest = getOrCreateGuestUser();
    const uid = firebaseUser?.uid || currentUid || fallbackGuest.uid;
    const displayName =
      guestNickname.trim() ||
      firebaseUser?.displayName ||
      userPublic.displayName ||
      fallbackGuest.displayName;
    return {
      uid,
      displayName,
      photoUrl: userPublic.photoUrl || '',
      isGuest: true,
    };
  }, [
    currentUid,
    firebaseUser,
    guestNickname,
    userPublic.displayName,
    userPublic.photoUrl,
  ]);

  // Publish & heartbeat online user presence in live_users
  useEffect(() => {
    if (!isJoined || !myIdentity.uid) return;

    const userDocRef = doc(db, 'live_users', myIdentity.uid);

    const pushPresence = async (online: boolean) => {
      try {
        await setDoc(
          userDocRef,
          {
            uid: myIdentity.uid,
            displayName: myIdentity.displayName.slice(0, 80),
            photoUrl: (myIdentity.photoUrl || '').slice(0, 300000),
            isOnline: online,
            isGuest: myIdentity.isGuest,
            lastSeen: serverTimestamp(),
          },
          { merge: true }
        );
        setSyncError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
          setSyncError(
            'Firestore permission denied. Enable Firestore Database & allow rules in Firebase Console.'
          );
        }
        try {
          handleFirestoreError(err, OperationType.WRITE, `live_users/${myIdentity.uid}`);
        } catch {
          // Error logged via handleFirestoreError
        }
      }
    };

    void pushPresence(true);
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pushPresence(true);
      }
    }, 20000);

    const onVisibility = () => {
      void pushPresence(document.visibilityState === 'visible');
    };
    const onUnload = () => {
      void setDoc(
        userDocRef,
        { isOnline: false, lastSeen: serverTimestamp() },
        { merge: true }
      ).catch(() => {});
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onUnload);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onUnload);
      void setDoc(
        userDocRef,
        { isOnline: false, lastSeen: serverTimestamp() },
        { merge: true }
      ).catch(() => {});
    };
  }, [isJoined, myIdentity.displayName, myIdentity.isGuest, myIdentity.photoUrl, myIdentity.uid]);

  // Listen live to online users list (onSnapshot)
  useEffect(() => {
    if (!isJoined) return;
    const qUsers = collection(db, 'live_users');
    const unsub = onSnapshot(
      qUsers,
      (snap) => {
        const now = Date.now();
        const list: LiveUserItem[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            const lastSeenMs = toMillis(data.lastSeen);
            const rawOnline = Boolean(data.isOnline);
            return {
              uid: String(data.uid || d.id),
              displayName: String(data.displayName || 'User'),
              photoUrl: String(data.photoUrl || ''),
              isOnline: rawOnline && now - lastSeenMs < ONLINE_FRESH_MS,
              isGuest: Boolean(data.isGuest),
              lastSeenMs,
            };
          })
          .filter((u) => u.uid !== myIdentity.uid)
          .sort((a, b) => {
            if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
            return b.lastSeenMs - a.lastSeenMs;
          });
        setLiveUsers(list);
        setSyncError(null);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
          setSyncError(
            auth.currentUser
              ? 'Firestore rules blocked reading users. Deploy updated firestore.rules in Firebase Console.'
              : 'Sign in with Google/Email (or enable Anonymous Auth in Firebase Console) to see live users across devices.'
          );
        }
        try {
          handleFirestoreError(err, OperationType.LIST, 'live_users');
        } catch {
          // Error logged via handleFirestoreError
        }
      }
    );
    return () => unsub();
  }, [isJoined, myIdentity.uid]);

  // Listen live to Firestore collection "chats" (onSnapshot)
  useEffect(() => {
    if (!isJoined) return;
    const qChats = query(
      collection(db, 'chats'),
      orderBy('time', 'asc'),
      limitToLast(250)
    );
    const unsub = onSnapshot(
      qChats,
      (snap) => {
        const rows: LiveChatMessageItem[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            chatId: typeof data.chatId === 'string' && data.chatId ? data.chatId : 'global',
            senderId: String(data.senderId || ''),
            senderName: String(data.senderName || 'Guest'),
            receiverId: typeof data.receiverId === 'string' ? data.receiverId : 'global',
            receiverName: typeof data.receiverName === 'string' ? data.receiverName : 'Everyone',
            text: String(data.text || ''),
            timeMs: toMillis(data.time),
          };
        });

        const wasInit = initializedLiveFeedRef.current;
        if (wasInit) {
          const incoming = rows.filter(
            (m) =>
              !seenLiveMsgIdsRef.current.has(m.id) &&
              m.senderId !== myIdentity.uid &&
              (m.chatId === 'global' ||
                m.receiverId === myIdentity.uid ||
                m.chatId.includes(myIdentity.uid))
          );
          if (incoming.length > 0) {
            const latest = incoming[incoming.length - 1];
            playSoftTone('receive');
            showIncomingMessageBrowserNotification({
              title: latest.senderName || 'Live Chat',
              body: latest.text,
              tag: `mirex-live-${latest.chatId}`,
            });
          }
        }
        rows.forEach((m) => seenLiveMsgIdsRef.current.add(m.id));
        initializedLiveFeedRef.current = true;

        setAllMessages(rows);
        setSyncError(null);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
          setSyncError(
            'Firestore rules blocked reading "chats". Enable Firestore Database & allow rules in Firebase Console.'
          );
        }
        try {
          handleFirestoreError(err, OperationType.LIST, 'chats');
        } catch {
          // Error logged via handleFirestoreError
        }
      }
    );
    return () => {
      unsub();
      initializedLiveFeedRef.current = false;
    };
  }, [isJoined, myIdentity.uid]);

  const activePeer = useMemo(
    () =>
      selectedPeerUid === 'global'
        ? null
        : liveUsers.find((u) => u.uid === selectedPeerUid) || null,
    [liveUsers, selectedPeerUid]
  );

  const activeChatId = useMemo(
    () =>
      selectedPeerUid === 'global'
        ? 'global'
        : getPairChatId(myIdentity.uid, selectedPeerUid),
    [myIdentity.uid, selectedPeerUid]
  );

  const activeMessages = useMemo(
    () => allMessages.filter((m) => m.chatId === activeChatId),
    [activeChatId, allMessages]
  );

  // Track read count for active chat so unread dots clear when opened
  useEffect(() => {
    setReadCountsByChat((prev) => ({
      ...prev,
      [activeChatId]: activeMessages.length,
    }));
  }, [activeChatId, activeMessages.length]);

  // Smooth auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeChatId]);

  const freshUsers = useMemo(
    () =>
      liveUsers.map((u) => ({
        ...u,
        isOnline: u.isOnline && nowTick - u.lastSeenMs < ONLINE_FRESH_MS,
      })),
    [liveUsers, nowTick]
  );

  const onlineCount = useMemo(
    () => freshUsers.filter((u) => u.isOnline).length + (isJoined ? 1 : 0),
    [freshUsers, isJoined]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return freshUsers;
    return freshUsers.filter((u) => u.displayName.toLowerCase().includes(q));
  }, [freshUsers, userSearch]);

  const handleJoinAsGuest = async (e: FormEvent) => {
    e.preventDefault();
    const clean = nicknameInput.trim().slice(0, 40);
    if (!clean) {
      onNotify('Please enter a nickname to join chat');
      return;
    }

    setJoiningGuest(true);
    try {
      try {
        localStorage.setItem(LIVE_GUEST_NAME_KEY, clean);
      } catch {
        // Ignore storage error
      }
      updateStoredGuestDisplayName(clean);
      onUpdateGuestName(clean);
      setGuestNickname(clean);
      setEditingNickname(false);

      if (!auth.currentUser) {
        try {
          const cred = await signInAnonymously(auth);
          await updateProfile(cred.user, { displayName: clean }).catch(() => {});
        } catch {
          // Anonymous Auth might not be enabled in Firebase Console yet; continue with local guest UID
        }
      } else if (auth.currentUser.isAnonymous) {
        await updateProfile(auth.currentUser, { displayName: clean }).catch(() => {});
      }
      onNotify(`Joined Live Chat as ${clean}`);
    } finally {
      setJoiningGuest(false);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setDraftText('');
    try {
      await addDoc(collection(db, 'chats'), {
        chatId: activeChatId,
        senderId: myIdentity.uid,
        senderName: myIdentity.displayName,
        receiverId: activePeer ? activePeer.uid : 'global',
        receiverName: activePeer ? activePeer.displayName : 'Everyone',
        text: trimmed.slice(0, 2000),
        time: serverTimestamp(),
      });
      setSyncError(null);
    } catch (err) {
      setDraftText(trimmed);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        setSyncError(
          'Cannot send message: update Firestore Rules to allow read/write in Firebase Console.'
        );
      }
      onNotify('Message could not be sent — check Firestore rules');
      try {
        handleFirestoreError(err, OperationType.WRITE, 'chats');
      } catch {
        // Logged via handleFirestoreError
      }
    } finally {
      setSending(false);
    }
  };

  // Guest Nickname Gate when user is not logged in
  if (!isJoined || editingNickname) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center p-6 bg-[#F0F2F5] dark:bg-[#0B141A]">
        <div className="w-full max-w-md bg-white dark:bg-[#172329] rounded-3xl p-6 sm:p-7 shadow-sm border border-black/8 dark:border-white/10 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#25D366]/15 text-[#1DAA61] dark:text-[#25D366] flex items-center justify-center shrink-0">
              <MessageCircle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#111B21] dark:text-[#E9EDEF]">
                {editingNickname ? 'Change Live Chat Name' : 'Join Mirex Live Chat'}
              </h1>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                Pick a nickname to chat live as a Guest, or sign in with your account.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleJoinAsGuest(e)} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1]">
                Your Nickname
              </span>
              <input
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="e.g. Kampala Boss, Sarah, Guest..."
                maxLength={40}
                autoFocus
                className="w-full h-11 px-4 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]"
              />
            </label>

            <button
              type="submit"
              disabled={joiningGuest}
              className="w-full h-11 rounded-xl bg-[#25D366] text-[#053322] font-bold text-sm hover:brightness-105 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <UserCheck className="w-4 h-4" />
              <span>{joiningGuest ? 'Joining...' : 'Chat as Guest'}</span>
            </button>
          </form>

          <div className="flex items-center gap-2">
            <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
            <span className="text-[11px] text-[#8696A0]">or</span>
            <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="flex-1 h-10 rounded-xl bg-[#EEF6FF] dark:bg-[#132538] text-[#0064E0] dark:text-[#38BDF8] text-xs font-semibold hover:brightness-95 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in with Firebase Auth</span>
            </button>
            {editingNickname && (
              <button
                type="button"
                onClick={() => setEditingNickname(false)}
                className="px-4 h-10 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex bg-white dark:bg-[#111B21] overflow-hidden">
      {/* Left Pane: Online Users List */}
      <aside
        className={`w-full md:w-[340px] lg:w-[360px] border-r border-black/8 dark:border-white/10 flex flex-col shrink-0 bg-white dark:bg-[#111B21] ${
          mobileChatOpen ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Top Header */}
        <div className="px-4 py-3 border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-[#111B21] dark:text-[#E9EDEF]">
                Live Chat
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#25D366]/15 text-[#1DAA61] dark:text-[#25D366] text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#25D366] animate-pulse" />
                {onlineCount} Online
              </span>
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-[#25D366] inline-block shrink-0" />
              <span>
                You: <strong className="text-[#111B21] dark:text-[#E9EDEF]">{myIdentity.displayName}</strong>
              </span>
            </p>
          </div>

          {myIdentity.isGuest && (
            <button
              type="button"
              onClick={() => {
                setNicknameInput(myIdentity.displayName);
                setEditingNickname(true);
              }}
              title="Change Guest nickname"
              className="p-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Search Online Users */}
        <div className="p-3 border-b border-black/5 dark:border-white/5 shrink-0">
          <input
            type="search"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search online users..."
            className="w-full h-9 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]/50"
          />
        </div>

        {syncError && (
          <div className="mx-3 mt-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{syncError}</span>
          </div>
        )}

        {/* User List */}
        <div className="flex-1 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
          {/* Shared Public Live Room */}
          {(() => {
            const globalMsgs = allMessages.filter((m) => m.chatId === 'global');
            const lastGlobal = globalMsgs[globalMsgs.length - 1];
            const unread = Math.max(0, globalMsgs.length - (readCountsByChat.global || 0));
            const selected = selectedPeerUid === 'global';
            return (
              <button
                type="button"
                onClick={() => {
                  setSelectedPeerUid('global');
                  setMobileChatOpen(true);
                }}
                className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#E7FCEB] dark:bg-[#005C4B]/30'
                    : 'hover:bg-[#F5F6F6] dark:hover:bg-[#202C33]'
                }`}
              >
                <div className="relative w-11 h-11 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#25D366] ring-2 ring-white dark:ring-[#111B21]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                      Everyone (Live Room)
                    </p>
                    {lastGlobal && (
                      <span className="text-[10px] text-[#667781] dark:text-[#8696A0] shrink-0">
                        {formatClock(lastGlobal.timeMs)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                      {lastGlobal
                        ? `${lastGlobal.senderName}: ${lastGlobal.text}`
                        : 'Tap to chat live with everyone online'}
                    </p>
                    {unread > 0 && !selected && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-bold flex items-center justify-center">
                        {unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })()}

          {filteredUsers.length === 0 ? (
            <div className="py-10 px-6 text-center space-y-2">
              <Users className="w-8 h-8 text-[#8696A0] mx-auto opacity-70" />
              <p className="text-xs font-medium text-[#667781] dark:text-[#8696A0]">
                {userSearch.trim()
                  ? 'No users match your search.'
                  : 'No other users online yet. Open Mirex on another phone or browser tab and tap Chat to see them live!'}
              </p>
            </div>
          ) : (
            filteredUsers.map((peer) => {
              const pairId = getPairChatId(myIdentity.uid, peer.uid);
              const pairMsgs = allMessages.filter((m) => m.chatId === pairId);
              const lastMsg = pairMsgs[pairMsgs.length - 1];
              const unread = Math.max(0, pairMsgs.length - (readCountsByChat[pairId] || 0));
              const selected = selectedPeerUid === peer.uid;

              return (
                <button
                  key={peer.uid}
                  type="button"
                  onClick={() => {
                    setSelectedPeerUid(peer.uid);
                    setMobileChatOpen(true);
                  }}
                  className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#E7FCEB] dark:bg-[#005C4B]/30'
                      : 'hover:bg-[#F5F6F6] dark:hover:bg-[#202C33]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Avatar name={peer.displayName} photoUrl={peer.photoUrl} size="md" />
                    <span
                      title={peer.isOnline ? 'Online' : 'Offline'}
                      className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white dark:ring-[#111B21] ${
                        peer.isOnline ? 'bg-[#25D366]' : 'bg-[#8696A0]'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {peer.displayName}
                      </p>
                      <span className="text-[10px] text-[#667781] dark:text-[#8696A0] shrink-0">
                        {lastMsg ? formatClock(lastMsg.timeMs) : peer.isOnline ? 'Online' : 'Away'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate flex items-center gap-1.5">
                        {peer.isOnline && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] shrink-0" />
                        )}
                        <span className="truncate">
                          {lastMsg
                            ? `${lastMsg.senderId === myIdentity.uid ? 'You: ' : ''}${lastMsg.text}`
                            : peer.isOnline
                              ? 'Online now — tap to chat'
                              : 'Tap to send message'}
                        </span>
                      </p>
                      {unread > 0 && !selected && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-bold flex items-center justify-center">
                          {unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Pane: Active Live Chat Screen */}
      <section
        className={`flex-1 flex flex-col min-w-0 h-full mirex-wallpaper ${
          mobileChatOpen ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Chat Header */}
        <header className="px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-[#202C33] border-b border-black/8 dark:border-white/10 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileChatOpen(false)}
            aria-label="Back to online users"
            className="md:hidden p-2 -ml-1 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          {activePeer ? (
            <div className="relative shrink-0">
              <Avatar name={activePeer.displayName} photoUrl={activePeer.photoUrl} size="sm" />
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[#F0F2F5] dark:ring-[#202C33] ${
                  activePeer.isOnline ? 'bg-[#25D366]' : 'bg-[#8696A0]'
                }`}
              />
            </div>
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
              {activePeer ? activePeer.displayName : 'Everyone (Live Room)'}
            </h2>
            <p className="text-[11px] text-[#1DAA61] dark:text-[#25D366] flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  activePeer ? (activePeer.isOnline ? 'bg-[#25D366]' : 'bg-[#8696A0]') : 'bg-[#25D366]'
                }`}
              />
              <span>
                {activePeer
                  ? activePeer.isOnline
                    ? 'Online · Live Firestore sync'
                    : 'Offline · Messages deliver live'
                  : `${onlineCount} online · Live Firestore sync`}
              </span>
            </p>
          </div>

          {onOpenMusic && (
            <button
              type="button"
              onClick={onOpenMusic}
              aria-label="Back to Music player"
              title="Tap to go back to Music to see player and stop/pause song"
              className="p-2 rounded-xl bg-[#25D366]/15 text-[#25D366] hover:bg-[#25D366]/25 cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <Music className="w-4 h-4" />
              <span className="text-xs font-bold hidden sm:inline">Music</span>
            </button>
          )}
        </header>

        {/* Live Messages Stream */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-2.5">
          {activeMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <div className="max-w-xs bg-white/95 dark:bg-[#1F2C34]/95 rounded-2xl p-5 shadow-xs border border-black/5 dark:border-white/10 space-y-2">
                <MessageCircle className="w-8 h-8 text-[#25D366] mx-auto" />
                <p className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  {activePeer
                    ? `Start chatting with ${activePeer.displayName}`
                    : 'Welcome to Mirex Live Chat'}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                  Send a message below — it appears instantly for both people in real time.
                </p>
              </div>
            </div>
          ) : (
            activeMessages.map((msg) => {
              const isMine = msg.senderId === myIdentity.uid;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 shadow-xs ${
                      isMine
                        ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] rounded-tr-sm'
                        : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-tl-sm'
                    }`}
                  >
                    {!isMine && (
                      <p className="text-[11px] font-bold text-[#1DAA61] dark:text-[#25D366] mb-0.5">
                        {msg.senderName}
                      </p>
                    )}
                    <p className="text-sm whitespace-pre-wrap break-words leading-snug">
                      {msg.text}
                    </p>
                    <p className="text-[10px] text-[#667781] dark:text-[#AEBAC1] text-right mt-1 tabular-nums">
                      {formatClock(msg.timeMs)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Bottom Input Box + Send Button */}
        <form
          onSubmit={(e) => void handleSendMessage(e)}
          className="px-3 py-2.5 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-black/8 dark:border-white/10 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={
              activePeer
                ? `Message ${activePeer.displayName}...`
                : 'Type a live message...'
            }
            maxLength={2000}
            className="flex-1 h-10 px-4 rounded-full bg-white dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]"
          />
          <button
            type="submit"
            disabled={!draftText.trim() || sending}
            aria-label="Send message"
            className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0 hover:bg-[#1DAA61] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
