import { useEffect, useRef, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  Globe,
  Lock,
  Mail,
  MessageSquare,
  MoreVertical,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { composeE164Phone, COUNTRY_DIAL_OPTIONS } from '../lib/countryCodes';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../lib/firebase';
import { compressImageFile } from '../lib/mediaUtils';
import type { UserPrivate, UserPublic } from '../types/mirex';
import { Avatar } from './Avatar';

export type OnboardingStep =
  | 'welcome'
  | 'method'
  | 'otp'
  | 'email_verify'
  | 'profile_setup';

interface WhatsAppSignInFlowProps {
  initialStep?: OnboardingStep;
  isCloudMode: boolean;
  authLoading: boolean;
  emailVerified?: boolean;
  userPublic: UserPublic;
  userPrivate: UserPrivate;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignUp: (input: {
    displayName: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<void>;
  onEmailSignIn: (input: { email: string; password: string }) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onStartPhoneAuth: (
    phone: string,
    containerId?: string
  ) => Promise<ConfirmationResult>;
  onConfirmPhoneOtp: (input: {
    confirmation: ConfirmationResult;
    code: string;
    displayName: string;
    phone: string;
  }) => Promise<void>;
  onResendVerificationEmail: () => Promise<void>;
  onRefreshEmailVerification: () => Promise<boolean>;
  onUpdateProfile: (updates: {
    displayName?: string;
    about?: string;
    photoUrl?: string;
    phone?: string;
  }) => Promise<void>;
  onFinishOnboarding: () => void;
  onSkipOffline: () => void;
  onContinueAsGuest: () => void;
}

export function GoogleLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.7-5.4 3.7-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.4 7.4l3.2 2.4C7.5 7.6 9.6 6.1 12 6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.3 12 2.3 8.2 2.3 4.9 4.4 3.4 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.7c2.5 0 4.7-.8 6.3-2.3l-3-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.7-1.7-5.5-4l-3.2 2.5c1.6 3.1 4.8 5.2 8.7 5.2z"
      />
      <path
        fill="#4285F4"
        d="M21.3 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l3 2.4c1.8-1.6 3-4.1 3-7.6z"
      />
    </svg>
  );
}

export function WhatsAppSignInFlow({
  initialStep = 'welcome',
  isCloudMode,
  authLoading,
  emailVerified,
  userPublic,
  userPrivate,
  onGoogleSignIn,
  onEmailSignUp,
  onEmailSignIn,
  onResetPassword,
  onStartPhoneAuth,
  onConfirmPhoneOtp,
  onResendVerificationEmail,
  onRefreshEmailVerification,
  onUpdateProfile,
  onFinishOnboarding,
  onSkipOffline,
  onContinueAsGuest,
}: WhatsAppSignInFlowProps) {
  const [step, setStep] = useState<OnboardingStep>(initialStep);
  const [authTab, setAuthTab] = useState<'phone' | 'email'>('phone');
  const [emailMode, setEmailMode] = useState<'signup' | 'signin'>('signup');
  const [verifiedVia, setVerifiedVia] = useState<'google' | 'phone' | 'email'>('google');

  // Country + Phone OTP state
  const [selectedCountryIso, setSelectedCountryIso] = useState('UG');
  const [dialCode, setDialCode] = useState('+256');
  const [localPhone, setLocalPhone] = useState('');
  const [confirmNumberDialog, setConfirmNumberDialog] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendSeconds, setResendSeconds] = useState(0);

  // Email state
  const [emailName, setEmailName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Profile info step state
  const [profileName, setProfileName] = useState(
    userPublic.displayName === 'You (Mirex)' ? '' : userPublic.displayName
  );
  const [profileAbout, setProfileAbout] = useState(userPublic.about || 'Hey there! I am using Mirex.');
  const [profilePhone, setProfilePhone] = useState(userPrivate.phone);
  const [profilePhoto, setProfilePhoto] = useState(userPublic.photoUrl);
  const [savingProfile, setSavingProfile] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showHelpMenu, setShowHelpMenu] = useState(false);
  const [showSetupChecklist, setShowSetupChecklist] = useState(false);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const profileScrollRef = useRef<HTMLDivElement | null>(null);
  const continueBtnRef = useRef<HTMLButtonElement | null>(null);
  const nameEditedRef = useRef(false);
  const phoneEditedRef = useRef(false);
  const photoEditedRef = useRef(false);

  useEffect(() => {
    if (isCloudMode) {
      if (!nameEditedRef.current) {
        const nextDisplay =
          userPublic.displayName === 'You (Mirex)' ? '' : userPublic.displayName;
        if (nextDisplay) {
          setProfileName(nextDisplay);
        }
      }
      if (!phoneEditedRef.current && userPrivate.phone) {
        setProfilePhone(userPrivate.phone);
      }
      if (!photoEditedRef.current && userPublic.photoUrl) {
        setProfilePhoto(userPublic.photoUrl);
      }
    }
  }, [isCloudMode, userPublic.displayName, userPublic.photoUrl, userPrivate.phone]);

  useEffect(() => {
    if (step !== 'profile_setup') return;
    const vv = window.visualViewport;
    if (!vv) return;
    const handleViewportResize = () => {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLElement && profileScrollRef.current?.contains(activeEl)) {
        window.setTimeout(() => {
          activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          continueBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 120);
      }
    };
    vv.addEventListener('resize', handleViewportResize);
    return () => vv.removeEventListener('resize', handleViewportResize);
  }, [step]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  const fullFormattedPhone = composeE164Phone(dialCode, localPhone);
  const otpCode = otpDigits.join('');

  const handleGoogleContinue = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onGoogleSignIn();
      setVerifiedVia('google');
      setStep('profile_setup');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed');
    }
  };

  const handleRequestPhoneConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!fullFormattedPhone.startsWith('+') || fullFormattedPhone.length < 8) {
      setErrorMsg('Enter a valid phone number with country code.');
      return;
    }
    setConfirmNumberDialog(true);
  };

  const handleSendSmsOtp = async () => {
    setConfirmNumberDialog(false);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await onStartPhoneAuth(
        fullFormattedPhone,
        'mirex-whatsapp-recaptcha'
      );
      setConfirmation(res);
      setOtpDigits(['', '', '', '', '', '']);
      setResendSeconds(45);
      setStep('otp');
      setInfoMsg(`SMS verification message sent to ${fullFormattedPhone}`);
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send SMS verification';
      setErrorMsg(msg);
      if (msg.toLowerCase().includes('firebase console')) {
        setShowSetupChecklist(true);
      }
    }
  };

  const handleOtpChange = (index: number, rawVal: string) => {
    const cleaned = rawVal.replace(/\D/g, '');
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      setOtpDigits((prev) => {
        const next = [...prev];
        chars.forEach((ch, offset) => {
          if (index + offset < 6) next[index + offset] = ch;
        });
        return next;
      });
      const focusIdx = Math.min(5, index + chars.length);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }
    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtpSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!confirmation || otpCode.length < 6) return;
    setErrorMsg(null);
    try {
      await onConfirmPhoneOtp({
        confirmation,
        code: otpCode,
        displayName: emailName.trim(),
        phone: fullFormattedPhone,
      });
      setVerifiedVia('phone');
      setProfilePhone(fullFormattedPhone);
      setStep('profile_setup');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid 6-digit verification code');
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (emailMode === 'signup') {
        await onEmailSignUp({
          displayName: emailName.trim() || email.split('@')[0] || 'Mirex User',
          email,
          password,
          phone: fullFormattedPhone || undefined,
        });
        setVerifiedVia('email');
        setStep('email_verify');
      } else {
        await onEmailSignIn({ email, password });
        setVerifiedVia('email');
        setStep('profile_setup');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 512, 160000);
    photoEditedRef.current = true;
    setProfilePhoto(compressed);
  };

  const formatProfileSaveError = (err: unknown): string => {
    if (err instanceof Error) {
      const raw = err.message || '';
      if (raw.startsWith('{')) {
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed?.error) {
            return `Failed to save profile: ${parsed.error}`;
          }
        } catch {
          // Ignore malformed JSON
        }
      }
      if (raw.trim()) return raw;
    }
    return 'Failed to save your profile to Firebase. Please check your connection and try again.';
  };

  const handleProfileInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    const target = e.currentTarget;
    window.setTimeout(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      continueBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 240);
  };

  const handleFinishProfileSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = profileName.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter your name to continue.');
      return;
    }
    setErrorMsg(null);
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        displayName: trimmedName,
        about: profileAbout.trim(),
        phone: profilePhone.trim(),
        photoUrl: profilePhoto,
      });
      onFinishOnboarding();
    } catch (err) {
      setErrorMsg(formatProfileSaveError(err));
      window.setTimeout(() => {
        if (profileScrollRef.current) {
          profileScrollRef.current.scrollTo({
            top: profileScrollRef.current.scrollHeight,
            behavior: 'smooth',
          });
        }
      }, 60);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] h-dvh bg-white dark:bg-[#111B21] flex flex-col overflow-hidden">
      <div id="mirex-whatsapp-recaptcha" />

      {step === 'welcome' && (
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-between max-w-md w-full mx-auto px-6 py-8">
          <div className="w-full flex items-center justify-end">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-medium text-[#1DAA61] dark:text-[#25D366]">
              <Globe className="w-3.5 h-3.5" />
              English
            </span>
          </div>

          <div className="flex flex-col items-center text-center space-y-6 my-auto py-6">
            {/* WhatsApp-style circular onboarding graphic */}
            <div className="relative w-44 h-44 rounded-full bg-[#E7FCE3] dark:bg-[#132A23] flex items-center justify-center border border-[#25D366]/25 shadow-sm">
              <div className="w-32 h-32 rounded-full border-2 border-dashed border-[#25D366]/55 flex items-center justify-center">
                <div className="w-20 h-20 rounded-3xl bg-[#25D366] text-white flex items-center justify-center shadow-lg shadow-[#25D366]/30">
                  <MessageSquare className="w-10 h-10" />
                </div>
              </div>
              <span className="absolute -bottom-1 right-6 w-10 h-10 rounded-full bg-white dark:bg-[#202C33] shadow-md border border-black/5 dark:border-white/10 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-[#1DAA61] dark:text-[#25D366]" />
              </span>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-[26px] font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
                Welcome to Mirex
              </h1>
              <p className="text-[13.5px] leading-relaxed text-[#667781] dark:text-[#8696A0] max-w-xs mx-auto">
                Read our <span className="text-[#027EB5] dark:text-[#53BDEB]">Privacy Policy</span>. Tap &ldquo;Agree and continue&rdquo; to accept the{' '}
                <span className="text-[#027EB5] dark:text-[#53BDEB]">Terms of Service</span>.
              </p>
            </div>

            {errorMsg && (
              <div className="w-full p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="w-full space-y-3">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStep('method');
              }}
              className="w-full h-12 rounded-full bg-[#008069] hover:bg-[#075E54] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Agree and continue
            </button>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogleContinue()}
              className="w-full h-12 rounded-full bg-white dark:bg-[#202C33] hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold border border-black/12 dark:border-white/15 flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <GoogleLogoIcon className="w-5 h-5" />
              {authLoading ? 'Signing in...' : 'Sign in with Google'}
            </button>

            <button
              type="button"
              disabled={authLoading}
              onClick={onContinueAsGuest}
              className="w-full h-12 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold border border-black/10 dark:border-white/12 flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <User className="w-4 h-4 text-[#008069] dark:text-[#25D366]" />
              Continue as Guest
            </button>

            <div className="pt-2 flex flex-col items-center gap-1.5 text-center">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#8696A0]">
                <Lock className="w-3 h-3 text-[#1DAA61]" />
                End-to-end private Mirex messaging
              </span>
              <span className="text-[11.5px] font-semibold text-[#54656F] dark:text-[#AEBAC1]">
                from Mukisa Samuel The Company, Busamaga Mbale,Uganda
              </span>
            </div>
          </div>
        </div>
      )}

      {step === 'method' && (
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col max-w-md w-full mx-auto px-5 py-5">
          {/* WhatsApp Header */}
          <header className="flex items-center justify-between gap-2 pb-4">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStep('welcome');
              }}
              aria-label="Back"
              className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <h2 className="font-semibold text-[18px] text-[#008069] dark:text-[#25D366] text-center flex-1">
              {authTab === 'phone' ? 'Verify your phone number' : 'Verify with Email'}
            </h2>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowHelpMenu((v) => !v)}
                aria-label="Help"
                className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              {showHelpMenu && (
                <div className="absolute right-0 top-11 z-20 w-52 py-1.5 rounded-xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setShowHelpMenu(false);
                      setShowSetupChecklist((v) => !v);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] cursor-pointer"
                  >
                    Firebase Setup Checklist
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowHelpMenu(false);
                      onSkipOffline();
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-[#667781] dark:text-[#8696A0] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] cursor-pointer"
                  >
                    Preview offline
                  </button>
                </div>
              )}
            </div>
          </header>

          <div className="flex-1 flex flex-col space-y-5">
            {/* Instant Google Sign-In */}
            <div className="rounded-2xl bg-[#EEF8F2] dark:bg-[#162721] border border-[#25D366]/25 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <BadgeCheck className="w-5 h-5 text-[#1DAA61] dark:text-[#25D366] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    Fastest: Sign in by Google
                  </p>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                    Instantly verifies your account and delivers your Mirex verification message.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void handleGoogleContinue()}
                className="w-full h-11 rounded-full bg-white dark:bg-[#202C33] hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold shadow-xs border border-black/10 dark:border-white/10 flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <GoogleLogoIcon className="w-5 h-5" />
                {authLoading ? 'Verifying with Google...' : 'Continue with Google'}
              </button>
              <button
                type="button"
                disabled={authLoading}
                onClick={onContinueAsGuest}
                className="w-full h-11 rounded-full bg-white/80 dark:bg-[#202C33]/80 hover:bg-white dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold border border-black/10 dark:border-white/10 flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <User className="w-4 h-4 text-[#008069] dark:text-[#25D366]" />
                Continue as Guest
              </button>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-medium text-[#667781] dark:text-[#8696A0]">
              <div className="flex-1 h-px bg-black/10 dark:bg-white/10" />
              <span>OR VERIFY LIKE WHATSAPP</span>
              <div className="flex-1 h-px bg-black/10 dark:bg-white/10" />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 space-y-2">
                <p>{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => void handleGoogleContinue()}
                  className="font-semibold underline text-[#008069] dark:text-[#25D366] cursor-pointer"
                >
                  Sign in with Google instead
                </button>
              </div>
            )}

            {authTab === 'phone' ? (
              <form onSubmit={handleRequestPhoneConfirm} className="flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <p className="text-xs text-center text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                    Mirex will send an SMS verification message to confirm your phone number.
                  </p>

                  {/* Country Dropdown */}
                  <div className="border-b-2 border-[#00A884] pb-1.5 relative">
                    <select
                      aria-label="Select country"
                      value={selectedCountryIso}
                      onChange={(e) => {
                        const iso = e.target.value;
                        setSelectedCountryIso(iso);
                        const found = COUNTRY_DIAL_OPTIONS.find((c) => c.iso === iso);
                        if (found) setDialCode(found.dialCode);
                      }}
                      className="w-full bg-transparent text-center text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] appearance-none pr-6 py-1.5 focus:outline-none cursor-pointer"
                    >
                      {COUNTRY_DIAL_OPTIONS.map((c) => (
                        <option key={`${c.iso}-${c.name}`} value={c.iso} className="text-[#111B21]">
                          {c.name} ({c.dialCode})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#00A884] absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Dial code + Phone number row */}
                  <div className="flex items-center gap-3">
                    <div className="w-20 border-b-2 border-[#00A884] pb-1.5">
                      <input
                        type="text"
                        aria-label="Country dial code"
                        value={dialCode}
                        onChange={(e) => setDialCode(e.target.value)}
                        className="w-full bg-transparent text-center text-base font-medium text-[#111B21] dark:text-[#E9EDEF] py-1 focus:outline-none"
                      />
                    </div>
                    <div className="flex-1 border-b-2 border-[#00A884] pb-1.5">
                      <input
                        type="tel"
                        required
                        aria-label="Phone number"
                        value={localPhone}
                        onChange={(e) => setLocalPhone(e.target.value)}
                        placeholder="phone number"
                        className="w-full bg-transparent text-base text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0] py-1 focus:outline-none"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-center text-[#667781] dark:text-[#8696A0]">
                    Carrier SMS charges may apply.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('email');
                        setErrorMsg(null);
                      }}
                      className="text-[#008069] dark:text-[#25D366] font-semibold hover:underline cursor-pointer"
                    >
                      Use Email instead
                    </button>
                  </p>
                </div>

                <div className="pt-4 pb-2 space-y-3">
                  <button
                    type="submit"
                    disabled={authLoading || !localPhone.trim()}
                    className="w-full h-11 rounded-full bg-[#008069] hover:bg-[#075E54] text-white text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {authLoading ? 'Sending SMS...' : 'Next'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    {emailMode === 'signup' ? 'Create account & receive verification email' : 'Sign in with Email'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailMode((m) => (m === 'signup' ? 'signin' : 'signup'));
                      setErrorMsg(null);
                    }}
                    className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                  >
                    {emailMode === 'signup' ? 'Sign in instead' : 'Create new'}
                  </button>
                </div>

                {emailMode === 'signup' && (
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 text-[#8696A0] absolute left-3" />
                    <input
                      type="text"
                      required
                      value={emailName}
                      onChange={(e) => setEmailName(e.target.value)}
                      placeholder="Your name"
                      className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
                    />
                  </div>
                )}

                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 text-[#8696A0] absolute left-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
                  />
                </div>

                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[#8696A0] absolute left-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min 6 characters)"
                    className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
                  />
                </div>

                {emailMode === 'signin' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void onResetPassword(email)}
                      className="text-xs text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full h-11 rounded-full bg-[#008069] hover:bg-[#075E54] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {authLoading
                    ? 'Connecting...'
                    : emailMode === 'signup'
                      ? 'Send Verification Email'
                      : 'Sign In'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('phone');
                    setErrorMsg(null);
                  }}
                  className="w-full text-center text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline pt-1 cursor-pointer"
                >
                  Use Phone Number SMS instead
                </button>
              </form>
            )}

            {showSetupChecklist && (
              <div className="rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] p-3 text-[11px] text-[#54656F] dark:text-[#8696A0] space-y-1">
                <p className="font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  Firebase Project: {FIREBASE_PROJECT_ID} ({FIRESTORE_DATABASE_ID})
                </p>
                <p>
                  Google Sign-In works immediately. To also send real SMS OTP codes, enable <strong>Phone</strong> under Firebase Console -&gt; Authentication -&gt; Sign-in method and add <code className="text-[10px]">{window.location.hostname}</code> to Authorized domains.
                </p>
              </div>
            )}
          </div>

          {/* WhatsApp Confirmation Dialog: Is this the right number? */}
          {confirmNumberDialog && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-5">
              <div className="max-w-xs w-full bg-white dark:bg-[#233138] rounded-2xl p-5 shadow-2xl space-y-4">
                <div className="space-y-1.5">
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    You entered the phone number:
                  </p>
                  <p className="text-base font-bold text-[#111B21] dark:text-[#E9EDEF]">
                    {fullFormattedPhone}
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Is this OK, or would you like to edit the number?
                  </p>
                </div>
                <div className="flex items-center justify-end gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmNumberDialog(false)}
                    className="text-xs font-bold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendSmsOtp()}
                    className="px-4 py-1.5 rounded-full bg-[#008069] text-white text-xs font-bold cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {step === 'otp' && (
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col max-w-md w-full mx-auto px-5 py-5">
          <header className="flex items-center gap-2 pb-5">
            <button
              type="button"
              onClick={() => {
                setStep('method');
                setErrorMsg(null);
              }}
              aria-label="Edit number"
              className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="font-semibold text-[18px] text-[#008069] dark:text-[#25D366]">
              Verifying your number
            </h2>
          </header>

          <form onSubmit={handleVerifyOtpSubmit} className="flex-1 flex flex-col justify-between space-y-6">
            <div className="space-y-6 text-center">
              <div className="space-y-2">
                <p className="text-sm text-[#111B21] dark:text-[#E9EDEF]">
                  Waiting to detect the SMS verification message sent to{' '}
                  <strong className="font-semibold">{fullFormattedPhone}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setStep('method')}
                  className="text-xs font-semibold text-[#027EB5] dark:text-[#53BDEB] hover:underline cursor-pointer"
                >
                  Wrong number?
                </button>
              </div>

              {infoMsg && (
                <div className="p-3 rounded-xl bg-[#D9FDD3]/80 dark:bg-[#005C4B]/40 text-xs text-[#053322] dark:text-[#D9FDD3] flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
                  {errorMsg}
                </div>
              )}

              {/* 6-digit OTP Boxes */}
              <div className="flex items-center justify-center gap-2 sm:gap-2.5">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    aria-label={`Verification digit ${idx + 1}`}
                    className="w-11 h-13 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] border-b-2 border-[#00A884] text-center text-xl font-bold text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/50"
                  />
                ))}
              </div>

              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                Enter 6-digit code
              </p>

              <div>
                <button
                  type="button"
                  disabled={authLoading || resendSeconds > 0}
                  onClick={() => void handleSendSmsOtp()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#008069] dark:text-[#25D366] disabled:text-[#8696A0] hover:underline cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  {resendSeconds > 0
                    ? `Resend SMS in ${resendSeconds}s`
                    : 'Resend verification message'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authLoading || otpCode.length < 6}
              className="w-full h-11 rounded-full bg-[#008069] hover:bg-[#075E54] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {authLoading ? 'Verifying code...' : 'Verify & Continue'}
            </button>
          </form>
        </div>
      )}

      {step === 'email_verify' && (
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col max-w-md w-full mx-auto px-5 py-8 justify-between">
          <div className="space-y-5 text-center my-auto">
            <div className="w-16 h-16 rounded-full bg-[#D8FDD2] dark:bg-[#005C4B] text-[#008069] dark:text-[#25D366] flex items-center justify-center mx-auto">
              <Mail className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-[#111B21] dark:text-[#E9EDEF]">
                Verification message sent
              </h2>
              <p className="text-xs sm:text-sm text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                We sent an email verification link to <strong>{email || userPrivate.email}</strong>. Open the message and click the link to verify your account.
              </p>
            </div>

            {emailVerified && (
              <div className="p-3 rounded-xl bg-[#D9FDD3] dark:bg-[#005C4B] text-xs font-semibold text-[#053322] dark:text-[#D9FDD3] flex items-center justify-center gap-2">
                <BadgeCheck className="w-4 h-4" />
                Email verified!
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await onRefreshEmailVerification();
                  if (ok) setStep('profile_setup');
                }}
                className="w-full h-11 rounded-full bg-[#008069] hover:bg-[#075E54] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                I verified my email — Continue
              </button>
              <button
                type="button"
                onClick={() => void onResendVerificationEmail()}
                className="w-full h-11 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold cursor-pointer"
              >
                Resend verification message
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setStep('profile_setup')}
            className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline text-center cursor-pointer"
          >
            Continue to Profile info now
          </button>
        </div>
      )}

      {step === 'profile_setup' && (
        <form
          onSubmit={handleFinishProfileSetup}
          className="flex-1 min-h-0 flex flex-col max-w-md w-full mx-auto"
        >
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          <div
            ref={profileScrollRef}
            className="flex-1 min-h-0 overflow-y-auto px-5 pt-6 pb-4 space-y-5"
          >
            <div className="text-center space-y-1.5">
              <h2 className="text-xl font-bold text-[#008069] dark:text-[#25D366]">
                Profile info
              </h2>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                Please provide your name and an optional profile photo &amp; phone number
              </p>
            </div>

            {/* Live Verification Message Received Card */}
            <div className="p-3.5 rounded-2xl bg-[#EEF8F2] dark:bg-[#162721] border border-[#25D366]/30 flex items-start gap-3">
              <BadgeCheck className="w-5 h-5 text-[#1DAA61] dark:text-[#25D366] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-bold text-[#053322] dark:text-[#D9FDD3]">
                  Verification message received
                </p>
                <p className="text-[11px] text-[#54656F] dark:text-[#AEBAC1] leading-snug">
                  {verifiedVia === 'google'
                    ? `Signed in & verified via Google (${userPrivate.email || 'Account ready'}). Your official Mirex verification message is waiting in your chats.`
                    : verifiedVia === 'phone'
                    ? `Phone ${profilePhone || userPrivate.phone} verified via SMS code.`
                    : `Account connected (${userPrivate.email}). Welcome to Mirex!`}
                </p>
              </div>
            </div>

            <div className="flex justify-center">
              <div className="relative">
                <Avatar
                  name={profileName || 'Mirex User'}
                  photoUrl={profilePhoto}
                  isOnline
                  size="xl"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  aria-label="Add profile photo"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-md hover:bg-[#1DAA61] cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  Type your name here
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={profileName}
                  onFocus={handleProfileInputFocus}
                  onChange={(e) => {
                    nameEditedRef.current = true;
                    setProfileName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Your display name"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] border-b-2 border-[#00A884] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  About (Status message)
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={profileAbout}
                  onFocus={handleProfileInputFocus}
                  onChange={(e) => setProfileAbout(e.target.value)}
                  placeholder="Available, At work, In a meeting..."
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] border-b-2 border-[#00A884] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#1DAA61]" />
                  Phone number (optional — lets phone contacts find you on Mirex)
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={profilePhone}
                  onFocus={handleProfileInputFocus}
                  onChange={(e) => {
                    phoneEditedRef.current = true;
                    setProfilePhone(e.target.value);
                  }}
                  placeholder="+256 701 000 100"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
                />
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400"
              >
                {errorMsg}
              </div>
            )}
          </div>

          <div className="sticky bottom-0 left-0 right-0 z-30 px-5 pt-3 pb-6 bg-white dark:bg-[#111B21] border-t border-black/10 dark:border-white/10 shadow-[0_-6px_20px_rgba(0,0,0,0.12)]">
            <button
              ref={continueBtnRef}
              type="submit"
              disabled={savingProfile || !profileName.trim()}
              className="w-full h-14 rounded-2xl bg-[#25D366] hover:bg-[#1DAA61] active:scale-[0.99] text-[#053322] font-extrabold text-base tracking-wide uppercase shadow-lg shadow-[#25D366]/30 transition-all disabled:opacity-45 disabled:shadow-none cursor-pointer flex items-center justify-center"
            >
              {savingProfile ? 'Saving...' : 'CONTINUE'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
