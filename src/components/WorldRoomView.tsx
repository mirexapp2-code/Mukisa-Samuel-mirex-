import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  Camera,
  Check,
  Crown,
  Flag,
  Globe,
  Heart,
  MessageCircle,
  Mic,
  Phone,
  Reply,
  Send,
  ShieldAlert,
  Shuffle,
  Smile,
  Sparkles,
  Square,
  Sticker as StickerIcon,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  WORLD_COUNTRIES,
  WORLD_INTERESTS,
  WORLD_ROOMS,
} from '../hooks/useRewardsAndWorld';
import {
  blobToDataUrl,
  compressImageFile,
  createAudioRecorder,
  formatSeconds,
} from '../lib/mediaUtils';
import { decodeStickerToken, encodeStickerToken, type StickerItem } from '../lib/stickerCatalog';
import { StickerPickerOverlay } from './StickerTrayAndStore';
import type {
  UserPublic,
  WorldFriendRequest,
  WorldInterest,
  WorldProfile,
  WorldRoomMessage,
} from '../types/mirex';

interface WorldRoomViewProps {
  currentUid: string;
  isSignedIn: boolean;
  userPublic: UserPublic;
  myWorldProfile: WorldProfile | null;
  worldProfiles: WorldProfile[];
  worldMessages: WorldRoomMessage[];
  activeRoomId: string;
  setActiveRoomId: (roomId: string) => void;
  worldFriendRequests: WorldFriendRequest[];
  worldFollowingIds: Set<string>;
  blockedUidSet: Set<string>;
  balanceUgx: number;
  onSaveProfile: (input: {
    username: string;
    countryCode: string;
    countryName: string;
    countryFlag: string;
    interests: WorldInterest[];
    bio: string;
  }) => Promise<boolean>;
  onSendMessage: (input: {
    roomId: string;
    type: WorldRoomMessage['type'];
    text?: string;
    mediaUrl?: string;
    replyTo?: { id: string; senderName: string; text: string } | null;
  }) => Promise<boolean>;
  onToggleReaction: (roomId: string, msg: WorldRoomMessage, emoji: string) => Promise<void>;
  onSendGiftUgx: (input: {
    roomId: string;
    toUid: string;
    toName: string;
    amountUgx: number;
  }) => Promise<boolean>;
  onSendFriendRequest: (target: WorldProfile) => Promise<void>;
  onRespondFriendRequest: (req: WorldFriendRequest, status: 'accepted' | 'declined') => Promise<void>;
  onToggleFollow: (targetUid: string, targetName: string) => Promise<void>;
  onBlockUser: (targetUid: string, targetName: string) => Promise<void>;
  onReportUser: (targetUid: string, reason: string, roomId: string) => Promise<void>;
  onOpenPrivateChat: (peerUid: string, peerName: string, peerPhoto: string) => Promise<void>;
  onStartDirectCall: (
    peerUid: string,
    peerName: string,
    peerPhoto: string,
    callType: 'audio' | 'video'
  ) => Promise<void>;
  onAddFriendToContacts: (peerUid: string, peerName: string, peerPhoto: string) => Promise<void>;
  onOpenAuthPrompt: () => void;
  onNotify: (msg: string) => void;
}

const WORLD_EMOJIS = ['😀', '😂', '❤️', '🔥', '⚽', '🎵', '🎬', '🎷', '🙌', '🌍', '🇺🇬', '🥳'];
const REACTION_CHOICES = ['👍', '❤️', '😂', '🔥', '⚽'];

export const WorldRoomView: React.FC<WorldRoomViewProps> = ({
  currentUid,
  isSignedIn,
  userPublic,
  myWorldProfile,
  worldProfiles,
  worldMessages,
  activeRoomId,
  setActiveRoomId,
  worldFriendRequests,
  worldFollowingIds,
  blockedUidSet,
  balanceUgx,
  onSaveProfile,
  onSendMessage,
  onToggleReaction,
  onSendGiftUgx,
  onSendFriendRequest,
  onRespondFriendRequest,
  onToggleFollow,
  onBlockUser,
  onReportUser,
  onOpenPrivateChat,
  onStartDirectCall,
  onAddFriendToContacts,
  onOpenAuthPrompt,
  onNotify,
}) => {
  const [subView, setSubView] = useState<'feed' | 'rooms'>('feed');
  const [interestFilter, setInterestFilter] = useState<'All' | WorldInterest>('All');
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Profile form state
  const [username, setUsername] = useState(
    myWorldProfile?.username || userPublic.displayName.replace(/\s+/g, '') || 'MirexFan'
  );
  const [countryCode, setCountryCode] = useState(myWorldProfile?.countryCode || 'UG');
  const [selectedInterests, setSelectedInterests] = useState<WorldInterest[]>(
    myWorldProfile?.interests || ['Football', 'Music']
  );
  const [bio, setBio] = useState(myWorldProfile?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Room chat composer
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; senderName: string; text: string } | null>(null);
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [showStickerTray, setShowStickerTray] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recorderRef = useRef<ReturnType<typeof createAudioRecorder> | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Selected person modal / match card / gift / report
  const [inspectedUser, setInspectedUser] = useState<WorldProfile | null>(null);
  const [matchedUser, setMatchedUser] = useState<WorldProfile | null>(null);
  const [giftTarget, setGiftTarget] = useState<{ uid: string; name: string } | null>(null);
  const [reportTarget, setReportTarget] = useState<{ uid: string; name: string } | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null);

  const visibleWorldPeople = useMemo(() => {
    const others = worldProfiles.filter(
      (p) => p.uid !== currentUid && !blockedUidSet.has(p.uid)
    );
    if (interestFilter === 'All') return others;
    return others.filter((p) => p.interests.includes(interestFilter));
  }, [worldProfiles, currentUid, blockedUidSet, interestFilter]);

  const pendingIncomingRequests = useMemo(
    () =>
      worldFriendRequests.filter(
        (r) => r.toUid === currentUid && r.status === 'pending'
      ),
    [worldFriendRequests, currentUid]
  );

  const friendStatusWith = (targetUid: string): 'friends' | 'pending_out' | 'pending_in' | 'none' => {
    const match = worldFriendRequests.find(
      (r) =>
        (r.fromUid === currentUid && r.toUid === targetUid) ||
        (r.fromUid === targetUid && r.toUid === currentUid)
    );
    if (!match) return 'none';
    if (match.status === 'accepted') return 'friends';
    if (match.status === 'pending') {
      return match.fromUid === currentUid ? 'pending_out' : 'pending_in';
    }
    return 'none';
  };

  const activeRoom = useMemo(
    () => WORLD_ROOMS.find((r) => r.id === activeRoomId) || WORLD_ROOMS[0],
    [activeRoomId]
  );

  const handleFindNewFriend = () => {
    if (!isSignedIn) {
      onOpenAuthPrompt();
      return;
    }
    const candidates = worldProfiles.filter(
      (p) => p.uid !== currentUid && !blockedUidSet.has(p.uid)
    );
    if (candidates.length === 0) {
      onNotify('No other real users online in World Room right now — join a Public Room or invite friends!');
      return;
    }
    const myCountry = myWorldProfile?.countryCode || 'UG';
    const farCountryUsers = candidates.filter((p) => p.countryCode !== myCountry);
    const pool = farCountryUsers.length > 0 ? farCountryUsers : candidates;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    setMatchedUser(picked);
  };

  const handleSaveProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const country = WORLD_COUNTRIES.find((c) => c.code === countryCode) || WORLD_COUNTRIES[0];
    setSavingProfile(true);
    const ok = await onSaveProfile({
      username,
      countryCode: country.code,
      countryName: country.name,
      countryFlag: country.flag,
      interests: selectedInterests.length > 0 ? selectedInterests : ['Football'],
      bio,
    });
    setSavingProfile(false);
    if (ok) setShowProfileModal(false);
  };

  const handleSendRoomText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (!isSignedIn) {
      onOpenAuthPrompt();
      return;
    }
    setDraft('');
    const ok = await onSendMessage({
      roomId: activeRoom.id,
      type: 'text',
      text,
      replyTo,
    });
    if (ok) setReplyTo(null);
  };

  const handleSendSticker = async (sticker: StickerItem) => {
    if (!isSignedIn) {
      onOpenAuthPrompt();
      return;
    }
    setShowStickerTray(false);
    await onSendMessage({
      roomId: activeRoom.id,
      type: 'sticker',
      text: encodeStickerToken(sticker),
      mediaUrl: sticker.url,
      replyTo,
    });
    setReplyTo(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSignedIn) {
      onOpenAuthPrompt();
      return;
    }
    try {
      const dataUrl = await compressImageFile(file, 960, 0.78);
      await onSendMessage({
        roomId: activeRoom.id,
        type: 'image',
        text: 'Shared a photo',
        mediaUrl: dataUrl,
        replyTo,
      });
      setReplyTo(null);
    } catch {
      onNotify('Could not process that photo.');
    }
  };

  const toggleVoiceRecording = async () => {
    if (!isSignedIn) {
      onOpenAuthPrompt();
      return;
    }
    if (!recordingAudio) {
      try {
        const rec = createAudioRecorder();
        recorderRef.current = rec;
        await rec.start();
        setRecordingAudio(true);
        setRecordingSeconds(0);
        recTimerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
      } catch {
        onNotify('Microphone permission is needed for voice messages.');
      }
    } else {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      setRecordingAudio(false);
      const rec = recorderRef.current;
      recorderRef.current = null;
      if (!rec) return;
      try {
        const blob = await rec.stop();
        const dataUrl = await blobToDataUrl(blob);
        await onSendMessage({
          roomId: activeRoom.id,
          type: 'audio',
          text: `Voice note (${formatSeconds(recordingSeconds)})`,
          mediaUrl: dataUrl,
          replyTo,
        });
        setReplyTo(null);
      } catch {
        onNotify('Could not send voice note.');
      }
    }
  };

  const handleAcceptRequest = async (req: WorldFriendRequest) => {
    await onRespondFriendRequest(req, 'accepted');
    await onAddFriendToContacts(req.fromUid, req.fromName, req.fromPhotoUrl);
  };

  const openPersonFromMessage = (msg: WorldRoomMessage) => {
    const found = worldProfiles.find((p) => p.uid === msg.senderId);
    if (found) {
      setInspectedUser(found);
      return;
    }
    setInspectedUser({
      uid: msg.senderId,
      username: msg.senderName,
      displayName: msg.senderName,
      photoUrl: msg.senderPhotoUrl,
      countryCode: '',
      countryName: msg.senderCountry,
      countryFlag: msg.senderFlag,
      interests: ['Football'],
      bio: '',
      isOnline: true,
      isGold: msg.senderIsGold,
      lastSeen: msg.createdAt,
      updatedAt: msg.createdAt,
    });
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#111B21] overflow-hidden">
      {/* Header matching Part 1 Mirex colors */}
      <header className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#202C33] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-full bg-[#1DAA61]/15 text-[#1DAA61] flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-base font-extrabold text-[#111B21] dark:text-[#E9EDEF] truncate">
              Mirex World Room
            </h1>
            <p className="text-[11px] text-[#667781] truncate">
              Meet real fans worldwide • No phone number needed
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleFindNewFriend}
            className="px-3 py-1.5 rounded-full bg-[#1DAA61] text-white text-xs font-extrabold flex items-center gap-1.5 hover:brightness-105 shadow-sm"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Find New Friend
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                onOpenAuthPrompt();
                return;
              }
              setUsername(
                myWorldProfile?.username || userPublic.displayName.replace(/\s+/g, '') || 'MirexFan'
              );
              setCountryCode(myWorldProfile?.countryCode || 'UG');
              setSelectedInterests(myWorldProfile?.interests || ['Football', 'Music']);
              setBio(myWorldProfile?.bio || '');
              setShowProfileModal(true);
            }}
            className="px-3 py-1.5 rounded-full border border-[#E9EDEF] dark:border-[#2A3942] bg-white dark:bg-[#111B21] text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]"
          >
            {myWorldProfile ? `${myWorldProfile.countryFlag} @${myWorldProfile.username}` : 'Join World Profile'}
          </button>
        </div>
      </header>

      {/* Top Mode Switcher: Worldwide Feed vs Public World Rooms */}
      <div className="px-4 py-2 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center gap-2 bg-white dark:bg-[#111B21] shrink-0">
        <button
          type="button"
          onClick={() => setSubView('feed')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
            subView === 'feed'
              ? 'bg-[#D8FDD2] dark:bg-[#0A332C] text-[#008069] dark:text-[#25D366]'
              : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          People Worldwide ({visibleWorldPeople.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('rooms')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
            subView === 'rooms'
              ? 'bg-[#D8FDD2] dark:bg-[#0A332C] text-[#008069] dark:text-[#25D366]'
              : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          5 Public World Rooms
        </button>
      </div>

      {!isSignedIn && (
        <div className="mx-4 mt-3 p-3 rounded-xl border border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#202C33] flex items-center justify-between gap-3">
          <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
            Sign in with Google or Email to appear in the live global feed, add friends worldwide, and chat in Public World Rooms.
          </p>
          <button
            type="button"
            onClick={onOpenAuthPrompt}
            className="px-3.5 py-1.5 rounded-full bg-[#1DAA61] text-white text-xs font-bold shrink-0"
          >
            Sign In
          </button>
        </div>
      )}

      {/* SUB-VIEW 1: TIKTOK-STYLE LIVE PEOPLE WORLDWIDE FEED */}
      {subView === 'feed' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Setup card if user hasn't published their World Profile */}
          {isSignedIn && !myWorldProfile && (
            <div className="p-4 rounded-2xl border border-[#1DAA61]/40 bg-[#D8FDD2]/35 dark:bg-[#0A332C]/40 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#111B21] dark:text-[#E9EDEF]">
                  Create your public World Room card
                </h3>
                <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                  Share only your Mirex username, country flag & interests — phone number & location stay hidden.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="px-4 py-2 rounded-full bg-[#1DAA61] text-white text-xs font-extrabold"
              >
                Go Live Worldwide
              </button>
            </div>
          )}

          {/* Incoming Friend Requests */}
          {pendingIncomingRequests.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#008069] dark:text-[#25D366]">
                World Friend Requests ({pendingIncomingRequests.length})
              </h3>
              {pendingIncomingRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3 rounded-2xl border border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#202C33] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={
                        req.fromPhotoUrl ||
                        `https://ui-avatars.com/api/?name=${encodeURIComponent(req.fromName)}&background=1DAA61&color=fff`
                      }
                      alt={req.fromName}
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {req.fromFlag} {req.fromName}
                      </p>
                      <p className="text-[11px] text-[#667781]">Wants to become Mirex Friends</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleAcceptRequest(req)}
                      className="px-3 py-1.5 rounded-full bg-[#1DAA61] text-white text-xs font-bold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRespondFriendRequest(req, 'declined')}
                      className="px-2.5 py-1.5 rounded-full bg-[#E9EDEF] dark:bg-[#2A3942] text-xs font-semibold text-[#54656F] dark:text-[#E9EDEF]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Interest Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(['All', ...WORLD_INTERESTS] as const).map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setInterestFilter(tag)}
                className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                  interestFilter === tag
                    ? 'bg-[#1DAA61] text-white'
                    : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0]'
                }`}
              >
                {tag === 'Football'
                  ? '⚽ Football'
                  : tag === 'Music'
                    ? '🎵 Music'
                    : tag === 'Movies'
                      ? '🎬 Movies'
                      : tag === 'Jazz'
                        ? '🎷 Jazz'
                        : '🌍 All Interests'}
              </button>
            ))}
          </div>

          {/* Real Online Worldwide Feed */}
          {visibleWorldPeople.length === 0 ? (
            <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-[#E9EDEF] dark:border-[#2A3942]">
              <Globe className="w-10 h-10 text-[#1DAA61] mx-auto mb-2 opacity-80" />
              <p className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF]">
                No other World Room profiles match yet
              </p>
              <p className="text-xs text-[#667781] mt-1 max-w-sm mx-auto">
                We only show real Mirex users from Firebase — never fake profiles. Publish your World Profile or jump into the 5 Public World Rooms!
              </p>
              <button
                type="button"
                onClick={() => setSubView('rooms')}
                className="mt-3 px-4 py-2 rounded-full bg-[#1DAA61] text-white text-xs font-bold"
              >
                Open Public World Rooms
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleWorldPeople.map((person) => {
                const isFollowing = worldFollowingIds.has(person.uid);
                const fState = friendStatusWith(person.uid);
                return (
                  <div
                    key={person.uid}
                    className="rounded-2xl border border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#202C33] p-4 flex flex-col justify-between gap-3 hover:shadow-md transition"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={
                                person.photoUrl ||
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(person.username)}&background=1DAA61&color=fff`
                              }
                              alt={person.username}
                              className="w-14 h-14 rounded-full object-cover border border-[#E9EDEF] dark:border-[#2A3942]"
                            />
                            {person.isOnline && (
                              <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-[#25D366] ring-2 ring-white dark:ring-[#202C33]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span
                                className={`text-sm font-extrabold truncate ${
                                  person.isGold
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-[#111B21] dark:text-[#E9EDEF]'
                                }`}
                              >
                                @{person.username}
                              </span>
                              {person.isGold && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                            </div>
                            <p className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                              {person.countryFlag} {person.countryName}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setInspectedUser(person)}
                          className="text-[11px] font-bold text-[#667781] hover:text-[#111B21] dark:hover:text-white"
                        >
                          •••
                        </button>
                      </div>

                      {person.bio && (
                        <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-2.5 line-clamp-2">
                          {person.bio}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {person.interests.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-full bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] text-[10px] font-bold text-[#111B21] dark:text-[#E9EDEF]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[#E9EDEF] dark:border-[#2A3942]">
                      <button
                        type="button"
                        onClick={() =>
                          void onOpenPrivateChat(person.uid, `@${person.username}`, person.photoUrl)
                        }
                        className="py-1.5 rounded-xl bg-[#1DAA61] text-white text-[11px] font-bold flex items-center justify-center gap-1"
                        title="Chat privately"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> Chat
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onStartDirectCall(
                            person.uid,
                            `@${person.username}`,
                            person.photoUrl,
                            'video'
                          )
                        }
                        className="py-1.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-[11px] font-bold flex items-center justify-center gap-1"
                        title="Video Call"
                      >
                        <Video className="w-3.5 h-3.5" /> Call
                      </button>
                      <button
                        type="button"
                        onClick={() => void onToggleFollow(person.uid, `@${person.username}`)}
                        className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 ${
                          isFollowing
                            ? 'bg-[#D8FDD2] dark:bg-[#0A332C] text-[#008069] dark:text-[#25D366]'
                            : 'bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] text-[#111B21] dark:text-[#E9EDEF]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isFollowing ? 'fill-current' : ''}`} />
                        {isFollowing ? 'Followed' : 'Follow'}
                      </button>
                      <button
                        type="button"
                        disabled={fState === 'friends' || fState === 'pending_out'}
                        onClick={() => void onSendFriendRequest(person)}
                        className="py-1.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-60"
                      >
                        {fState === 'friends' ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5 text-[#1DAA61]" /> Friend
                          </>
                        ) : fState === 'pending_out' ? (
                          'Sent'
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" /> Add
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* SUB-VIEW 2: 5 PUBLIC WORLD ROOMS */
        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          {/* Room List Sidebar / Top strip */}
          <aside className="md:w-72 border-b md:border-b-0 md:border-r border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#202C33] p-2 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto shrink-0">
            {WORLD_ROOMS.map((room) => {
              const active = room.id === activeRoom.id;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoomId(room.id)}
                  className={`px-3 py-2.5 rounded-xl text-left flex items-center gap-2.5 shrink-0 md:shrink transition ${
                    active
                      ? 'bg-[#D8FDD2] dark:bg-[#0A332C] text-[#111B21] dark:text-[#E9EDEF] font-bold'
                      : 'hover:bg-black/5 dark:hover:bg-white/5 text-[#54656F] dark:text-[#8696A0]'
                  }`}
                >
                  <span className="text-xl">{room.badge}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold truncate">{room.title}</p>
                    <p className="text-[10px] opacity-80 hidden md:block truncate">
                      {room.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Active Public Room Chat */}
          <div className="flex-1 flex flex-col min-h-0 bg-[#EFEAE2] dark:bg-[#0B141A]">
            {/* Room header */}
            <div className="px-4 py-2.5 border-b border-[#E9EDEF] dark:border-[#2A3942] bg-white dark:bg-[#202C33] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg">{activeRoom.badge}</span>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {activeRoom.title}
                  </h2>
                  <p className="text-[11px] text-[#667781] truncate">{activeRoom.subtitle}</p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-[#1DAA61] shrink-0">
                Tap any user to Call / Add Friend
              </span>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {worldMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#667781]">
                  Be the first to say hello in {activeRoom.title}!
                </div>
              ) : (
                worldMessages.map((msg) => {
                  if (blockedUidSet.has(msg.senderId)) return null;
                  const mine = msg.senderId === currentUid;
                  const stickerInfo =
                    msg.type === 'sticker' ? decodeStickerToken(msg.text) : null;
                  const reactionEntries = Object.values(msg.reactions || {});

                  return (
                    <div
                      key={msg.id}
                      className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'}`}
                    >
                      {!mine && (
                        <button
                          type="button"
                          onClick={() => openPersonFromMessage(msg)}
                          className="shrink-0"
                        >
                          <img
                            src={
                              msg.senderPhotoUrl ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(msg.senderName)}&background=1DAA61&color=fff`
                            }
                            alt={msg.senderName}
                            className="w-8 h-8 rounded-full object-cover"
                          />
                        </button>
                      )}

                      <div
                        className={`relative max-w-[78%] rounded-2xl px-3 py-2 shadow-sm ${
                          msg.type === 'sticker'
                            ? 'bg-transparent shadow-none px-1'
                            : mine
                              ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF]'
                              : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF]'
                        }`}
                      >
                        {!mine && (
                          <button
                            type="button"
                            onClick={() => openPersonFromMessage(msg)}
                            className="flex items-center gap-1 text-[11px] font-extrabold mb-0.5 hover:underline"
                          >
                            <span>{msg.senderFlag}</span>
                            <span
                              className={
                                msg.senderIsGold
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-[#008069] dark:text-[#25D366]'
                              }
                            >
                              {msg.senderName}
                            </span>
                            {msg.senderIsGold && <Crown className="w-3 h-3 text-amber-500" />}
                          </button>
                        )}

                        {msg.replyToSender && (
                          <div className="mb-1.5 px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10 border-l-2 border-[#1DAA61] text-[11px]">
                            <p className="font-bold text-[#008069] dark:text-[#25D366]">
                              {msg.replyToSender}
                            </p>
                            <p className="truncate opacity-80">{msg.replyToText}</p>
                          </div>
                        )}

                        {msg.type === 'sticker' && msg.mediaUrl ? (
                          <img
                            src={msg.mediaUrl}
                            alt={stickerInfo?.label || 'Sticker'}
                            className="w-28 h-28 object-contain"
                          />
                        ) : msg.type === 'image' && msg.mediaUrl ? (
                          <img
                            src={msg.mediaUrl}
                            alt="Shared"
                            className="max-h-60 rounded-xl object-cover"
                          />
                        ) : msg.type === 'audio' && msg.mediaUrl ? (
                          <audio controls src={msg.mediaUrl} className="max-w-[230px] h-9" />
                        ) : msg.type === 'gift' ? (
                          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                            {msg.text}
                          </div>
                        ) : (
                          <p className="text-xs whitespace-pre-wrap break-words leading-relaxed">
                            {msg.text}
                          </p>
                        )}

                        <div className="mt-1 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setReplyTo({
                                  id: msg.id,
                                  senderName: msg.senderName,
                                  text: msg.text || 'Media',
                                })
                              }
                              className="text-[10px] text-[#667781] hover:text-[#111B21] dark:hover:text-white inline-flex items-center gap-0.5"
                            >
                              <Reply className="w-3 h-3" /> Reply
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReactingMsgId((prev) => (prev === msg.id ? null : msg.id))
                              }
                              className="text-[10px] text-[#667781] hover:text-[#111B21] dark:hover:text-white"
                            >
                              React
                            </button>
                            {!mine && (
                              <button
                                type="button"
                                onClick={() =>
                                  setGiftTarget({ uid: msg.senderId, name: msg.senderName })
                                }
                                className="text-[10px] text-amber-600 font-bold hover:underline"
                              >
                                🎁 Gift
                              </button>
                            )}
                          </div>
                          <span className="text-[10px] text-[#667781]">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {reactionEntries.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {Array.from(new Set(reactionEntries)).map((emo) => (
                              <span
                                key={emo}
                                className="px-1.5 py-0.5 rounded-full bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] text-[10px]"
                              >
                                {emo} {reactionEntries.filter((x) => x === emo).length}
                              </span>
                            ))}
                          </div>
                        )}

                        {reactingMsgId === msg.id && (
                          <div className="mt-1.5 flex items-center gap-1 bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] rounded-full px-2 py-1 shadow">
                            {REACTION_CHOICES.map((emo) => (
                              <button
                                key={emo}
                                type="button"
                                onClick={() => {
                                  setReactingMsgId(null);
                                  void onToggleReaction(activeRoom.id, msg, emo);
                                }}
                                className="text-sm hover:scale-125 transition"
                              >
                                {emo}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <div className="p-2.5 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-[#E9EDEF] dark:border-[#2A3942] shrink-0">
              <StickerPickerOverlay
                isOpen={showStickerTray}
                onClose={() => setShowStickerTray(false)}
                onSelectSticker={(st) => void handleSendSticker(st)}
                onNotify={onNotify}
              />

              {showEmojiTray && (
                <div className="mb-2 p-2 rounded-xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942] flex flex-wrap gap-2">
                  {WORLD_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraft((d) => d + em)}
                      className="text-xl hover:scale-125 transition"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {replyTo && (
                <div className="mb-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#111B21] border-l-4 border-[#1DAA61] flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#1DAA61]">Replying to {replyTo.senderName}</p>
                    <p className="text-[#667781] truncate">{replyTo.text}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="p-1 text-[#667781]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={(e) => void handleSendRoomText(e)} className="flex items-center gap-1.5">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoUpload(e)}
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowEmojiTray((v) => !v);
                    setShowStickerTray(false);
                  }}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5"
                  title="Emoji"
                >
                  <Smile className="w-5 h-5" />
                </button>
                {/* Dedicated Sticker Button right next to Emoji */}
                <button
                  type="button"
                  onClick={() => {
                    setShowStickerTray((v) => !v);
                    setShowEmojiTray(false);
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                    showStickerTray
                      ? 'bg-[#1DAA61] text-white'
                      : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5'
                  }`}
                  title="Stickers"
                >
                  <StickerIcon className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5"
                  title="Send Photo"
                >
                  <Camera className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${activeRoom.title}...`}
                  className="flex-1 px-3.5 py-2 rounded-full bg-white dark:bg-[#2A3942] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
                />

                {draft.trim() ? (
                  <button
                    type="submit"
                    className="w-9 h-9 rounded-full bg-[#1DAA61] text-white flex items-center justify-center shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void toggleVoiceRecording()}
                    className={`px-3 h-9 rounded-full flex items-center justify-center gap-1 shrink-0 text-xs font-bold ${
                      recordingAudio
                        ? 'bg-red-600 text-white animate-pulse'
                        : 'bg-[#1DAA61] text-white'
                    }`}
                    title="Voice Message"
                  >
                    {recordingAudio ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>{formatSeconds(recordingSeconds)}</span>
                      </>
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* World Profile Setup Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveProfileSubmit(e)}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Your Mirex World Room Profile
              </h3>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-full text-[#667781]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  Mirex Username (No phone number shown)
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  maxLength={35}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  Country (Only country & flag are shared)
                </label>
                <select
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
                >
                  {WORLD_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  Your Interests
                </label>
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {WORLD_INTERESTS.map((interest) => {
                    const active = selectedInterests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() =>
                          setSelectedInterests((prev) =>
                            prev.includes(interest)
                              ? prev.length > 1
                                ? prev.filter((i) => i !== interest)
                                : prev
                              : [...prev, interest]
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 ${
                          active
                            ? 'bg-[#1DAA61] text-white'
                            : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  Short Bio
                </label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={120}
                  placeholder="Say hi to football, music & movie fans worldwide..."
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 rounded-xl bg-[#1DAA61] text-white font-extrabold text-sm"
              >
                {savingProfile ? 'Saving...' : 'Save & Appear Online'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Person Profile / Random Match Action Modal */}
      {(inspectedUser || matchedUser) && (() => {
        const target = (matchedUser || inspectedUser)!;
        const isFollowing = worldFollowingIds.has(target.uid);
        const fState = friendStatusWith(target.uid);
        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl overflow-hidden p-5 space-y-4 text-center relative">
              <button
                type="button"
                onClick={() => {
                  setInspectedUser(null);
                  setMatchedUser(null);
                }}
                className="absolute top-3 right-3 p-1.5 rounded-full text-[#667781] hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>

              {matchedUser && (
                <span className="inline-block px-3 py-1 rounded-full bg-[#1DAA61]/15 text-[#1DAA61] text-[11px] font-extrabold">
                  🌍 Matched Across Countries!
                </span>
              )}

              <img
                src={
                  target.photoUrl ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(target.username)}&background=1DAA61&color=fff`
                }
                alt={target.username}
                className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-[#1DAA61]"
              />

              <div>
                <h3 className="text-base font-extrabold text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center gap-1">
                  @{target.username}
                  {target.isGold && <Crown className="w-4 h-4 text-amber-500" />}
                </h3>
                <p className="text-xs text-[#667781]">
                  {target.countryFlag} {target.countryName} • Private details protected
                </p>
                {target.bio && (
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-2">{target.bio}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setMatchedUser(null);
                    void onOpenPrivateChat(target.uid, `@${target.username}`, target.photoUrl);
                  }}
                  className="py-2 rounded-xl bg-[#1DAA61] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" /> Chat Privately
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setMatchedUser(null);
                    void onStartDirectCall(
                      target.uid,
                      `@${target.username}`,
                      target.photoUrl,
                      'audio'
                    );
                  }}
                  className="py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-4 h-4 text-[#1DAA61]" /> Voice Call
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setMatchedUser(null);
                    void onStartDirectCall(
                      target.uid,
                      `@${target.username}`,
                      target.photoUrl,
                      'video'
                    );
                  }}
                  className="py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center gap-1.5"
                >
                  <Video className="w-4 h-4 text-[#1DAA61]" /> Video Call
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleFollow(target.uid, `@${target.username}`)}
                  className="py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center gap-1.5"
                >
                  <Heart className={`w-4 h-4 ${isFollowing ? 'fill-red-500 text-red-500' : ''}`} />
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
                <button
                  type="button"
                  disabled={fState === 'friends' || fState === 'pending_out'}
                  onClick={() => void onSendFriendRequest(target)}
                  className="py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4 text-[#1DAA61]" />
                  {fState === 'friends' ? 'Mirex Friends ✓' : fState === 'pending_out' ? 'Request Sent' : 'Add Friend'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setMatchedUser(null);
                    setGiftTarget({ uid: target.uid, name: `@${target.username}` });
                  }}
                  className="py-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-bold"
                >
                  🎁 Send UGX Gift
                </button>
              </div>

              <div className="pt-2 border-t border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setMatchedUser(null);
                    void onBlockUser(target.uid, `@${target.username}`);
                  }}
                  className="text-red-600 font-bold flex items-center gap-1"
                >
                  <Ban className="w-3.5 h-3.5" /> Block
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setMatchedUser(null);
                    setReportTarget({ uid: target.uid, name: `@${target.username}` });
                  }}
                  className="text-amber-600 font-bold flex items-center gap-1"
                >
                  <Flag className="w-3.5 h-3.5" /> Report
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Send UGX Gift Modal */}
      {giftTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Send Gift to {giftTarget.name}
              </h3>
              <button type="button" onClick={() => setGiftTarget(null)} className="text-[#667781]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#667781]">
              Wallet Balance: <strong className="text-[#1DAA61]">{balanceUgx.toLocaleString()} UGX</strong>
            </p>
            <div className="grid grid-cols-2 gap-2">
              {[100, 300, 500, 1000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    const t = giftTarget;
                    setGiftTarget(null);
                    void onSendGiftUgx({
                      roomId: activeRoom.id,
                      toUid: t.uid,
                      toName: t.name,
                      amountUgx: amt,
                    });
                  }}
                  className="py-2 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 font-extrabold text-xs hover:bg-amber-500/25"
                >
                  🎁 {amt.toLocaleString()} UGX
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Safety Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-500" />
                Report {reportTarget.name}
              </h3>
              <button type="button" onClick={() => setReportTarget(null)} className="text-[#667781]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              rows={3}
              placeholder="Tell us why you are reporting this user..."
              className="w-full p-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const t = reportTarget;
                const reason = reportReason;
                setReportTarget(null);
                setReportReason('');
                void onReportUser(t.uid, reason, activeRoom.id);
              }}
              className="w-full py-2 rounded-xl bg-red-600 text-white font-bold text-xs"
            >
              Submit Safety Report
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
