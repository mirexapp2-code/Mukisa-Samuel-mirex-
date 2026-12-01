import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Flame,
  Gift,
  HelpCircle,
  Loader2,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  checkMomoPaymentStatus,
  clearPendingMomoCheckout,
  initiateMomoPayment,
  loadPendingMomoCheckout,
  type MoMoProvider,
  type PaymentGatewayId,
} from '../lib/paymentApi';
import type {
  DailyQuizQuestion,
  LiveNewsItem,
  ReferralRecord,
  RewardLedgerEntry,
  RewardProfile,
} from '../types/mirex';

interface TransferAlertsModalProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: LiveNewsItem[];
  allNews: LiveNewsItem[];
  pushEnabled: boolean;
  onTogglePush: () => void;
  onRefresh: () => void;
}

export const TransferAlertsModal: React.FC<TransferAlertsModalProps> = ({
  isOpen,
  onClose,
  alerts,
  allNews,
  pushEnabled,
  onTogglePush,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<'alerts' | 'all'>('alerts');
  if (!isOpen) return null;

  const list = filter === 'alerts' ? alerts : allNews;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[85vh] rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between bg-[#F6F8FA] dark:bg-[#111B21]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-red-600/10 text-red-600 flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Live Transfer & Injury Alerts
              </h3>
              <p className="text-[11px] text-[#667781]">
                Real-time ESPN Football News Feed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#667781]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-[#E9EDEF] dark:border-[#2A3942] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilter('alerts')}
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                filter === 'alerts'
                  ? 'bg-red-600 text-white'
                  : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F] dark:text-[#8696A0]'
              }`}
            >
              Transfers & Injuries ({alerts.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                filter === 'all'
                  ? 'bg-[#1DAA61] text-white'
                  : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F] dark:text-[#8696A0]'
              }`}
            >
              All Headlines ({allNews.length})
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePush}
              className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
                pushEnabled
                  ? 'bg-[#1DAA61]/15 text-[#1DAA61]'
                  : 'bg-[#F0F2F5] dark:bg-[#111B21] text-[#54656F]'
              }`}
            >
              {pushEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              {pushEnabled ? 'Push On' : 'Enable Push'}
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="text-xs font-bold text-[#1DAA61] hover:underline"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {list.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#667781]">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#1DAA61]" />
              Fetching live football transfer & injury news...
            </div>
          ) : (
            list.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block p-3 rounded-xl border border-[#E9EDEF] dark:border-[#2A3942] hover:bg-[#F6F8FA] dark:hover:bg-[#111B21] transition"
              >
                <div className="flex items-start gap-3">
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt=""
                      className="w-16 h-16 rounded-lg object-cover shrink-0 bg-[#F0F2F5]"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          item.category === 'transfer'
                            ? 'bg-red-600 text-white'
                            : item.category === 'injury'
                              ? 'bg-amber-500 text-white'
                              : 'bg-[#1DAA61]/15 text-[#1DAA61]'
                        }`}
                      >
                        {item.category === 'transfer'
                          ? 'TRANSFER'
                          : item.category === 'injury'
                            ? 'INJURY ALERT'
                            : item.league}
                      </span>
                      <span className="text-[10px] text-[#667781]">
                        {new Date(item.publishedAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] leading-snug">
                      {item.headline}
                    </p>
                    {item.description && (
                      <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] mt-1 line-clamp-2">
                        {item.description}
                      </p>
                    )}
                    <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1DAA61]">
                      Read on ESPN <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </a>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface DailyQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  quiz: DailyQuizQuestion | null;
  loading: boolean;
  error: string;
  rewardProfile: RewardProfile | null;
  isSignedIn: boolean;
  onFetchQuiz: () => void;
  onSubmitAnswer: (dateKey: string, isCorrect: boolean) => Promise<boolean>;
}

export const DailyQuizModal: React.FC<DailyQuizModalProps> = ({
  isOpen,
  onClose,
  quiz,
  loading,
  error,
  rewardProfile,
  isSignedIn,
  onFetchQuiz,
  onSubmitAnswer,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const alreadyPlayedToday = Boolean(
    quiz && rewardProfile && rewardProfile.lastQuizDate === quiz.dateKey
  );

  useEffect(() => {
    if (!isOpen) return;
    onFetchQuiz();
    setSelectedIdx(null);
    setTimedOut(false);
    setSecondsLeft(30);
  }, [isOpen, onFetchQuiz]);

  useEffect(() => {
    if (!isOpen || !quiz || alreadyPlayedToday || selectedIdx !== null || timedOut) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setTimedOut(true);
          void onSubmitAnswer(quiz.dateKey, false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, quiz, alreadyPlayedToday, selectedIdx, timedOut, onSubmitAnswer]);

  const countdownToNext = useMemo(() => {
    if (!quiz?.nextUnlockMs) return '';
    const diff = Math.max(0, quiz.nextUnlockMs - Date.now());
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    return `${hrs}h ${mins}m`;
  }, [quiz?.nextUnlockMs, secondsLeft]);

  if (!isOpen) return null;

  const handleChoose = async (idx: number) => {
    if (!quiz || alreadyPlayedToday || selectedIdx !== null || timedOut || submitting) return;
    setSelectedIdx(idx);
    setSubmitting(true);
    await onSubmitAnswer(quiz.dateKey, idx === quiz.correctIndex);
    setSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between bg-[#F6F8FA] dark:bg-[#111B21]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-[#1DAA61]/15 text-[#1DAA61] flex items-center justify-center">
              <HelpCircle className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Daily 9 AM Football Quiz
              </h3>
              <p className="text-[11px] text-[#667781]">
                Win +300 UGX real daily • Drops 9:00 AM EAT
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#667781]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Streak + Balance strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] flex items-center gap-2">
              <Flame className="w-5 h-5 text-orange-500 shrink-0" />
              <div>
                <p className="text-[10px] text-[#667781] uppercase font-bold">Real Streak</p>
                <p className="text-sm font-extrabold text-[#111B21] dark:text-[#E9EDEF]">
                  {rewardProfile?.quizStreak || 0} Days
                </p>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#1DAA61] shrink-0" />
              <div>
                <p className="text-[10px] text-[#667781] uppercase font-bold">Wallet</p>
                <p className="text-sm font-extrabold text-[#1DAA61]">
                  {(rewardProfile?.balanceUgx || 0).toLocaleString()} UGX
                </p>
              </div>
            </div>
          </div>

          {!isSignedIn && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-medium">
              Sign in with Google or Email to credit real +300 UGX rewards to your Firebase wallet.
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-[#667781]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#1DAA61]" />
              Loading live 9:00 AM football question...
            </div>
          ) : error ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-red-600">{error}</p>
              <button
                type="button"
                onClick={onFetchQuiz}
                className="px-4 py-1.5 rounded-full bg-[#1DAA61] text-white text-xs font-bold"
              >
                Retry
              </button>
            </div>
          ) : quiz ? (
            <div className="space-y-3">
              {/* Timer / Status bar */}
              <div className="flex items-center justify-between text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-[#1DAA61]/15 text-[#1DAA61] font-bold">
                  {quiz.category}
                </span>
                {alreadyPlayedToday && selectedIdx === null && !timedOut ? (
                  <span className="text-[#667781] font-semibold flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Next quiz in {countdownToNext}
                  </span>
                ) : (
                  <span
                    className={`font-extrabold flex items-center gap-1 ${
                      secondsLeft <= 8 ? 'text-red-600 animate-pulse' : 'text-[#111B21] dark:text-[#E9EDEF]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" /> {secondsLeft}s
                  </span>
                )}
              </div>

              <p className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF] leading-snug">
                {quiz.question}
              </p>

              <div className="space-y-2">
                {quiz.options.map((opt, idx) => {
                  const revealed = alreadyPlayedToday || selectedIdx !== null || timedOut;
                  const isCorrectOpt = idx === quiz.correctIndex;
                  const isChosen = selectedIdx === idx;
                  let cls =
                    'border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] hover:border-[#1DAA61]';
                  if (revealed) {
                    if (isCorrectOpt) {
                      cls = 'border-[#1DAA61] bg-[#1DAA61]/15 text-[#111B21] dark:text-[#E9EDEF] font-bold';
                    } else if (isChosen) {
                      cls = 'border-red-500 bg-red-500/10 text-red-600 font-bold';
                    } else {
                      cls = 'border-[#E9EDEF] dark:border-[#2A3942] opacity-60 text-[#667781]';
                    }
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={revealed || submitting}
                      onClick={() => void handleChoose(idx)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition ${cls}`}
                    >
                      <span>
                        <strong className="mr-1.5">{String.fromCharCode(65 + idx)}.</strong>
                        {opt}
                      </span>
                      {revealed && isCorrectOpt && (
                        <CheckCircle2 className="w-4 h-4 text-[#1DAA61] shrink-0" />
                      )}
                      {revealed && isChosen && !isCorrectOpt && (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {(alreadyPlayedToday || selectedIdx !== null || timedOut) && (
                <div className="p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] space-y-1.5">
                  <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
                    {selectedIdx === quiz.correctIndex
                      ? '🎉 Correct! +300 UGX credited to your wallet!'
                      : timedOut
                        ? `⏱️ Time up! Real answer: ${quiz.options[quiz.correctIndex]}`
                        : alreadyPlayedToday && selectedIdx === null
                          ? `✅ Today’s 9 AM Quiz completed! Real answer: ${quiz.options[quiz.correctIndex]}`
                          : `❌ Wrong! Real answer: ${quiz.options[quiz.correctIndex]}`}
                  </p>
                  <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                    {quiz.explanation}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <a
                      href={quiz.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-[#1DAA61] hover:underline inline-flex items-center gap-1"
                    >
                      Source: {quiz.sourceLabel} <ExternalLink className="w-3 h-3" />
                    </a>
                    <span className="text-[10px] text-[#667781]">
                      Next question in {countdownToNext}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

interface ReferAndEarnModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUid: string;
  displayName: string;
  rewardProfile: RewardProfile | null;
  teamReferrals: ReferralRecord[];
  ledger: RewardLedgerEntry[];
  isSignedIn: boolean;
  onNotify: (msg: string) => void;
}

export const ReferAndEarnModal: React.FC<ReferAndEarnModalProps> = ({
  isOpen,
  onClose,
  currentUid,
  displayName,
  rewardProfile,
  teamReferrals,
  ledger,
  isSignedIn,
  onNotify,
}) => {
  if (!isOpen) return null;

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${encodeURIComponent(currentUid)}&name=${encodeURIComponent(displayName)}`
      : '';
  const referralCount = rewardProfile?.referralCount ?? teamReferrals.length;
  const isCaptain = Boolean(rewardProfile?.isCaptain || referralCount >= 5);
  const progressPct = Math.min(100, Math.round((referralCount / 5) * 100));

  const copyLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Real invite link copied! Earn +500 UGX per friend.');
    } catch {
      onNotify('Copy failed — long press the link box to copy.');
    }
  };

  const shareWhatsApp = () => {
    const text = `Join me on Mirex Chat & Football Hub! Use my invite link: ${inviteUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[88vh] rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between bg-[#F6F8FA] dark:bg-[#111B21]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-[#1DAA61]/15 text-[#1DAA61] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Refer & Earn Team
              </h3>
              <p className="text-[11px] text-[#667781]">
                +500 UGX per friend • 5 friends = CAPTAIN (10% forever)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#667781]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!isSignedIn && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-medium">
              Sign in with Google or Email so your team & +500 UGX bonuses save permanently to Firebase.
            </div>
          )}

          {/* Captain Banner */}
          <div className="p-3.5 rounded-2xl border border-[#E9EDEF] dark:border-[#2A3942] bg-[#F6F8FA] dark:bg-[#111B21] space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {isCaptain ? (
                  <Crown className="w-5 h-5 text-amber-500" />
                ) : (
                  <Award className="w-5 h-5 text-[#1DAA61]" />
                )}
                <span className="text-sm font-extrabold text-[#111B21] dark:text-[#E9EDEF]">
                  {isCaptain ? 'MIREX CAPTAIN (10% Active)' : `Team Progress: ${referralCount} / 5 Friends`}
                </span>
              </div>
              <span className="text-sm font-extrabold text-[#1DAA61]">
                {(rewardProfile?.balanceUgx || 0).toLocaleString()} UGX
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#E9EDEF] dark:bg-[#2A3942] overflow-hidden">
              <div
                className="h-full bg-[#1DAA61] rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center pt-1">
              <div className="p-2 rounded-xl bg-white dark:bg-[#202C33]">
                <p className="text-[10px] text-[#667781]">Invited</p>
                <p className="text-xs font-extrabold text-[#111B21] dark:text-[#E9EDEF]">
                  {referralCount}
                </p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-[#202C33]">
                <p className="text-[10px] text-[#667781]">Total Earned</p>
                <p className="text-xs font-extrabold text-[#1DAA61]">
                  {(rewardProfile?.totalEarnedUgx || 0).toLocaleString()} UGX
                </p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-[#202C33]">
                <p className="text-[10px] text-[#667781]">10% Commission</p>
                <p className="text-xs font-extrabold text-amber-600">
                  {(rewardProfile?.commissionEarnedUgx || 0).toLocaleString()} UGX
                </p>
              </div>
            </div>
          </div>

          {/* Real Invite Link */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">
              Your Real Invite Link
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                className="flex-1 px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#54656F] dark:text-[#8696A0] outline-none"
              />
              <button
                type="button"
                onClick={() => void copyLink()}
                className="px-3 py-2 rounded-xl bg-[#1DAA61] text-white text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
              <button
                type="button"
                onClick={shareWhatsApp}
                className="px-3 py-2 rounded-xl bg-[#25D366] text-white text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" /> Share
              </button>
            </div>
          </div>

          {/* Real My Team List */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#667781] mb-2">
              My Team ({teamReferrals.length})
            </h4>
            {teamReferrals.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[#E9EDEF] dark:border-[#2A3942] text-center text-xs text-[#667781]">
                No invited teammates yet. Share your real invite link above to earn +500 UGX each and unlock Captain!
              </div>
            ) : (
              <div className="space-y-2">
                {teamReferrals.map((member) => (
                  <div
                    key={member.id}
                    className="p-2.5 rounded-xl border border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={
                          member.referredPhotoUrl ||
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(member.referredName)}&background=1DAA61&color=fff`
                        }
                        alt={member.referredName}
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {member.referredName}
                        </p>
                        <p className="text-[10px] text-[#667781]">
                          Joined {new Date(member.createdAt).toLocaleDateString()} • Team earnings:{' '}
                          {member.teamMemberEarningsUgx.toLocaleString()} UGX
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold text-[#1DAA61]">
                        +{(member.signupBonusUgx + member.captainCommissionUgx).toLocaleString()} UGX
                      </p>
                      <p className="text-[10px] text-[#667781]">
                        ({member.captainCommissionUgx.toLocaleString()} comm)
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Real Wallet Ledger */}
          {ledger.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#667781] mb-2">
                Recent Wallet History
              </h4>
              <div className="space-y-1.5">
                {ledger.slice(0, 8).map((tx) => (
                  <div
                    key={tx.id}
                    className="px-3 py-2 rounded-lg bg-[#F6F8FA] dark:bg-[#111B21] flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-[#111B21] dark:text-[#E9EDEF]">
                      {tx.description}
                    </span>
                    <span
                      className={`font-extrabold shrink-0 ${
                        tx.amountUgx >= 0 ? 'text-[#1DAA61]' : 'text-red-500'
                      }`}
                    >
                      {tx.amountUgx >= 0 ? '+' : ''}
                      {tx.amountUgx.toLocaleString()} UGX
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface MirexGoldModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUid: string;
  displayName: string;
  isGoldActive: boolean;
  rewardProfile: RewardProfile | null;
  isSignedIn: boolean;
  onActivateGold: (
    paymentRef: string,
    meta?: { transactionId?: string; gateway?: PaymentGatewayId; provider?: MoMoProvider }
  ) => Promise<void>;
  onSelectGoldWallpaper?: () => void;
  onNotify: (msg: string) => void;
}

export const MirexGoldModal: React.FC<MirexGoldModalProps> = ({
  isOpen,
  onClose,
  currentUid,
  displayName,
  isGoldActive,
  rewardProfile,
  isSignedIn,
  onActivateGold,
  onSelectGoldWallpaper,
  onNotify,
}) => {
  const [provider, setProvider] = useState<'mtn' | 'airtel'>('mtn');
  const [phone, setPhone] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [pendingRef, setPendingRef] = useState<string>('');
  const [checkoutToken, setCheckoutToken] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const pending = loadPendingMomoCheckout();
    if (pending && pending.targetType === 'mirex_gold') {
      setPendingRef(pending.referenceId);
      setCheckoutToken(pending.checkoutToken);
      setProvider(pending.provider);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const initiatePayment = async () => {
    if (!isSignedIn) {
      setErrorMsg('Please sign in with Google or Email first to activate Mirex Gold.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    setStatusMessage('');
    try {
      const result = await initiateMomoPayment({
        provider,
        phone,
        displayName,
        amountUgx: 5000,
        targetType: 'mirex_gold',
        targetId: currentUid,
        purpose: 'Mirex Gold 1 Month',
      });
      setPendingRef(result.referenceId);
      setCheckoutToken(result.checkoutToken);
      setStatusMessage(result.message);
      if (result.redirectUrl) {
        onNotify('Redirecting to Mobile Money checkout...');
        window.location.assign(result.redirectUrl);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach payment server. Check your connection.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const verifyPayment = async () => {
    if (!pendingRef) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const pending = loadPendingMomoCheckout();
      const params = new URLSearchParams(window.location.search);
      const stRes = await checkMomoPaymentStatus({
        referenceId: pendingRef,
        checkoutToken: checkoutToken || pending?.checkoutToken,
        orderTrackingId: params.get('OrderTrackingId') || undefined,
      });
      if (stRes.error) {
        setErrorMsg(stRes.error);
        return;
      }
      if (stRes.status === 'SUCCESSFUL' && stRes.receipt) {
        await onActivateGold(stRes.receipt.referenceId, {
          transactionId: stRes.receipt.transactionId,
          gateway: stRes.receipt.gateway,
          provider: stRes.receipt.provider,
        });
        clearPendingMomoCheckout();
        setPendingRef('');
        setCheckoutToken('');
        setStatusMessage(
          `Payment verified (TX ${stRes.receipt.transactionId})! Mirex Gold is now active.`
        );
      } else if (stRes.status === 'FAILED' || stRes.status === 'CANCELLED') {
        clearPendingMomoCheckout();
        setErrorMsg(stRes.reason || 'Payment was declined or failed. Please try again.');
      } else {
        setStatusMessage('Payment still pending — approve the prompt on your phone and tap Verify.');
      }
    } catch {
      setErrorMsg('Unable to verify payment status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-between bg-[#F6F8FA] dark:bg-[#111B21]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-500 flex items-center justify-center">
              <Crown className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Mirex Gold Premium
              </h3>
              <p className="text-[11px] text-[#667781]">5,000 UGX / month • MTN MoMo & Airtel Money</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#667781]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {[
              { icon: Sparkles, title: 'Ad-Free App', sub: 'Zero banners anywhere' },
              { icon: Crown, title: 'Gold Badge', sub: 'Gold name & crown icon' },
              { icon: Trophy, title: 'Gold Theme', sub: 'Unlock Gold chat theme' },
              { icon: Gift, title: 'VIP Stickers', sub: 'Priority World Room flair' },
            ].map((perk) => (
              <div
                key={perk.title}
                className="p-2.5 rounded-xl bg-[#F6F8FA] dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#2A3942]"
              >
                <perk.icon className="w-4 h-4 text-amber-500 mb-1" />
                <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF]">{perk.title}</p>
                <p className="text-[10px] text-[#667781]">{perk.sub}</p>
              </div>
            ))}
          </div>

          {isGoldActive ? (
            <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-center space-y-2">
              <Crown className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm font-extrabold text-[#111B21] dark:text-[#E9EDEF]">
                You are a Mirex Gold Member!
              </p>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                Active until{' '}
                {rewardProfile?.goldExpiresAt
                  ? new Date(rewardProfile.goldExpiresAt).toLocaleDateString()
                  : 'next renewal'}
              </p>
              {onSelectGoldWallpaper && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectGoldWallpaper();
                    onClose();
                  }}
                  className="px-4 py-2 rounded-full bg-amber-500 text-black font-bold text-xs"
                >
                  Apply Gold Chat Wallpaper Theme
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProvider('mtn')}
                  className={`py-2.5 rounded-xl border text-xs font-extrabold transition ${
                    provider === 'mtn'
                      ? 'border-amber-500 bg-amber-400/20 text-[#111B21] dark:text-[#E9EDEF]'
                      : 'border-[#E9EDEF] dark:border-[#2A3942] text-[#667781]'
                  }`}
                >
                  💛 MTN MoMo
                </button>
                <button
                  type="button"
                  onClick={() => setProvider('airtel')}
                  className={`py-2.5 rounded-xl border text-xs font-extrabold transition ${
                    provider === 'airtel'
                      ? 'border-red-500 bg-red-500/15 text-[#111B21] dark:text-[#E9EDEF]'
                      : 'border-[#E9EDEF] dark:border-[#2A3942] text-[#667781]'
                  }`}
                >
                  ❤️ Airtel Money
                </button>
              </div>

              <div className="relative">
                <Smartphone className="w-4 h-4 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Enter phone e.g. 0772123456"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
                />
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                  {errorMsg}
                </div>
              )}

              {statusMessage && (
                <div className="p-2.5 rounded-xl bg-[#1DAA61]/10 border border-[#1DAA61]/30 text-xs text-[#1DAA61]">
                  {statusMessage}
                </div>
              )}

              {!pendingRef ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void initiatePayment()}
                  className="w-full py-2.5 rounded-xl bg-[#1DAA61] text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  Pay 5,000 UGX with {provider === 'mtn' ? 'MTN MoMo' : 'Airtel Money'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void verifyPayment()}
                  className="w-full py-2.5 rounded-xl bg-amber-500 text-black font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Verify & Activate Mirex Gold
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
