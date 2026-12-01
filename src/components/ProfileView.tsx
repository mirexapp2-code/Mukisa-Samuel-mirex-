import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Database,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Moon,
  Music,
  Shield,
  Sliders,
  Smartphone,
  Sun,
  UserPlus,
  Volume2,
} from 'lucide-react';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  rtdb,
} from '../lib/firebase';
import { compressImageFile, playSoftTone } from '../lib/mediaUtils';
import type {
  AppTheme,
  Contact,
  MediaQuality,
  PrivacyLevel,
  PromHistoryEntry,
  UserPrivate,
  UserPublic,
} from '../types/mirex';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  userPublic: UserPublic;
  userPrivate: UserPrivate;
  isCloudMode: boolean;
  isGuest?: boolean;
  authLoading: boolean;
  emailVerified?: boolean;
  contacts?: Contact[];
  peerProfiles?: Record<string, UserPublic>;
  onBack?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onResendVerification: () => void;
  onRefreshVerification?: () => void;
  onOpenInvite: () => void;
  onUnblockUser?: (uid: string, name?: string) => void;
  promHistory?: PromHistoryEntry[];
  onOpenPromModal?: () => void;
  onUpdateProfile: (updates: {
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
    notificationSound?: boolean;
    musicWhileChatting?: boolean;
  }) => Promise<void>;
}

const PRIVACY_OPTIONS: { value: PrivacyLevel; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts', label: 'My Contacts' },
  { value: 'nobody', label: 'Nobody' },
];

export function ProfileView({
  userPublic,
  userPrivate,
  isCloudMode,
  isGuest = false,
  authLoading,
  emailVerified,
  contacts = [],
  peerProfiles = {},
  promHistory = [],
  onOpenPromModal,
  onBack,
  onSignIn,
  onSignOut,
  onResendVerification,
  onRefreshVerification,
  onOpenInvite,
  onUnblockUser,
  onUpdateProfile,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(userPublic.displayName);
  const [about, setAbout] = useState(userPublic.about);
  const [phone, setPhone] = useState(userPrivate.phone);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showFirebaseSteps, setShowFirebaseSteps] = useState(false);
  const [showPalmStoreSteps, setShowPalmStoreSteps] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  const notificationSoundEnabled = userPrivate.notificationSound !== false;

  useEffect(() => {
    setDisplayName(userPublic.displayName);
    setAbout(userPublic.about);
    setPhone(userPrivate.phone);
  }, [userPublic.displayName, userPublic.about, userPrivate.phone]);

  const ABOUT_PRESETS = [
    'Hey there! I am using Mirex.',
    'Available',
    'At work',
    'Busy',
    'In a meeting',
  ];

  const inviteUrl = isCloudMode
    ? `${window.location.origin}/?invite=${encodeURIComponent(userPublic.uid)}&name=${encodeURIComponent(userPublic.displayName)}`
    : window.location.origin;

  const whatsappInviteUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join me on Mirex! Chat, share status & make HD calls with ${userPublic.displayName}: ${inviteUrl}`
  )}`;

  const handleSaveText = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      await onUpdateProfile({ displayName, about, phone });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Failed to save profile.';
      let friendly = raw;
      if (raw.startsWith('{')) {
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed?.error) friendly = `Failed to save profile: ${parsed.error}`;
        } catch {
          // Ignore malformed JSON
        }
      }
      setSaveError(friendly);
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 512, 160000);
    await onUpdateProfile({ photoUrl: compressed });
  };

  return (
    <div className="flex flex-col h-full bg-[#EFF7F2] dark:bg-[#0B141A] overflow-y-auto">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      <div className="px-4 py-3 bg-[#1DAA61] dark:bg-[#182924] text-white border-b border-black/10 dark:border-white/5 flex items-center justify-between shrink-0">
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
          <h2 className="font-bold text-lg">
            Profile &amp; Settings
          </h2>
        </div>
        <button
          type="button"
          onClick={() =>
            void onUpdateProfile({
              theme: userPrivate.theme === 'dark' ? 'light' : 'dark',
            })
          }
          aria-label="Toggle theme"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors cursor-pointer"
        >
          {userPrivate.theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-300" />
              Light
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-[#D9FDD3]" />
              Dark
            </>
          )}
        </button>
      </div>

      <div className="p-4 pb-24 space-y-4 max-w-xl w-full mx-auto">
        {/* Account Connection Card */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                {isCloudMode ? 'Mirex Online Active' : 'Create Account / Sign In'}
              </p>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0] truncate">
                {isCloudMode
                  ? userPrivate.email || userPrivate.phone || 'Real-time chats, groups & presence active'
                  : 'Sign in with Phone OTP, Email, or Google to chat live with friends'}
              </p>
            </div>
            {isCloudMode ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold text-[#54656F] dark:text-[#E9EDEF] hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#008069] text-white text-xs font-semibold hover:bg-[#075E54] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                {authLoading ? 'Connecting...' : isGuest ? 'Sign in to save chats' : 'Sign Up / In'}
              </button>
            )}
          </div>

          {isCloudMode && userPrivate.email && emailVerified === false && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
              <span className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 shrink-0" />
                Verify your email address when convenient
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {onRefreshVerification && (
                  <button
                    type="button"
                    onClick={onRefreshVerification}
                    className="font-semibold underline cursor-pointer"
                  >
                    Check
                  </button>
                )}
                <button
                  type="button"
                  onClick={onResendVerification}
                  className="font-semibold underline cursor-pointer"
                >
                  Resend
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Profile Picture, Name, About & Phone */}
        <form
          onSubmit={handleSaveText}
          className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-4"
        >
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar
                name={displayName || userPublic.displayName}
                photoUrl={userPublic.photoUrl}
                isOnline={isCloudMode}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Change profile picture"
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#008069] text-white flex items-center justify-center shadow-md hover:bg-[#075E54] cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {userPublic.displayName}
                </p>
                {isGuest && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/18 text-amber-800 dark:text-amber-300 border border-amber-500/25 text-[10px] font-bold uppercase tracking-wide shrink-0">
                    Guest
                  </span>
                )}
              </div>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0] truncate">
                {userPublic.about || 'Hey there! I am using Mirex.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={whatsappInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#25D366] hover:bg-[#20BD5A] text-[#053322] text-[11px] font-bold transition-colors"
                >
                  <UserPlus className="w-3 h-3" />
                  Invite on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={onOpenInvite}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                >
                  Copy invite link
                </button>
                {userPublic.photoUrl && (
                  <button
                    type="button"
                    onClick={() => void onUpdateProfile({ photoUrl: '' })}
                    className="text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                Display name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                required
                className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                About
              </label>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                maxLength={160}
                placeholder="Available, At work, In a meeting..."
                className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {ABOUT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAbout(preset)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      about === preset
                        ? 'bg-[#008069] text-white'
                        : 'bg-[#EEF8F2] dark:bg-[#1B2D28] text-[#075E54] dark:text-[#D9FDD3] hover:bg-[#D9FDD3]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                Phone number (lets friends find you on Mirex)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={32}
                placeholder="+1 415 555 0199"
                className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
              />
            </div>
          </div>

          {saveError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-medium text-rose-600 dark:text-rose-400"
            >
              {saveError}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !displayName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#008069] text-white text-xs font-semibold hover:bg-[#075E54] disabled:opacity-50 cursor-pointer"
            >
              {savedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </>
              ) : saving ? (
                'Saving...'
              ) : (
                'Save Profile'
              )}
            </button>
          </div>
        </form>

        {/* Privacy Settings */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
            <Lock className="w-4 h-4 text-[#00A884]" />
            Privacy Controls
          </div>

          <div className="space-y-3">
            {[
              {
                label: 'Who can see my profile photo',
                key: 'photoPrivacy' as const,
                value: userPublic.photoPrivacy,
              },
              {
                label: 'Who can see my status updates',
                key: 'statusPrivacy' as const,
                value: userPublic.statusPrivacy,
              },
              {
                label: 'Who can see my last seen',
                key: 'lastSeenPrivacy' as const,
                value: userPublic.lastSeenPrivacy,
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 py-1"
              >
                <span className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                  {item.label}
                </span>
                <select
                  value={item.value}
                  onChange={(e) =>
                    void onUpdateProfile({
                      [item.key]: e.target.value as PrivacyLevel,
                    })
                  }
                  className="h-9 px-2.5 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] focus:outline-none cursor-pointer"
                >
                  {PRIVACY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/5 dark:border-white/5">
              <div>
                <p className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                  Read receipts
                </p>
                <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                  Show blue double ticks on read messages
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={userPrivate.readReceipts}
                onClick={() =>
                  void onUpdateProfile({ readReceipts: !userPrivate.readReceipts })
                }
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                  userPrivate.readReceipts
                    ? 'bg-[#00A884]'
                    : 'bg-[#8696A0]/40'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    userPrivate.readReceipts ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Message Notifications */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              <Bell className="w-4 h-4 text-[#00A884]" />
              Message Notifications
            </div>
            <button
              type="button"
              onClick={() => playSoftTone('receive')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF8F2] dark:bg-[#1B2D28] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold hover:bg-[#D8FDD2] transition-colors cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Test sound
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Incoming message sound
              </p>
              <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                Play a notification chime whenever you receive a new message
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notificationSoundEnabled}
              onClick={() => {
                const next = !notificationSoundEnabled;
                if (next) playSoftTone('receive');
                void onUpdateProfile({ notificationSound: next });
              }}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                notificationSoundEnabled
                  ? 'bg-[#00A884]'
                  : 'bg-[#8696A0]/40'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  notificationSoundEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {browserNotifPermission !== 'unsupported' && (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/5 dark:border-white/5">
              <div>
                <p className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                  Background desktop alerts
                </p>
                <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                  Show a notification banner when Mirex is in another tab
                </p>
              </div>
              {browserNotifPermission === 'granted' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-[11px] font-semibold shrink-0">
                  <Check className="w-3 h-3" />
                  Enabled
                </span>
              ) : browserNotifPermission === 'denied' ? (
                <span className="text-[11px] font-medium text-[#667781] dark:text-[#8696A0] shrink-0">
                  Blocked in browser
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void Notification.requestPermission().then((perm) => {
                      setBrowserNotifPermission(perm);
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#008069] text-white text-xs font-semibold hover:bg-[#075E54] transition-colors cursor-pointer shrink-0"
                >
                  Allow
                </button>
              )}
            </div>
          )}
        </div>

        {/* Music While Chatting */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
            <Music className="w-4 h-4 text-[#00A884]" />
            Music Player
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Play music while chatting
              </p>
              <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                Keep listening smoothly while texting; auto-pauses during calls and voice notes
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={userPrivate.musicWhileChatting !== false}
              onClick={() =>
                void onUpdateProfile({
                  musicWhileChatting: userPrivate.musicWhileChatting === false,
                })
              }
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                userPrivate.musicWhileChatting !== false
                  ? 'bg-[#00A884]'
                  : 'bg-[#8696A0]/40'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  userPrivate.musicWhileChatting !== false ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Blocked Contacts */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              <Ban className="w-4 h-4 text-rose-500" />
              Blocked Contacts
            </div>
            <span className="text-xs font-semibold text-[#667781] dark:text-[#8696A0] tabular-nums">
              {(userPrivate.blockedUids || []).length}
            </span>
          </div>

          {(userPrivate.blockedUids || []).length === 0 ? (
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              No blocked contacts. Blocked people cannot message or call you.
            </p>
          ) : (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {(userPrivate.blockedUids || []).map((blockedUid) => {
                const prof = peerProfiles[blockedUid];
                const contact = contacts.find(
                  (c) =>
                    c.linkedUid === blockedUid ||
                    `offline_${c.id}` === blockedUid ||
                    `contact_${c.id}` === blockedUid
                );
                const resolvedName =
                  prof?.displayName || contact?.name || blockedUid;
                const resolvedPhoto = prof?.photoUrl || contact?.photoUrl || '';

                return (
                  <div
                    key={blockedUid}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={resolvedName} photoUrl={resolvedPhoto} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {resolvedName}
                        </p>
                        <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                          {contact?.phone || 'Blocked contact'}
                        </p>
                      </div>
                    </div>
                    {onUnblockUser && (
                      <button
                        type="button"
                        onClick={() => onUnblockUser(blockedUid, resolvedName)}
                        className="px-3 py-1.5 rounded-lg bg-[#EEF8F2] dark:bg-[#1B2D28] text-[#008069] dark:text-[#25D366] text-xs font-bold hover:brightness-95 cursor-pointer shrink-0"
                      >
                        Unblock
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Prom History (Real Count + Dates) */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-amber-500/25 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#111B21] dark:text-[#E9EDEF]">
              <Crown className="w-4 h-4 text-amber-500 drop-shadow-[0_0_6px_rgba(245,158,11,0.7)]" />
              <span>
                Prom History: Been King/Queen {promHistory.length}{' '}
                {promHistory.length === 1 ? 'Time' : 'Times'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenPromModal && (
                <button
                  type="button"
                  onClick={onOpenPromModal}
                  className="px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-[#451A03] text-[10.5px] font-black shadow-xs hover:brightness-105 cursor-pointer"
                >
                  Wear Crown · 5,000/=
                </button>
              )}
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold tabular-nums">
                {promHistory.length}
              </span>
            </div>
          </div>

          {promHistory.length === 0 ? (
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              0 times yet. Pay 5,000 UGX first inside any chat or group to wear the crown for 7 days!
            </p>
          ) : (
            <div className="divide-y divide-black/5 dark:divide-white/5">
              {promHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                      👑 {entry.role === 'queen' ? 'Prom Queen' : 'Prom King'} · {entry.conversationTitle}
                    </p>
                    <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                      {new Date(entry.paidAt).toLocaleDateString()} – {new Date(entry.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
                    {entry.amountUgx.toLocaleString()} UGX
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Audio & Video Call Quality */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
            <Sliders className="w-4 h-4 text-[#00A884]" />
            Voice &amp; Video Call Quality
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Media resolution &amp; bitrate
              </p>
              <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                HD uses 720p video + 48kHz Opus audio
              </p>
            </div>
            <select
              value={userPrivate.mediaQuality}
              onChange={(e) =>
                void onUpdateProfile({
                  mediaQuality: e.target.value as MediaQuality,
                })
              }
              className="h-9 px-2.5 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] focus:outline-none cursor-pointer"
            >
              <option value="hd">HD (720p + Wideband)</option>
              <option value="standard">Standard (Data Saver)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/5 dark:border-white/5">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#54656F] dark:text-[#8696A0]" />
              <div>
                <p className="text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]">
                  Echo &amp; noise suppression
                </p>
                <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                  Clear voice isolation during calls
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={userPrivate.noiseSuppression}
              onClick={() =>
                void onUpdateProfile({
                  noiseSuppression: !userPrivate.noiseSuppression,
                })
              }
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                userPrivate.noiseSuppression
                  ? 'bg-[#00A884]'
                  : 'bg-[#8696A0]/40'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  userPrivate.noiseSuppression ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Install App & Palm Store Android Package */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                <Smartphone className="w-4 h-4 text-[#00A884] shrink-0" />
                Install Mirex &amp; Palm Store Export
              </div>
              <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] mt-0.5">
                Android PWA ready with standalone manifest, service worker &amp; adaptive icons
              </p>
            </div>
            <div className="shrink-0">
              <PWAInstallButton compact />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPalmStoreSteps((v) => !v)}
            className="w-full pt-2 border-t border-black/5 dark:border-white/5 flex items-center justify-between text-left cursor-pointer"
          >
            <span className="text-xs font-semibold text-[#075E54] dark:text-[#25D366]">
              Publish to Palm Store (Android .APK / .AAB guide)
            </span>
            {showPalmStoreSteps ? (
              <ChevronUp className="w-4 h-4 text-[#54656F]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#54656F]" />
            )}
          </button>

          {showPalmStoreSteps && (
            <div className="pt-2 space-y-2.5 text-xs text-[#54656F] dark:text-[#8696A0]">
              <p>
                Transsion <strong>Palm Store</strong> requires uploading a signed Android{' '}
                <strong>.apk</strong> or <strong>.aab</strong> package from your developer account.
                Use your live Mirex PWA URL below to generate the signed package in minutes:
              </p>

              <div className="flex items-center gap-2 p-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33]">
                <code className="flex-1 text-[11px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {window.location.origin}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(window.location.origin);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#008069] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3 h-3" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy URL
                    </>
                  )}
                </button>
              </div>

              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  Ensure Mirex is published via the AI Studio <strong>Share / Deploy</strong>{' '}
                  button so your public HTTPS link is reachable.
                </li>
                <li>
                  Open <strong>pwabuilder.com</strong>, enter your published Mirex URL, choose{' '}
                  <strong>Package for Stores -&gt; Android</strong>, and download the signed{' '}
                  <strong>.apk / .aab</strong> + keystore.
                </li>
                <li>
                  Sign in to <strong>developer.transsion.com</strong> (Palm Store Developer
                  Console), create the <strong>Mirex</strong> listing, upload the{' '}
                  <strong>.apk / .aab</strong> and screenshots, and submit for review.
                </li>
              </ol>
            </div>
          )}
        </div>

        {/* Firebase Setup & Real-Time Connection Details */}
        <div className="bg-white dark:bg-[#111B21] rounded-2xl p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-2.5">
          <button
            type="button"
            onClick={() => setShowFirebaseSteps((v) => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              <Database className="w-4 h-4 text-[#00A884]" />
              Firebase Real-Time Setup Guide
            </div>
            {showFirebaseSteps ? (
              <ChevronUp className="w-4 h-4 text-[#54656F]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#54656F]" />
            )}
          </button>

          {showFirebaseSteps && (
            <div className="pt-2 space-y-2 text-xs text-[#54656F] dark:text-[#8696A0] border-t border-black/5 dark:border-white/5">
              <p>
                Connected Project: <strong className="text-[#111B21] dark:text-[#E9EDEF]">{FIREBASE_PROJECT_ID}</strong>
                <br />
                Firestore Real-Time DB: <code className="text-[11px]">{FIRESTORE_DATABASE_ID}</code>
                <br />
                RTDB Presence Bridge: <strong>{rtdb ? 'Connected' : 'Firestore presence active (RTDB optional)'}</strong>
              </p>
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  Open Firebase Console -&gt; <strong>{FIREBASE_PROJECT_ID}</strong> -&gt; <strong>Authentication -&gt; Sign-in method</strong>.
                </li>
                <li>
                  Enable <strong>Email/Password</strong> and <strong>Phone</strong> providers (Google is already enabled).
                </li>
                <li>
                  Under <strong>Authentication -&gt; Settings -&gt; Authorized domains</strong>, add <code className="text-[11px]">{window.location.hostname}</code>.
                </li>
                <li>
                  (Optional) Create a <strong>Realtime Database</strong> in Firebase Console and set{' '}
                  <code className="text-[11px]">VITE_FIREBASE_DATABASE_URL</code> in Secrets/Environment for real-time{' '}
                  <code className="text-[11px]">typing...</code> indicators and sub-second{' '}
                  <code className="text-[11px]">onDisconnect</code> presence.
                </li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
