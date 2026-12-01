import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

export type PaymentGatewayId = 'pesapal' | 'flutterwave' | 'mtn_momo' | 'airtel_money';
export type MoMoProvider = 'mtn' | 'airtel';
export type PaymentTargetType = 'prom_crown' | 'mirex_gold' | 'tv_gift' | 'tv_boost';
export type PaymentStatus = 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'CANCELLED';

export interface PendingPaymentRecord {
  referenceId: string;
  gateway: PaymentGatewayId;
  provider: MoMoProvider;
  uid: string;
  phone: string;
  amountUgx: number;
  targetType: PaymentTargetType;
  targetId: string;
  purpose: string;
  gatewayTrackingId?: string;
  status: PaymentStatus;
  transactionId?: string;
  verifiedAt?: number;
  consumed?: boolean;
  createdAt: number;
}

interface SignedCheckoutClaims {
  referenceId: string;
  gateway: PaymentGatewayId;
  provider: MoMoProvider;
  uid: string;
  amountUgx: number;
  targetType: PaymentTargetType;
  targetId: string;
  gatewayTrackingId?: string;
  exp: number;
}

const ALLOWED_MOMO_AMOUNTS_UGX = new Set([500, 5000, 10000]);
const ALLOWED_TARGET_TYPES = new Set<PaymentTargetType>([
  'prom_crown',
  'mirex_gold',
  'tv_gift',
  'tv_boost',
]);

// Runtime-ephemeral HMAC signing secret (process env if configured, otherwise random 256-bit key)
const SIGNING_SECRET =
  process.env.PAYMENT_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const PAYMENT_RECORDS = new Map<string, PendingPaymentRecord>();
const CONSUMED_REFS = new Set<string>();
const PESAPAL_IPN_CACHE = new Map<string, { ipnId: string; createdAt: number }>();

function loadFirebaseProjectId(): string {
  const envProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim();
  if (envProjectId) return envProjectId;

  try {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const cfgPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // fallback handled below
  }
  return 'netfly-33c03';
}

function getFirebaseAdminApp(): App {
  if (getApps().length > 0) return getApp();
  return initializeApp({ projectId: loadFirebaseProjectId() });
}

async function verifyCaller(req: Request): Promise<DecodedIdToken | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) return null;
  try {
    const adminApp = getFirebaseAdminApp();
    return await getAuth(adminApp).verifyIdToken(idToken);
  } catch {
    return null;
  }
}

function signPayload<T extends object>(payload: T): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T>(token: string): T | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      if (new URL(appUrl).origin === origin) return true;
    } catch {
      // ignore invalid APP_URL
    }
  }
  const extraOrigins = (process.env.PAYMENT_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extraOrigins.includes(origin)) return true;

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.netlify.app') ||
      host.endsWith('.run.app')
    );
  } catch {
    return false;
  }
}

function applyPaymentCors(req: Request, res: Response, next: NextFunction): void {
  const origin = String(req.headers.origin || '').trim();
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Mirex-Checkout-Token'
    );
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function sanitizeSafeRedirectUrl(rawUrl: unknown, req: Request): string {
  const fallbackOrigin = (() => {
    const reqOrigin = String(req.headers.origin || '').trim();
    if (reqOrigin && isAllowedOrigin(reqOrigin)) return reqOrigin;
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        return new URL(appUrl).origin;
      } catch {
        // ignore
      }
    }
    const host = String(req.headers.host || 'localhost:3000');
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    return `${proto}://${host}`;
  })();

  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        if (isAllowedOrigin(parsed.origin)) {
          return parsed.toString();
        }
      }
    } catch {
      // fall back safely
    }
  }
  return `${fallbackOrigin}/`;
}

function normalizeUgandaPhone(rawPhone: string): { e164NoPlus: string; localNine: string } {
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (digits.startsWith('256') && digits.length >= 12) {
    const nine = digits.slice(3, 12);
    return { e164NoPlus: `256${nine}`, localNine: nine };
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    const nine = digits.slice(1, 10);
    return { e164NoPlus: `256${nine}`, localNine: nine };
  }
  const nine = digits.slice(-9);
  return { e164NoPlus: `256${nine}`, localNine: nine };
}

function getGatewayConfigStatus() {
  const pesapalKey = process.env.PESAPAL_CONSUMER_KEY?.trim();
  const pesapalSecret = process.env.PESAPAL_CONSUMER_SECRET?.trim();
  const flwKey = process.env.FLW_SECRET_KEY?.trim();
  const momoSubKey = process.env.MOMO_SUBSCRIPTION_KEY?.trim();
  const momoUser = process.env.MOMO_API_USER?.trim();
  const momoApiKey = process.env.MOMO_API_KEY?.trim();
  const airtelClientId = process.env.AIRTEL_CLIENT_ID?.trim();
  const airtelClientSecret = process.env.AIRTEL_CLIENT_SECRET?.trim();

  const gateways = {
    pesapal: Boolean(pesapalKey && pesapalSecret),
    flutterwave: Boolean(flwKey),
    mtnMomo: Boolean(momoSubKey && momoUser && momoApiKey),
    airtelMoney: Boolean(airtelClientId && airtelClientSecret),
  };

  return {
    configured:
      gateways.pesapal || gateways.flutterwave || gateways.mtnMomo || gateways.airtelMoney,
    gateways,
    supportedAmounts: [500, 5000, 10000] as const,
  };
}

// ---- Gateway API Clients ----

function getPesapalBaseUrl(): string {
  const env = (process.env.PESAPAL_ENV || 'sandbox').trim().toLowerCase();
  return env === 'live' || env === 'production'
    ? 'https://pay.pesapal.com/v3'
    : 'https://cybqa.pesapal.com/pesapalv3';
}

async function getPesapalToken(): Promise<string> {
  const key = process.env.PESAPAL_CONSUMER_KEY?.trim();
  const secret = process.env.PESAPAL_CONSUMER_SECRET?.trim();
  if (!key || !secret) {
    throw new Error('Pesapal consumer credentials are not configured.');
  }
  const resp = await fetch(`${getPesapalBaseUrl()}/api/Auth/RequestToken`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ consumer_key: key, consumer_secret: secret }),
  });
  const json = (await resp.json()) as { token?: string; error?: { message?: string }; message?: string };
  if (!resp.ok || !json.token) {
    throw new Error(json.error?.message || json.message || 'Pesapal authentication failed.');
  }
  return json.token;
}

async function getOrRegisterPesapalIpnId(token: string, ipnUrl: string): Promise<string> {
  const explicitIpnId = process.env.PESAPAL_IPN_ID?.trim();
  if (explicitIpnId) return explicitIpnId;

  const cached = PESAPAL_IPN_CACHE.get(ipnUrl);
  if (cached && Date.now() - cached.createdAt < 6 * 60 * 60 * 1000) {
    return cached.ipnId;
  }

  const regResp = await fetch(`${getPesapalBaseUrl()}/api/URLSetup/RegisterIPN`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: ipnUrl, ipn_notification_type: 'POST' }),
  });
  const regJson = (await regResp.json()) as {
    ipn_id?: string;
    error?: { message?: string };
    message?: string;
  };
  if (regResp.ok && regJson.ipn_id) {
    PESAPAL_IPN_CACHE.set(ipnUrl, { ipnId: regJson.ipn_id, createdAt: Date.now() });
    return regJson.ipn_id;
  }

  // Fallback to existing registered IPN list if RegisterIPN failed (e.g. duplicate)
  const listResp = await fetch(`${getPesapalBaseUrl()}/api/URLSetup/GetIpnList`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (listResp.ok) {
    const listJson = (await listResp.json()) as Array<{ ipn_id?: string; url?: string }>;
    if (Array.isArray(listJson) && listJson[0]?.ipn_id) {
      PESAPAL_IPN_CACHE.set(ipnUrl, { ipnId: listJson[0].ipn_id, createdAt: Date.now() });
      return listJson[0].ipn_id;
    }
  }
  throw new Error(regJson.error?.message || regJson.message || 'Unable to register Pesapal IPN URL.');
}

function getAirtelBaseUrl(): string {
  const env = (process.env.AIRTEL_ENV || 'sandbox').trim().toLowerCase();
  return env === 'live' || env === 'production'
    ? 'https://openapi.airtel.africa'
    : 'https://openapiuat.airtel.africa';
}

async function getAirtelToken(): Promise<string> {
  const clientId = process.env.AIRTEL_CLIENT_ID?.trim();
  const clientSecret = process.env.AIRTEL_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Airtel Money credentials are not configured.');
  }
  const resp = await fetch(`${getAirtelBaseUrl()}/auth/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: '*/*' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    }),
  });
  const json = (await resp.json()) as { access_token?: string; error_description?: string };
  if (!resp.ok || !json.access_token) {
    throw new Error(json.error_description || 'Airtel Money authentication failed.');
  }
  return json.access_token;
}

function cleanupExpiredRecords() {
  const now = Date.now();
  if (PAYMENT_RECORDS.size <= 500) return;
  for (const [key, rec] of PAYMENT_RECORDS.entries()) {
    if (now - rec.createdAt > 24 * 60 * 60 * 1000) {
      PAYMENT_RECORDS.delete(key);
    }
  }
}

export function registerPaymentRoutes(app: Express): void {
  app.use('/api/payments', applyPaymentCors);
  app.use('/api/payments', express.json({ limit: '64kb' }));

  app.get('/api/payments/momo/config', (_req: Request, res: Response) => {
    res.json(getGatewayConfigStatus());
  });

  app.post('/api/payments/momo/initiate', async (req: Request, res: Response) => {
    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required. Please sign in before paying.' });
      return;
    }

    const body = req.body as {
      provider?: 'mtn' | 'airtel';
      preferredGateway?: 'auto' | 'pesapal' | 'flutterwave' | 'direct';
      phone?: string;
      displayName?: string;
      purpose?: string;
      amountUgx?: number;
      targetType?: PaymentTargetType;
      targetId?: string;
      callbackUrl?: string;
    };

    const provider: MoMoProvider = body?.provider === 'airtel' ? 'airtel' : 'mtn';
    const preferredGateway = body?.preferredGateway || 'auto';
    const rawPhone = typeof body?.phone === 'string' ? body.phone.replace(/[^\d+]/g, '') : '';
    const requestedAmount =
      typeof body?.amountUgx === 'number' && Number.isFinite(body.amountUgx)
        ? Math.round(body.amountUgx)
        : 5000;
    const targetType: PaymentTargetType = ALLOWED_TARGET_TYPES.has(
      body?.targetType as PaymentTargetType
    )
      ? (body.targetType as PaymentTargetType)
      : 'prom_crown';
    const targetId =
      typeof body?.targetId === 'string' && body.targetId.trim()
        ? body.targetId.trim().slice(0, 160)
        : targetType;
    const purposeLabel =
      typeof body?.purpose === 'string' && body.purpose.trim()
        ? body.purpose.trim().slice(0, 80)
        : 'Mirex Uganda Mobile Money';

    if (!ALLOWED_MOMO_AMOUNTS_UGX.has(requestedAmount)) {
      res.status(400).json({
        error: 'Unsupported Mobile Money amount. Allowed amounts: 500, 5,000, or 10,000 UGX.',
      });
      return;
    }
    if (rawPhone.replace(/\D/g, '').length < 9) {
      res.status(400).json({
        error: 'Enter a valid MTN or Airtel Uganda phone number (e.g. 077... or 070...).',
      });
      return;
    }

    cleanupExpiredRecords();

    const { e164NoPlus: normalizedPhone, localNine } = normalizeUgandaPhone(rawPhone);
    const txRef = `MIREX_PAY_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const cfg = getGatewayConfigStatus();
    const safeCallbackBase = sanitizeSafeRedirectUrl(body?.callbackUrl, req);
    const callbackUrlObj = new URL(safeCallbackBase);
    callbackUrlObj.searchParams.set('mirexPayRef', txRef);
    const safeCallbackUrl = callbackUrlObj.toString();

    const buildSuccessResponse = (params: {
      record: PendingPaymentRecord;
      redirectUrl?: string | null;
      message: string;
    }) => {
      PAYMENT_RECORDS.set(params.record.referenceId, params.record);
      const claims: SignedCheckoutClaims = {
        referenceId: params.record.referenceId,
        gateway: params.record.gateway,
        provider: params.record.provider,
        uid: caller.uid,
        amountUgx: params.record.amountUgx,
        targetType: params.record.targetType,
        targetId: params.record.targetId,
        gatewayTrackingId: params.record.gatewayTrackingId,
        exp: Date.now() + 2 * 60 * 60 * 1000,
      };
      const checkoutToken = signPayload(claims);
      res.json({
        referenceId: params.record.referenceId,
        gateway: params.record.gateway,
        provider: params.record.provider,
        status: 'PENDING',
        amountUgx: params.record.amountUgx,
        gatewayTrackingId: params.record.gatewayTrackingId || null,
        redirectUrl: params.redirectUrl || null,
        checkoutToken,
        message: params.message,
      });
    };

    const canDirectMtn = provider === 'mtn' && cfg.gateways.mtnMomo;
    const canDirectAirtel = provider === 'airtel' && cfg.gateways.airtelMoney;

    const tryOrder: PaymentGatewayId[] = (() => {
      if (preferredGateway === 'pesapal') return cfg.gateways.pesapal ? ['pesapal'] : [];
      if (preferredGateway === 'flutterwave') return cfg.gateways.flutterwave ? ['flutterwave'] : [];
      if (preferredGateway === 'direct') {
        if (canDirectMtn) return ['mtn_momo'];
        if (canDirectAirtel) return ['airtel_money'];
        return [];
      }
      // Auto mode: prioritize direct Telco push if matching provider keys exist, then Flutterwave, then Pesapal v3
      const order: PaymentGatewayId[] = [];
      if (canDirectMtn) order.push('mtn_momo');
      if (canDirectAirtel) order.push('airtel_money');
      if (cfg.gateways.flutterwave) order.push('flutterwave');
      if (cfg.gateways.pesapal) order.push('pesapal');
      return order;
    })();

    if (tryOrder.length === 0) {
      res.status(503).json({
        code: 'GATEWAY_NOT_CONFIGURED',
        error:
          'Live Mobile Money merchant credentials are not configured on this server yet. Add PESAPAL_CONSUMER_KEY + PESAPAL_CONSUMER_SECRET, FLW_SECRET_KEY, or MTN MoMo / Airtel Money API keys in Settings > Secrets.',
      });
      return;
    }

    let lastErrorMessage = 'Mobile Money gateway could not start payment.';

    for (const gw of tryOrder) {
      if (gw === 'flutterwave') {
        const flwKey = process.env.FLW_SECRET_KEY?.trim() || '';
        try {
          const flwResp = await fetch(
            'https://api.flutterwave.com/v3/charges?type=mobile_money_uganda',
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${flwKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                tx_ref: txRef,
                amount: String(requestedAmount),
                currency: 'UGX',
                network: provider === 'airtel' ? 'AIRTEL' : 'MTN',
                email: caller.email || `${caller.uid}@mirex.app`,
                phone_number: normalizedPhone,
                fullname: String(body?.displayName || caller.name || 'Mirex Member').slice(0, 80),
                redirect_url: safeCallbackUrl,
                meta: {
                  uid: caller.uid,
                  targetType,
                  targetId,
                  plan: purposeLabel,
                  amountUgx: requestedAmount,
                },
              }),
            }
          );
          const flwJson = (await flwResp.json()) as {
            status?: string;
            message?: string;
            data?: { id?: number | string; flw_ref?: string; status?: string };
            meta?: { authorization?: { redirect?: string; mode?: string } };
          };
          if (flwResp.ok && flwJson.status === 'success') {
            buildSuccessResponse({
              record: {
                referenceId: txRef,
                gateway: 'flutterwave',
                provider,
                uid: caller.uid,
                phone: normalizedPhone,
                amountUgx: requestedAmount,
                targetType,
                targetId,
                purpose: purposeLabel,
                gatewayTrackingId: flwJson.data?.flw_ref || String(flwJson.data?.id || ''),
                status: 'PENDING',
                createdAt: Date.now(),
              },
              redirectUrl: flwJson.meta?.authorization?.redirect || null,
              message: `Approve the ${requestedAmount.toLocaleString()} UGX ${provider.toUpperCase()} Mobile Money prompt on ${normalizedPhone}.`,
            });
            return;
          }
          lastErrorMessage = flwJson.message || 'Flutterwave rejected the Mobile Money request.';
        } catch {
          lastErrorMessage = 'Unable to reach Flutterwave Uganda Mobile Money gateway.';
        }
      }

      if (gw === 'pesapal') {
        try {
          const token = await getPesapalToken();
          const serverBase = (() => {
            const appUrl = process.env.APP_URL?.trim();
            if (appUrl) {
              try {
                return new URL(appUrl).origin;
              } catch {
                // ignore
              }
            }
            const host = String(req.headers.host || 'localhost:3000');
            const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
            return `${proto}://${host}`;
          })();
          const ipnUrl = `${serverBase}/api/payments/pesapal/ipn`;
          const ipnId = await getOrRegisterPesapalIpnId(token, ipnUrl);

          const orderResp = await fetch(`${getPesapalBaseUrl()}/api/Transactions/SubmitOrderRequest`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              id: txRef,
              currency: 'UGX',
              amount: requestedAmount,
              description: purposeLabel,
              callback_url: safeCallbackUrl,
              notification_id: ipnId,
              billing_address: {
                phone_number: normalizedPhone,
                email_address: caller.email || `${caller.uid}@mirex.app`,
                country_code: 'UG',
                first_name: String(body?.displayName || caller.name || 'Mirex').slice(0, 40),
                last_name: 'Member',
              },
            }),
          });
          const orderJson = (await orderResp.json()) as {
            order_tracking_id?: string;
            merchant_reference?: string;
            redirect_url?: string;
            error?: { message?: string };
            message?: string;
          };
          if (orderResp.ok && orderJson.order_tracking_id && orderJson.redirect_url) {
            buildSuccessResponse({
              record: {
                referenceId: txRef,
                gateway: 'pesapal',
                provider,
                uid: caller.uid,
                phone: normalizedPhone,
                amountUgx: requestedAmount,
                targetType,
                targetId,
                purpose: purposeLabel,
                gatewayTrackingId: orderJson.order_tracking_id,
                status: 'PENDING',
                createdAt: Date.now(),
              },
              redirectUrl: orderJson.redirect_url,
              message: `Complete your ${requestedAmount.toLocaleString()} UGX ${provider.toUpperCase()} payment via Pesapal checkout.`,
            });
            return;
          }
          lastErrorMessage =
            orderJson.error?.message || orderJson.message || 'Pesapal rejected the order request.';
        } catch (err) {
          lastErrorMessage =
            err instanceof Error ? err.message : 'Unable to reach Pesapal Uganda payment gateway.';
        }
      }

      if (gw === 'mtn_momo') {
        const momoSubKey = process.env.MOMO_SUBSCRIPTION_KEY?.trim() || '';
        const momoUser = process.env.MOMO_API_USER?.trim() || '';
        const momoApiKey = process.env.MOMO_API_KEY?.trim() || '';
        const momoEnv = (process.env.MOMO_ENV || 'sandbox').trim().toLowerCase();
        const momoBase =
          momoEnv === 'production' || momoEnv === 'live'
            ? 'https://proxy.momoapi.mtn.com'
            : 'https://sandbox.momodeveloper.mtn.com';
        try {
          const basicAuth = Buffer.from(`${momoUser}:${momoApiKey}`).toString('base64');
          const tokenResp = await fetch(`${momoBase}/collection/token/`, {
            method: 'POST',
            headers: {
              Authorization: `Basic ${basicAuth}`,
              'Ocp-Apim-Subscription-Key': momoSubKey,
            },
          });
          if (!tokenResp.ok) {
            lastErrorMessage = 'MTN MoMo authentication failed. Check MOMO_API_USER / MOMO_API_KEY.';
          } else {
            const { access_token } = (await tokenResp.json()) as { access_token?: string };
            const uuidRef = crypto.randomUUID();
            const payResp = await fetch(`${momoBase}/collection/v1_0/requesttopay`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${access_token}`,
                'X-Reference-Id': uuidRef,
                'X-Target-Environment':
                  momoEnv === 'production' || momoEnv === 'live' ? 'mtnuganda' : 'sandbox',
                'Ocp-Apim-Subscription-Key': momoSubKey,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                amount: String(requestedAmount),
                currency: momoEnv === 'production' || momoEnv === 'live' ? 'UGX' : 'EUR',
                externalId: txRef,
                payer: { partyIdType: 'MSISDN', partyId: normalizedPhone },
                payerMessage: purposeLabel.slice(0, 60),
                payeeNote: `${targetType}:${targetId}`.slice(0, 80),
              }),
            });
            if (payResp.status === 202 || payResp.ok) {
              buildSuccessResponse({
                record: {
                  referenceId: uuidRef,
                  gateway: 'mtn_momo',
                  provider: 'mtn',
                  uid: caller.uid,
                  phone: normalizedPhone,
                  amountUgx: requestedAmount,
                  targetType,
                  targetId,
                  purpose: purposeLabel,
                  status: 'PENDING',
                  createdAt: Date.now(),
                },
                redirectUrl: null,
                message: `MTN MoMo prompt sent to ${normalizedPhone} for ${requestedAmount.toLocaleString()} UGX. Enter your PIN to confirm.`,
              });
              return;
            }
            lastErrorMessage = `MTN MoMo RequestToPay failed (${payResp.status}).`;
          }
        } catch {
          lastErrorMessage = 'Unable to connect to MTN MoMo Collections API.';
        }
      }

      if (gw === 'airtel_money') {
        try {
          const accessToken = await getAirtelToken();
          const airtelPayResp = await fetch(`${getAirtelBaseUrl()}/merchant/v1/payments/`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: '*/*',
              'Content-Type': 'application/json',
              'X-Country': 'UG',
              'X-Currency': 'UGX',
            },
            body: JSON.stringify({
              reference: purposeLabel.slice(0, 32),
              subscriber: {
                country: 'UG',
                currency: 'UGX',
                msisdn: localNine,
              },
              transaction: {
                amount: requestedAmount,
                country: 'UG',
                currency: 'UGX',
                id: txRef,
              },
            }),
          });
          const airtelJson = (await airtelPayResp.json()) as {
            data?: { transaction?: { id?: string; status?: string } };
            status?: { code?: string; message?: string; success?: boolean };
          };
          if (airtelPayResp.ok && airtelJson.status?.success !== false) {
            buildSuccessResponse({
              record: {
                referenceId: txRef,
                gateway: 'airtel_money',
                provider: 'airtel',
                uid: caller.uid,
                phone: normalizedPhone,
                amountUgx: requestedAmount,
                targetType,
                targetId,
                purpose: purposeLabel,
                gatewayTrackingId: airtelJson.data?.transaction?.id || txRef,
                status: 'PENDING',
                createdAt: Date.now(),
              },
              redirectUrl: null,
              message: `Airtel Money prompt sent to ${normalizedPhone} for ${requestedAmount.toLocaleString()} UGX. Enter your PIN to confirm.`,
            });
            return;
          }
          lastErrorMessage =
            airtelJson.status?.message || 'Airtel Money rejected the payment request.';
        } catch (err) {
          lastErrorMessage =
            err instanceof Error ? err.message : 'Unable to connect to Airtel Money Open API.';
        }
      }
    }

    res.status(502).json({ error: lastErrorMessage });
  });

  app.get('/api/payments/momo/status/:ref', async (req: Request, res: Response) => {
    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required to verify payment status.' });
      return;
    }

    const ref = String(req.params.ref || '').trim();
    if (!ref || !/^[a-zA-Z0-9_-]{4,128}$/.test(ref)) {
      res.status(400).json({ error: 'Invalid payment reference.' });
      return;
    }

    const checkoutTokenHeader = String(
      req.headers['x-mirex-checkout-token'] || req.query.checkoutToken || ''
    ).trim();
    const tokenClaims = checkoutTokenHeader
      ? verifySignedPayload<SignedCheckoutClaims>(checkoutTokenHeader)
      : null;

    if (tokenClaims && (tokenClaims.referenceId !== ref || tokenClaims.uid !== caller.uid)) {
      res.status(403).json({ error: 'Checkout token does not match the signed-in user or reference.' });
      return;
    }

    const pending = PAYMENT_RECORDS.get(ref);
    if (pending && pending.uid !== caller.uid) {
      res.status(403).json({ error: 'You do not have permission to verify this payment.' });
      return;
    }

    if (CONSUMED_REFS.has(ref) || pending?.consumed) {
      res.status(409).json({
        code: 'ALREADY_CLAIMED',
        error: 'This payment reference has already been verified and claimed.',
      });
      return;
    }

    const expectedAmount = pending?.amountUgx ?? tokenClaims?.amountUgx ?? 0;
    const resolvedGateway: PaymentGatewayId | null =
      pending?.gateway ||
      tokenClaims?.gateway ||
      (typeof req.query.orderTrackingId === 'string' && req.query.orderTrackingId.trim()
        ? 'pesapal'
        : null);
    const resolvedProvider: MoMoProvider = pending?.provider || tokenClaims?.provider || 'mtn';
    const trackingId =
      pending?.gatewayTrackingId ||
      tokenClaims?.gatewayTrackingId ||
      (typeof req.query.orderTrackingId === 'string' ? req.query.orderTrackingId.trim() : '');

    const respondVerified = (
      gateway: PaymentGatewayId,
      transactionId: string,
      verifiedAmount: number
    ) => {
      const verifiedAt = Date.now();
      CONSUMED_REFS.add(ref);
      if (pending) {
        pending.status = 'SUCCESSFUL';
        pending.transactionId = transactionId;
        pending.verifiedAt = verifiedAt;
        pending.consumed = true;
      }
      const verificationToken = signPayload({
        referenceId: ref,
        transactionId,
        gateway,
        provider: resolvedProvider,
        uid: caller.uid,
        amountUgx: verifiedAmount,
        verifiedAt,
      });
      res.json({
        referenceId: ref,
        transactionId,
        gateway,
        provider: resolvedProvider,
        status: 'SUCCESSFUL',
        amountUgx: verifiedAmount,
        verifiedAt,
        verificationToken,
      });
    };

    // 1. Verify via Pesapal v3
    const pesapalKey = process.env.PESAPAL_CONSUMER_KEY?.trim();
    const pesapalSecret = process.env.PESAPAL_CONSUMER_SECRET?.trim();
    if ((resolvedGateway === 'pesapal' || (!resolvedGateway && trackingId)) && pesapalKey && pesapalSecret) {
      if (!trackingId) {
        res.status(400).json({ error: 'Missing Pesapal order tracking ID.' });
        return;
      }
      try {
        const token = await getPesapalToken();
        const stResp = await fetch(
          `${getPesapalBaseUrl()}/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(trackingId)}`,
          { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
        );
        const stJson = (await stResp.json()) as {
          payment_status_description?: string;
          status_code?: number;
          amount?: number;
          currency?: string;
          confirmation_code?: string;
          merchant_reference?: string;
          payment_method?: string;
          description?: string;
        };
        const desc = String(stJson.payment_status_description || '').trim().toLowerCase();
        const isCompleted = stJson.status_code === 1 || desc === 'completed';
        const paidAmount = Number(stJson.amount || 0);
        const paidCurrency = String(stJson.currency || '').toUpperCase();
        const merchantMatch =
          !stJson.merchant_reference || stJson.merchant_reference === ref;

        if (
          stResp.ok &&
          isCompleted &&
          merchantMatch &&
          paidCurrency === 'UGX' &&
          (expectedAmount === 0 ? ALLOWED_MOMO_AMOUNTS_UGX.has(paidAmount) : paidAmount >= expectedAmount)
        ) {
          const txId = String(stJson.confirmation_code || trackingId).slice(0, 128);
          respondVerified('pesapal', txId, paidAmount || expectedAmount);
          return;
        }
        if (stJson.status_code === 2 || desc === 'failed' || desc === 'reversed' || desc === 'invalid') {
          res.json({
            referenceId: ref,
            status: 'FAILED',
            reason: stJson.description || 'Pesapal payment was declined or reversed.',
          });
          return;
        }
        res.json({ referenceId: ref, status: 'PENDING' });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to verify Pesapal transaction status.' });
        return;
      }
    }

    // 2. Verify via Flutterwave
    const flwKey = process.env.FLW_SECRET_KEY?.trim();
    if (
      flwKey &&
      (resolvedGateway === 'flutterwave' ||
        (!resolvedGateway && (ref.startsWith('MIREX_PAY_') || ref.startsWith('MIREX_GOLD_'))))
    ) {
      try {
        const verifyResp = await fetch(
          `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(ref)}`,
          { headers: { Authorization: `Bearer ${flwKey}` } }
        );
        const verifyJson = (await verifyResp.json()) as {
          status?: string;
          data?: {
            id?: number | string;
            flw_ref?: string;
            status?: string;
            amount?: number;
            currency?: string;
            meta?: { uid?: string; amountUgx?: number };
            customer?: { email?: string };
          };
        };
        const txStatus = String(verifyJson.data?.status || '').toLowerCase();
        const paidAmount = Number(verifyJson.data?.amount || 0);
        const paidCurrency = String(verifyJson.data?.currency || '').toUpperCase();
        const ownerMatches =
          !verifyJson.data?.meta?.uid || verifyJson.data.meta.uid === caller.uid;

        if (
          verifyResp.ok &&
          verifyJson.status === 'success' &&
          txStatus === 'successful' &&
          ownerMatches &&
          paidCurrency === 'UGX' &&
          (expectedAmount === 0 ? ALLOWED_MOMO_AMOUNTS_UGX.has(paidAmount) : paidAmount >= expectedAmount)
        ) {
          const txId = String(verifyJson.data?.flw_ref || verifyJson.data?.id || ref).slice(0, 128);
          respondVerified('flutterwave', txId, paidAmount || expectedAmount);
          return;
        }
        if (txStatus === 'failed' || txStatus === 'cancelled') {
          res.json({
            referenceId: ref,
            status: 'FAILED',
            reason: 'Mobile Money payment was declined or cancelled.',
          });
          return;
        }
        res.json({ referenceId: ref, status: 'PENDING' });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to verify Flutterwave transaction status.' });
        return;
      }
    }

    // 3. Verify via Direct Airtel Money Open API
    const airtelId = process.env.AIRTEL_CLIENT_ID?.trim();
    const airtelSecret = process.env.AIRTEL_CLIENT_SECRET?.trim();
    if (resolvedGateway === 'airtel_money' && airtelId && airtelSecret) {
      try {
        const accessToken = await getAirtelToken();
        const stResp = await fetch(
          `${getAirtelBaseUrl()}/standard/v1/payments/${encodeURIComponent(ref)}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: '*/*',
              'X-Country': 'UG',
              'X-Currency': 'UGX',
            },
          }
        );
        const stJson = (await stResp.json()) as {
          data?: {
            transaction?: {
              id?: string;
              status?: string;
              airtel_money_id?: string;
              message?: string;
            };
          };
        };
        const tx = stJson.data?.transaction;
        const code = String(tx?.status || '').toUpperCase();
        if (stResp.ok && code === 'TS') {
          const txId = String(tx?.airtel_money_id || tx?.id || ref).slice(0, 128);
          respondVerified('airtel_money', txId, expectedAmount || 5000);
          return;
        }
        if (code === 'TF') {
          res.json({
            referenceId: ref,
            status: 'FAILED',
            reason: tx?.message || 'Airtel Money transaction failed.',
          });
          return;
        }
        res.json({ referenceId: ref, status: 'PENDING' });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to query Airtel Money payment status.' });
        return;
      }
    }

    // 4. Verify via Direct MTN MoMo Collections API
    const momoSubKey = process.env.MOMO_SUBSCRIPTION_KEY?.trim();
    const momoUser = process.env.MOMO_API_USER?.trim();
    const momoApiKey = process.env.MOMO_API_KEY?.trim();
    const momoEnv = (process.env.MOMO_ENV || 'sandbox').trim().toLowerCase();
    const momoBase =
      momoEnv === 'production' || momoEnv === 'live'
        ? 'https://proxy.momoapi.mtn.com'
        : 'https://sandbox.momodeveloper.mtn.com';

    if ((resolvedGateway === 'mtn_momo' || !resolvedGateway) && momoSubKey && momoUser && momoApiKey) {
      try {
        const basicAuth = Buffer.from(`${momoUser}:${momoApiKey}`).toString('base64');
        const tokenResp = await fetch(`${momoBase}/collection/token/`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Ocp-Apim-Subscription-Key': momoSubKey,
          },
        });
        const { access_token } = (await tokenResp.json()) as { access_token?: string };
        const statusResp = await fetch(
          `${momoBase}/collection/v1_0/requesttopay/${encodeURIComponent(ref)}`,
          {
            headers: {
              Authorization: `Bearer ${access_token}`,
              'X-Target-Environment':
                momoEnv === 'production' || momoEnv === 'live' ? 'mtnuganda' : 'sandbox',
              'Ocp-Apim-Subscription-Key': momoSubKey,
            },
          }
        );
        const statusJson = (await statusResp.json()) as {
          status?: string;
          financialTransactionId?: string;
          amount?: string;
          reason?: string;
        };
        const st = String(statusJson.status || '').toUpperCase();
        const paidAmount = Number(statusJson.amount || expectedAmount || 0);
        if (statusResp.ok && st === 'SUCCESSFUL' && (expectedAmount === 0 || paidAmount >= expectedAmount)) {
          const txId = String(statusJson.financialTransactionId || ref).slice(0, 128);
          respondVerified('mtn_momo', txId, expectedAmount || paidAmount);
          return;
        }
        if (st === 'FAILED' || st === 'REJECTED' || st === 'TIMEOUT') {
          res.json({
            referenceId: ref,
            status: 'FAILED',
            reason: statusJson.reason || 'MTN MoMo transaction was declined or timed out.',
          });
          return;
        }
        res.json({ referenceId: ref, status: 'PENDING' });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to query MTN MoMo payment status.' });
        return;
      }
    }

    res.status(503).json({
      code: 'GATEWAY_NOT_CONFIGURED',
      error: 'Payment gateway is not configured to verify transaction status.',
    });
  });

  // Pesapal v3 IPN Notification Endpoint (verifies directly with Pesapal API before updating)
  app.all('/api/payments/pesapal/ipn', async (req: Request, res: Response) => {
    const trackingId = String(
      (req.body as { OrderTrackingId?: string })?.OrderTrackingId ||
        req.query.OrderTrackingId ||
        ''
    ).trim();
    const merchantRef = String(
      (req.body as { OrderMerchantReference?: string })?.OrderMerchantReference ||
        req.query.OrderMerchantReference ||
        ''
    ).trim();
    const notificationType = String(
      (req.body as { OrderNotificationType?: string })?.OrderNotificationType ||
        req.query.OrderNotificationType ||
        'IPNCHANGE'
    ).trim();

    if (!trackingId || !merchantRef) {
      res.status(400).json({ error: 'Missing Pesapal IPN parameters.' });
      return;
    }

    try {
      const token = await getPesapalToken();
      const stResp = await fetch(
        `${getPesapalBaseUrl()}/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(trackingId)}`,
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
      );
      if (stResp.ok) {
        const stJson = (await stResp.json()) as {
          status_code?: number;
          payment_status_description?: string;
          confirmation_code?: string;
        };
        const pending = PAYMENT_RECORDS.get(merchantRef);
        if (pending && (stJson.status_code === 1 || String(stJson.payment_status_description).toLowerCase() === 'completed')) {
          pending.status = 'SUCCESSFUL';
          pending.transactionId = stJson.confirmation_code || trackingId;
          pending.verifiedAt = Date.now();
        }
      }
    } catch {
      // Non-fatal; client verification still re-queries Pesapal directly
    }

    res.json({
      orderNotificationType: notificationType,
      orderTrackingId: trackingId,
      orderMerchantReference: merchantRef,
      status: 200,
    });
  });
}
