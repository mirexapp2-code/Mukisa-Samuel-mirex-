import { useEffect, useRef, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  User,
  X,
} from 'lucide-react';
import { composeE164Phone, COUNTRY_DIAL_OPTIONS } from '../lib/countryCodes';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../lib/firebase';
import { GoogleLogoIcon } from './WhatsAppSignInFlow';

interface AuthModalProps {
  isOpen: boolean;
  authLoading: boolean;
  onClose: () => void;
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
  onContinueAsGuest?: () => void;
}

export function AuthModal({
  isOpen,
  authLoading,
  onClose,
  onGoogleSignIn,
  onEmailSignUp,
  onEmailSignIn,
  onResetPassword,
  onStartPhoneAuth,
  onConfirmPhoneOtp,
  onContinueAsGuest,
}: AuthModalProps) {
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const [emailMode, setEmailMode] = useState<'signup' | 'signin'>('signup');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countryIso, setCountryIso] = useState('UG');
  const [dialCode, setDialCode] = useState('+256');
  const [phone, setPhone] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showSetupHelp, setShowSetupHelp] = useState(false);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const t = window.setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendSeconds]);

  if (!isOpen) return null;

  const fullPhone = composeE164Phone(dialCode, phone);
  const otpCode = otpDigits.join('');

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (emailMode === 'signup') {
        await onEmailSignUp({
          displayName: displayName.trim() || email.split('@')[0] || 'Mirex User',
          email,
          password,
          phone: fullPhone || undefined,
        });
      } else {
        await onEmailSignIn({ email, password });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to authenticate';
      setErrorMsg(msg);
      if (msg.toLowerCase().includes('firebase console')) {
        setShowSetupHelp(true);
      }
    }
  };

  const handleReset = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter your email address first to reset your password.');
      return;
    }
    try {
      await onResetPassword(email);
      setInfoMsg('Password reset link sent to your email.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send reset link');
    }
  };

  const sendOtpCode = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await onStartPhoneAuth(fullPhone, 'mirex-recaptcha-container');
      setConfirmation(res);
      setOtpDigits(['', '', '', '', '', '']);
      setResendSeconds(45);
      setInfoMsg(`Verification message sent via SMS to ${fullPhone}.`);
      window.setTimeout(() => otpRefs.current[0]?.focus(), 100);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send SMS code';
      setErrorMsg(msg);
      if (msg.toLowerCase().includes('firebase console')) {
        setShowSetupHelp(true);
      }
    }
  };

  const handleSendPhoneCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOtpCode();
  };

  const handleOtpChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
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
      otpRefs.current[Math.min(5, index + chars.length)]?.focus();
      return;
    }
    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < 5) otpRefs.current[index + 1]?.focus();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    setErrorMsg(null);
    try {
      await onConfirmPhoneOtp({
        confirmation,
        code: otpCode,
        displayName: displayName.trim(),
        phone: fullPhone,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code');
    }
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onGoogleSignIn();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white dark:bg-[#111B21] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] border border-[#008069]/15 dark:border-white/10">
        {/* Header */}
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#182924] text-white flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#25D366] text-[#053322] flex items-center justify-center shadow-xs">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base">Sign in to Mirex</h3>
              <p className="text-[11px] text-[#D9FDD3]/90">
                Google, Phone SMS verification &amp; Email
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Quick Google Button */}
          <button
            type="button"
            disabled={authLoading}
            onClick={() => void handleGoogle()}
            className="w-full h-11 rounded-full bg-white dark:bg-[#202C33] hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold flex items-center justify-center gap-2.5 border border-black/12 dark:border-white/15 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <GoogleLogoIcon className="w-5 h-5" />
            {authLoading ? 'Signing in...' : 'Sign in with Google'}
          </button>

          {onContinueAsGuest && (
            <button
              type="button"
              disabled={authLoading}
              onClick={() => {
                onContinueAsGuest();
                onClose();
              }}
              className="w-full h-11 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold flex items-center justify-center gap-2 border border-black/10 dark:border-white/12 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <User className="w-4 h-4 text-[#008069] dark:text-[#25D366]" />
              Continue as Guest
            </button>
          )}

          <div className="flex items-center gap-3 text-[11px] text-[#667781] dark:text-[#8696A0]">
            <div className="flex-1 h-px bg-black/10 dark:bg-white/10" />
            <span>OR VERIFY LIKE WHATSAPP</span>
            <div className="flex-1 h-px bg-black/10 dark:bg-white/10" />
          </div>

          {/* Method Switch: Phone OTP or Email */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33]">
            <button
              type="button"
              onClick={() => {
                setMethod('phone');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                method === 'phone'
                  ? 'bg-[#008069] text-white shadow-xs'
                  : 'text-[#54656F] dark:text-[#8696A0]'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              Phone SMS OTP
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('email');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                method === 'email'
                  ? 'bg-[#008069] text-white shadow-xs'
                  : 'text-[#54656F] dark:text-[#8696A0]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Email Verify
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-[#D9FDD3]/80 dark:bg-[#005C4B]/40 text-xs text-[#053322] dark:text-[#D9FDD3] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {method === 'email' ? (
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  {emailMode === 'signup' ? 'Create a new Mirex account' : 'Sign in with email'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode((m) => (m === 'signup' ? 'signin' : 'signup'));
                    setErrorMsg(null);
                  }}
                  className="text-xs font-semibold text-[#00A884] hover:underline cursor-pointer"
                >
                  {emailMode === 'signup' ? 'Have an account? Sign in' : 'New here? Create account'}
                </button>
              </div>

              {emailMode === 'signup' && (
                <div>
                  <label className="block text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Full Name
                  </label>
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 text-[#8696A0] absolute left-3" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name shown in chats"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#00A884]/40"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  Email Address
                </label>
                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 text-[#8696A0] absolute left-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#00A884]/40"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-[#54656F] dark:text-[#8696A0]">
                    Password
                  </label>
                  {emailMode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => void handleReset()}
                      className="text-[11px] text-[#00A884] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[#8696A0] absolute left-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#00A884]/40"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-full bg-[#008069] text-white text-sm font-semibold hover:bg-[#075E54] disabled:opacity-50 cursor-pointer"
              >
                {authLoading
                  ? 'Connecting...'
                  : emailMode === 'signup'
                    ? 'Create Account & Send Verification'
                    : 'Sign In'}
              </button>
            </form>
          ) : confirmation ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                  Enter the 6-digit SMS code sent to <strong>{fullPhone}</strong>.
                </p>
                <button
                  type="button"
                  disabled={authLoading || resendSeconds > 0}
                  onClick={() => void sendOtpCode()}
                  className="text-xs font-semibold text-[#008069] dark:text-[#25D366] disabled:text-[#8696A0] hover:underline shrink-0 cursor-pointer"
                >
                  {resendSeconds > 0 ? `${resendSeconds}s` : 'Resend'}
                </button>
              </div>
              <div className="flex items-center justify-center gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
                        otpRefs.current[idx - 1]?.focus();
                      }
                    }}
                    aria-label={`Verification digit ${idx + 1}`}
                    className="w-10 h-12 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] border-b-2 border-[#00A884] text-center font-bold text-lg text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                  />
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmation(null);
                    setOtpDigits(['', '', '', '', '', '']);
                  }}
                  className="px-4 h-11 rounded-full bg-[#F0F2F5] dark:bg-[#2A3942] text-xs font-semibold text-[#54656F] dark:text-[#E9EDEF] cursor-pointer"
                >
                  Edit number
                </button>
                <button
                  type="submit"
                  disabled={authLoading || otpCode.length < 6}
                  className="flex-1 h-11 rounded-full bg-[#008069] text-white text-sm font-semibold hover:bg-[#075E54] disabled:opacity-50 cursor-pointer"
                >
                  {authLoading ? 'Verifying...' : 'Verify & Connect'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSendPhoneCode} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  Your Name (for new accounts)
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional if returning"
                  className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                />
              </div>

              <div className="space-y-2">
                <select
                  aria-label="Select country"
                  value={countryIso}
                  onChange={(e) => {
                    const iso = e.target.value;
                    setCountryIso(iso);
                    const found = COUNTRY_DIAL_OPTIONS.find((c) => c.iso === iso);
                    if (found) setDialCode(found.dialCode);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none cursor-pointer"
                >
                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                    <option key={`${c.iso}-${c.name}`} value={c.iso}>
                      {c.name} ({c.dialCode})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Country code"
                    value={dialCode}
                    onChange={(e) => setDialCode(e.target.value)}
                    className="w-20 h-10 px-2 text-center rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="701 000 100"
                    className="flex-1 h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-full bg-[#008069] text-white text-sm font-semibold hover:bg-[#075E54] disabled:opacity-50 cursor-pointer"
              >
                {authLoading ? 'Sending SMS...' : 'Send SMS Verification Message'}
              </button>
            </form>
          )}

          <div id="mirex-recaptcha-container" />

          {/* Firebase Console Setup Checklist */}
          <div className="border-t border-black/5 dark:border-white/10 pt-3">
            <button
              type="button"
              onClick={() => setShowSetupHelp((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-medium text-[#54656F] dark:text-[#8696A0] hover:text-[#00A884] cursor-pointer"
            >
              <span>Firebase Console Setup Checklist</span>
              {showSetupHelp ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
            {showSetupHelp && (
              <ol className="mt-2.5 space-y-1.5 text-[11px] text-[#54656F] dark:text-[#8696A0] list-decimal list-inside bg-[#F0F2F5] dark:bg-[#111B21] p-3 rounded-xl">
                <li>
                  Open project <strong>{FIREBASE_PROJECT_ID}</strong> in Firebase Console (Firestore DB:{' '}
                  <code className="text-[10px]">{FIRESTORE_DATABASE_ID}</code>).
                </li>
                <li>
                  Go to <strong>Authentication -&gt; Sign-in method</strong> and enable{' '}
                  <strong>Phone</strong> &amp; <strong>Email/Password</strong> alongside Google.
                </li>
                <li>
                  In <strong>Authentication -&gt; Settings -&gt; Authorized domains</strong>, confirm{' '}
                  <code className="text-[10px]">{window.location.hostname}</code> is listed.
                </li>
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
