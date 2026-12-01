import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Crown, Loader2, ShieldCheck, Smartphone, X } from 'lucide-react';
import {
  checkMomoPaymentStatus,
  clearPendingMomoCheckout,
  getMomoGatewayConfig,
  initiateMomoPayment,
  loadPendingMomoCheckout,
  type PaymentGatewayId,
  type VerifiedMomoPaymentReceipt,
} from '../lib/paymentApi';
import type { PromCrown } from '../types/mirex';

export interface PromTargetOption {
  id: string;
  title: string;
  chatType: 'direct' | 'group';
}

interface PromPaymentModalProps {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  conversationTitle: string;
  chatType: 'direct' | 'group';
  currentUid: string;
  userDisplayName: string;
  isCloudMode: boolean;
  activeKing: PromCrown | null;
  activeQueen: PromCrown | null;
  activeMonarch: PromCrown | null;
  selectableTargets?: PromTargetOption[];
  activePromCrowns?: PromCrown[];
  onEnsureTargetJoined?: (targetId: string) => Promise<void>;
  onClaimCrownAfterPayment: (params: {
    conversationId: string;
    conversationTitle: string;
    chatType: 'direct' | 'group';
    gender: 'male' | 'female';
    provider: 'mtn' | 'airtel';
    paymentRef: string;
    transactionId?: string;
    gateway?: PaymentGatewayId;
  }) => Promise<PromCrown>;
  onRequireSignIn?: () => void;
}

export function PromPaymentModal({
  open,
  onClose,
  conversationId,
  conversationTitle,
  chatType,
  currentUid,
  userDisplayName,
  isCloudMode,
  activeKing,
  activeQueen,
  activeMonarch,
  selectableTargets,
  activePromCrowns,
  onEnsureTargetJoined,
  onClaimCrownAfterPayment,
  onRequireSignIn,
}: PromPaymentModalProps) {
  const [selectedTargetId, setSelectedTargetId] = useState(
    conversationId || selectableTargets?.[0]?.id || ''
  );

  const activeTarget = useMemo<PromTargetOption>(() => {
    if (selectableTargets && selectableTargets.length > 0) {
      const found = selectableTargets.find((t) => t.id === selectedTargetId);
      if (found) return found;
      if (conversationId) {
        return { id: conversationId, title: conversationTitle, chatType };
      }
      return selectableTargets[0];
    }
    return { id: conversationId, title: conversationTitle, chatType };
  }, [chatType, conversationId, conversationTitle, selectableTargets, selectedTargetId]);

  const { resolvedKing, resolvedQueen, resolvedMonarch } = useMemo(() => {
    if (activePromCrowns) {
      const now = Date.now();
      const list = activePromCrowns.filter(
        (c) => c.conversationId === activeTarget.id && c.expiresAt > now
      );
      const king = list.find((c) => c.role === 'king') || null;
      const queen = list.find((c) => c.role === 'queen') || null;
      return {
        resolvedKing: king,
        resolvedQueen: queen,
        resolvedMonarch: king || queen || null,
      };
    }
    return {
      resolvedKing: activeKing,
      resolvedQueen: activeQueen,
      resolvedMonarch: activeMonarch,
    };
  }, [activeKing, activeMonarch, activePromCrowns, activeQueen, activeTarget.id]);

  const defaultGender: 'male' | 'female' =
    activeTarget.chatType === 'group' && resolvedKing && !resolvedQueen ? 'female' : 'male';

  const [gender, setGender] = useState<'male' | 'female'>(defaultGender);
  const [provider, setProvider] = useState<'mtn' | 'airtel'>('mtn');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pollingRef, setPollingRef] = useState<string | null>(null);
  const [checkoutToken, setCheckoutToken] = useState<string>('');
  const [gatewayConfigured, setGatewayConfigured] = useState<boolean | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimedCrown, setClaimedCrown] = useState<PromCrown | null>(null);

  useEffect(() => {
    if (!open) {
      setPollingRef(null);
      setCheckoutToken('');
      setStatusMsg(null);
      setErrorMsg(null);
      setClaimedCrown(null);
      setSubmitting(false);
    } else {
      const initialId = conversationId || selectableTargets?.[0]?.id || '';
      setSelectedTargetId(initialId);
      setGender(
        activeTarget.chatType === 'group' && resolvedKing && !resolvedQueen ? 'female' : 'male'
      );
      void getMomoGatewayConfig().then((cfg) => setGatewayConfigured(cfg.configured));

      // Resume redirect verification (e.g. Pesapal / Flutterwave callback return)
      const pending = loadPendingMomoCheckout();
      if (pending && pending.targetType === 'prom_crown') {
        setPollingRef(pending.referenceId);
        setCheckoutToken(pending.checkoutToken);
        setProvider(pending.provider);
        if (pending.meta?.conversationId) {
          setSelectedTargetId(pending.meta.conversationId);
        }
        if (pending.meta?.gender === 'female' || pending.meta?.gender === 'male') {
          setGender(pending.meta.gender);
        }
        const params = new URLSearchParams(window.location.search);
        const orderTrackingId = params.get('OrderTrackingId') || '';
        const returnedRef = params.get('mirexPayRef') || params.get('tx_ref') || '';
        if (orderTrackingId || returnedRef === pending.referenceId) {
          setSubmitting(true);
          setStatusMsg('Verifying your Mobile Money transaction...');
          void checkMomoPaymentStatus({
            referenceId: pending.referenceId,
            checkoutToken: pending.checkoutToken,
            orderTrackingId: orderTrackingId || undefined,
          })
            .then(async (res) => {
              if (res.status === 'SUCCESSFUL' && res.receipt) {
                const won = await claimTargetCrown(res.receipt, pending.meta);
                clearPendingMomoCheckout();
                setClaimedCrown(won);
                setStatusMsg(
                  `Payment verified (TX ${res.receipt.transactionId})! Crown awarded for 7 days!`
                );
                setPollingRef(null);
              } else if (res.status === 'FAILED' || res.status === 'CANCELLED') {
                clearPendingMomoCheckout();
                setErrorMsg(res.reason || res.error || 'Payment was declined or cancelled.');
                setPollingRef(null);
              } else {
                setStatusMsg('Awaiting final Mobile Money confirmation. Tap Check Status.');
              }
            })
            .catch((err) => {
              setErrorMsg(err instanceof Error ? err.message : 'Failed to verify payment.');
            })
            .finally(() => setSubmitting(false));
        }
      }
    }
  }, [open, conversationId, selectableTargets, activeTarget.chatType, resolvedKing, resolvedQueen]);

  useEffect(() => {
    setGender(
      activeTarget.chatType === 'group' && resolvedKing && !resolvedQueen ? 'female' : 'male'
    );
  }, [activeTarget.id, activeTarget.chatType, resolvedKing, resolvedQueen]);

  const isSlotBlocked =
    !activeTarget.id ||
    (activeTarget.chatType === 'direct'
      ? Boolean(resolvedMonarch)
      : gender === 'male'
        ? Boolean(resolvedKing)
        : Boolean(resolvedQueen));

  const claimTargetCrown = async (
    receipt: VerifiedMomoPaymentReceipt,
    overrideMeta?: Record<string, string>
  ) => {
    const targetConvId = overrideMeta?.conversationId || activeTarget.id;
    const targetTitle = overrideMeta?.conversationTitle || activeTarget.title;
    const targetChatType =
      overrideMeta?.chatType === 'direct' || overrideMeta?.chatType === 'group'
        ? overrideMeta.chatType
        : activeTarget.chatType;
    const targetGender =
      overrideMeta?.gender === 'female' || overrideMeta?.gender === 'male'
        ? overrideMeta.gender
        : gender;

    if (onEnsureTargetJoined) {
      await onEnsureTargetJoined(targetConvId);
    }
    return onClaimCrownAfterPayment({
      conversationId: targetConvId,
      conversationTitle: targetTitle,
      chatType: targetChatType,
      gender: targetGender,
      provider: receipt.provider,
      paymentRef: receipt.referenceId,
      transactionId: receipt.transactionId,
      gateway: receipt.gateway,
    });
  };

  const handlePayAndClaim = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!activeTarget.id) {
      setErrorMsg('Please select a group or chat first.');
      return;
    }

    if (!isCloudMode) {
      setErrorMsg('Please sign in first before paying via MTN MoMo or Airtel Money.');
      onRequireSignIn?.();
      return;
    }

    if (isSlotBlocked) {
      setErrorMsg(
        activeTarget.chatType === 'direct'
          ? 'This chat already has an active Prom King or Queen for the week.'
          : `The Prom ${gender === 'male' ? 'King' : 'Queen'} slot for this group is already taken until it expires.`
      );
      return;
    }

    const cleanedPhone = phone.replace(/[^\d+]/g, '');
    if (cleanedPhone.length < 9) {
      setErrorMsg('Enter your valid MTN or Airtel Uganda phone number (e.g. 077... or 070...).');
      return;
    }

    const roleLabel = gender === 'male' ? 'Prom King' : 'Prom Queen';
    setSubmitting(true);
    try {
      const initResult = await initiateMomoPayment({
        provider,
        phone: cleanedPhone,
        displayName: userDisplayName,
        amountUgx: 5000,
        targetType: 'prom_crown',
        targetId: activeTarget.id,
        purpose: `${roleLabel} (7 Days) - ${activeTarget.title.slice(0, 28)}`,
        meta: {
          conversationId: activeTarget.id,
          conversationTitle: activeTarget.title,
          chatType: activeTarget.chatType,
          gender,
        },
      });

      setPollingRef(initResult.referenceId);
      setCheckoutToken(initResult.checkoutToken);
      setStatusMsg(initResult.message);

      if (initResult.redirectUrl) {
        window.location.assign(initResult.redirectUrl);
        return;
      }

      for (let attempt = 0; attempt < 24; attempt++) {
        await new Promise((r) => setTimeout(r, 3000));
        const stRes = await checkMomoPaymentStatus({
          referenceId: initResult.referenceId,
          checkoutToken: initResult.checkoutToken,
          orderTrackingId: initResult.gatewayTrackingId || undefined,
        });

        if (stRes.status === 'SUCCESSFUL' && stRes.receipt) {
          const won = await claimTargetCrown(stRes.receipt);
          clearPendingMomoCheckout();
          setClaimedCrown(won);
          setStatusMsg(
            `Payment verified (TX ${stRes.receipt.transactionId})! You are now ${roleLabel} of the Week for 7 days!`
          );
          setPollingRef(null);
          return;
        }
        if (stRes.status === 'FAILED' || stRes.status === 'CANCELLED') {
          clearPendingMomoCheckout();
          setErrorMsg(
            stRes.reason || stRes.error || 'Payment was cancelled or declined on Mobile Money.'
          );
          setPollingRef(null);
          return;
        }
      }

      setStatusMsg('Still awaiting Mobile Money PIN approval. Tap Check Status if already paid.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach Mobile Money service.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    if (!pollingRef || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const pending = loadPendingMomoCheckout();
      const params = new URLSearchParams(window.location.search);
      const stRes = await checkMomoPaymentStatus({
        referenceId: pollingRef,
        checkoutToken: checkoutToken || pending?.checkoutToken,
        orderTrackingId: params.get('OrderTrackingId') || undefined,
      });

      if (stRes.error) {
        setErrorMsg(stRes.error);
        return;
      }
      if (stRes.status === 'SUCCESSFUL' && stRes.receipt) {
        const won = await claimTargetCrown(stRes.receipt);
        clearPendingMomoCheckout();
        setClaimedCrown(won);
        setStatusMsg(
          `Payment confirmed (TX ${stRes.receipt.transactionId})! Crown awarded for 7 days!`
        );
        setPollingRef(null);
      } else if (stRes.status === 'FAILED' || stRes.status === 'CANCELLED') {
        clearPendingMomoCheckout();
        setErrorMsg(stRes.reason || 'Payment failed or was cancelled.');
        setPollingRef(null);
      } else {
        setStatusMsg('Payment still pending — approve the prompt on your phone and retry.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to verify payment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#111B21] rounded-2xl border border-amber-500/35 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-5 py-4 bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 text-[#231702] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-full bg-white/30 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-[#231702]" />
            </span>
            <div className="min-w-0">
              <h3 className="font-bold text-base truncate">
                Wear the Crown — 5,000 UGX
              </h3>
              <p className="text-[11px] font-semibold opacity-90 truncate">
                {activeTarget.title || 'Choose Group or Chat'} · First to pay wins for 7 days
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Prom payment modal"
            className="p-1.5 rounded-full hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {claimedCrown ? (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/15 to-yellow-500/15 border border-amber-500/40 text-center space-y-2">
              <Crown className="w-10 h-10 text-amber-500 mx-auto animate-bounce" />
              <p className="text-base font-extrabold text-[#111B21] dark:text-white">
                {claimedCrown.role === 'queen' ? '👑 Prom Queen of the Week' : '👑 Prom King of the Week'}
              </p>
              <p className="text-xs text-[#54656F] dark:text-[#AEBAC1]">
                Your gold crown is now shining at the top of <strong>{activeTarget.title}</strong> and across the Chat List for 7 days!
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#231702] font-bold text-sm cursor-pointer mt-2"
              >
                Done
              </button>
            </div>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-[#F6F8FA] dark:bg-[#1B272E] border border-black/8 dark:border-white/10 text-xs text-[#54656F] dark:text-[#AEBAC1] space-y-1">
                <p className="font-bold text-[#111B21] dark:text-white">
                  No Voting. First to Pay 5,000 UGX Wins!
                </p>
                <p>
                  {activeTarget.chatType === 'group'
                    ? 'This group has 2 royal spots: 1 Prom King (Male) and 1 Prom Queen (Female). Each crown lasts 7 days.'
                    : 'In 1-on-1 chats, ONLY 1 crown exists: the first person to pay becomes Prom King or Prom Queen for 7 days.'}
                </p>
              </div>

              {selectableTargets && selectableTargets.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#111B21] dark:text-white">
                    Choose Group or Chat for Crown
                  </label>
                  <select
                    value={activeTarget.id}
                    onChange={(e) => setSelectedTargetId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] border border-black/10 dark:border-white/10 text-sm font-medium text-[#111B21] dark:text-white focus:outline-none focus:border-amber-500"
                  >
                    {selectableTargets.map((target) => (
                      <option key={target.id} value={target.id}>
                        {target.chatType === 'group' ? '👥 ' : '💬 '}
                        {target.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Select Role / Gender */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#111B21] dark:text-white">
                  Choose Your Crown Title
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={activeTarget.chatType === 'group' ? Boolean(resolvedKing) : Boolean(resolvedMonarch)}
                    onClick={() => setGender('male')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      gender === 'male'
                        ? 'border-amber-500 bg-amber-500/12 text-[#111B21] dark:text-white'
                        : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#182229]'
                    }`}
                  >
                    <p className="text-xs font-extrabold">👑 Prom King</p>
                    <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                      {activeTarget.chatType === 'group' && resolvedKing
                        ? `Taken by ${resolvedKing.winnerName}`
                        : activeTarget.chatType === 'direct' && resolvedMonarch
                          ? `Taken by ${resolvedMonarch.winnerName}`
                          : 'Male · 5,000 UGX'}
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={activeTarget.chatType === 'group' ? Boolean(resolvedQueen) : Boolean(resolvedMonarch)}
                    onClick={() => setGender('female')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      gender === 'female'
                        ? 'border-amber-500 bg-amber-500/12 text-[#111B21] dark:text-white'
                        : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#182229]'
                    }`}
                  >
                    <p className="text-xs font-extrabold">👑 Prom Queen</p>
                    <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                      {activeTarget.chatType === 'group' && resolvedQueen
                        ? `Taken by ${resolvedQueen.winnerName}`
                        : activeTarget.chatType === 'direct' && resolvedMonarch
                          ? `Taken by ${resolvedMonarch.winnerName}`
                          : 'Female · 5,000 UGX'}
                    </p>
                  </button>
                </div>
              </div>

              {/* Mobile Money Provider */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#111B21] dark:text-white">
                  Pay 5,000 UGX via Mobile Money
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setProvider('mtn')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      provider === 'mtn'
                        ? 'border-amber-500 bg-amber-400/20 text-amber-800 dark:text-amber-300'
                        : 'border-black/10 dark:border-white/10 text-[#54656F] dark:text-[#AEBAC1]'
                    }`}
                  >
                    MTN MoMo
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvider('airtel')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      provider === 'airtel'
                        ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'border-black/10 dark:border-white/10 text-[#54656F] dark:text-[#AEBAC1]'
                    }`}
                  >
                    Airtel Money
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1]">
                  Uganda Mobile Money Number
                </label>
                <div className="flex items-center gap-2 px-3 h-11 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] border border-black/10 dark:border-white/10">
                  <Smartphone className="w-4 h-4 text-[#00A884] shrink-0" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={provider === 'mtn' ? '0772 000 000' : '0701 000 000'}
                    className="flex-1 bg-transparent text-sm text-[#111B21] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              {!isCloudMode && onRequireSignIn && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                    Sign in required so your crown syncs live across devices.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequireSignIn();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-[#231702] text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              )}

              {statusMsg && (
                <div className="p-3 rounded-xl bg-[#EEF8F2] dark:bg-[#172C24] border border-[#00A884]/30 text-xs text-[#075E54] dark:text-[#25D366] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{statusMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting || isSlotBlocked}
                  onClick={() => void handlePayAndClaim()}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:brightness-95 text-[#231702] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : (
                    <>
                      <Crown className="w-4 h-4" />
                      <span>PAY 5,000 UGX</span>
                    </>
                  )}
                </button>
                {pollingRef && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCheckStatus()}
                    className="px-3.5 py-3 rounded-xl bg-[#00A884] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Check Status
                  </button>
                )}
              </div>

              <p className="text-[11px] text-center text-[#667781] dark:text-[#8696A0] flex items-center justify-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00A884]" />
                {gatewayConfigured === false
                  ? 'Merchant gateway keys needed · Crown awarded only after real payment'
                  : 'Real Mobile Money verification · Automatically expires after 7 days'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
