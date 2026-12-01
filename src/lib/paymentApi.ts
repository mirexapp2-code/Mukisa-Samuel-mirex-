import { auth } from './firebase';

export type PaymentGatewayId = 'pesapal' | 'flutterwave' | 'mtn_momo' | 'airtel_money';
export type MoMoProvider = 'mtn' | 'airtel';
export type PaymentTargetType = 'prom_crown' | 'mirex_gold' | 'tv_gift' | 'tv_boost';

export interface GatewayConfigStatus {
  configured: boolean;
  gateways: {
    pesapal: boolean;
    flutterwave: boolean;
    mtnMomo: boolean;
    airtelMoney: boolean;
  };
  supportedAmounts: number[];
}

export interface VerifiedMomoPaymentReceipt {
  referenceId: string;
  transactionId: string;
  gateway: PaymentGatewayId;
  provider: MoMoProvider;
  amountUgx: number;
  verifiedAt: number;
  verificationToken?: string;
}

export interface InitiateMomoResult {
  referenceId: string;
  gateway: PaymentGatewayId;
  provider: MoMoProvider;
  status: 'PENDING';
  amountUgx: number;
  gatewayTrackingId?: string | null;
  redirectUrl?: string | null;
  checkoutToken: string;
  message: string;
}

export interface StoredPendingCheckout {
  referenceId: string;
  checkoutToken: string;
  gateway: PaymentGatewayId;
  provider: MoMoProvider;
  amountUgx: number;
  targetType: PaymentTargetType;
  targetId: string;
  meta?: Record<string, string>;
  createdAt: number;
}

const PENDING_CHECKOUT_KEY = 'mirex_pending_momo_v1';

function getPaymentApiBase(): string {
  const configured = String(import.meta.env.VITE_PAYMENT_API_BASE || '').trim();
  return configured ? configured.replace(/\/+$/, '') : '';
}

async function getCallerAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in first before completing a Mobile Money payment.');
  }
  const idToken = await currentUser.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
  };
}

export async function getMomoGatewayConfig(): Promise<GatewayConfigStatus> {
  const base = getPaymentApiBase();
  try {
    const resp = await fetch(`${base}/api/payments/momo/config`);
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !ct.includes('application/json')) {
      return {
        configured: false,
        gateways: { pesapal: false, flutterwave: false, mtnMomo: false, airtelMoney: false },
        supportedAmounts: [500, 5000, 10000],
      };
    }
    return (await resp.json()) as GatewayConfigStatus;
  } catch {
    return {
      configured: false,
      gateways: { pesapal: false, flutterwave: false, mtnMomo: false, airtelMoney: false },
      supportedAmounts: [500, 5000, 10000],
    };
  }
}

export async function initiateMomoPayment(params: {
  provider: MoMoProvider;
  preferredGateway?: 'auto' | 'pesapal' | 'flutterwave' | 'direct';
  phone: string;
  displayName: string;
  amountUgx: 500 | 5000 | 10000;
  targetType: PaymentTargetType;
  targetId: string;
  purpose: string;
  meta?: Record<string, string>;
}): Promise<InitiateMomoResult> {
  const base = getPaymentApiBase();
  const authHeaders = await getCallerAuthHeaders();
  const callbackUrl = `${window.location.origin}${window.location.pathname}`;

  const resp = await fetch(`${base}/api/payments/momo/initiate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      provider: params.provider,
      preferredGateway: params.preferredGateway || 'auto',
      phone: params.phone,
      displayName: params.displayName,
      amountUgx: params.amountUgx,
      targetType: params.targetType,
      targetId: params.targetId,
      purpose: params.purpose,
      callbackUrl,
    }),
  });

  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error(
      'Mobile Money backend is unreachable on this static host. Deploy Firebase Cloud Functions (momoApi) and set VITE_PAYMENT_API_BASE.'
    );
  }

  const json = (await resp.json()) as Partial<InitiateMomoResult> & { error?: string };
  if (!resp.ok || !json.referenceId || !json.checkoutToken) {
    throw new Error(json.error || 'Could not initiate Mobile Money payment.');
  }

  const result: InitiateMomoResult = {
    referenceId: json.referenceId,
    gateway: json.gateway || 'flutterwave',
    provider: json.provider || params.provider,
    status: 'PENDING',
    amountUgx: json.amountUgx || params.amountUgx,
    gatewayTrackingId: json.gatewayTrackingId || null,
    redirectUrl: json.redirectUrl || null,
    checkoutToken: json.checkoutToken,
    message:
      json.message ||
      `Approve the ${params.amountUgx.toLocaleString()} UGX ${params.provider.toUpperCase()} prompt on your phone.`,
  };

  savePendingMomoCheckout({
    referenceId: result.referenceId,
    checkoutToken: result.checkoutToken,
    gateway: result.gateway,
    provider: result.provider,
    amountUgx: result.amountUgx,
    targetType: params.targetType,
    targetId: params.targetId,
    meta: params.meta,
    createdAt: Date.now(),
  });

  return result;
}

export async function checkMomoPaymentStatus(params: {
  referenceId: string;
  checkoutToken?: string;
  orderTrackingId?: string;
}): Promise<{
  status: 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'CANCELLED';
  receipt?: VerifiedMomoPaymentReceipt;
  reason?: string;
  error?: string;
}> {
  const base = getPaymentApiBase();
  const authHeaders = await getCallerAuthHeaders();
  const query = new URLSearchParams();
  if (params.orderTrackingId) query.set('orderTrackingId', params.orderTrackingId);
  const qs = query.toString();

  const headers: Record<string, string> = { ...authHeaders };
  if (params.checkoutToken) {
    headers['X-Mirex-Checkout-Token'] = params.checkoutToken;
  }

  const resp = await fetch(
    `${base}/api/payments/momo/status/${encodeURIComponent(params.referenceId)}${qs ? `?${qs}` : ''}`,
    { headers }
  );

  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return {
      status: 'PENDING',
      error: 'Mobile Money verification server unavailable on this host.',
    };
  }

  const json = (await resp.json()) as {
    status?: string;
    referenceId?: string;
    transactionId?: string;
    gateway?: PaymentGatewayId;
    provider?: MoMoProvider;
    amountUgx?: number;
    verifiedAt?: number;
    verificationToken?: string;
    reason?: string;
    error?: string;
  };

  if (!resp.ok) {
    return {
      status: 'FAILED',
      error: json.error || 'Failed to verify Mobile Money payment.',
    };
  }

  const st = String(json.status || 'PENDING').toUpperCase();
  if (st === 'SUCCESSFUL') {
    const receipt: VerifiedMomoPaymentReceipt = {
      referenceId: json.referenceId || params.referenceId,
      transactionId: json.transactionId || params.referenceId,
      gateway: json.gateway || 'flutterwave',
      provider: json.provider || 'mtn',
      amountUgx: Number(json.amountUgx || 5000),
      verifiedAt: Number(json.verifiedAt || Date.now()),
      verificationToken: json.verificationToken,
    };
    return { status: 'SUCCESSFUL', receipt };
  }

  if (st === 'FAILED' || st === 'CANCELLED') {
    return {
      status: st as 'FAILED' | 'CANCELLED',
      reason: json.reason || 'Payment was declined or cancelled.',
    };
  }

  return { status: 'PENDING' };
}

export function savePendingMomoCheckout(item: StoredPendingCheckout): void {
  try {
    sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(item));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPendingMomoCheckout(): StoredPendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPendingCheckout;
    if (!parsed || !parsed.referenceId || Date.now() - Number(parsed.createdAt || 0) > 2 * 60 * 60 * 1000) {
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingMomoCheckout(): void {
  try {
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
  } catch {
    // ignore
  }
}
