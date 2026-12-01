import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { onRequest } from 'firebase-functions/v2/https';

type PaymentGatewayId = 'pesapal' | 'flutterwave' | 'mtn_momo' | 'airtel_money';
type MoMoProvider = 'mtn' | 'airtel';
type PaymentTargetType = 'prom_crown' | 'mirex_gold' | 'tv_gift' | 'tv_boost';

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

const SIGNING_SECRET =
  process.env.PAYMENT_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const PESAPAL_IPN_CACHE = new Map<string, { ipnId: string; createdAt: number }>();

function getAdminApp() {
  if (getApps().length > 0) return getApp();
  return initializeApp();
}

async function verifyCaller(req: Request): Promise<DecodedIdToken | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) return null;
  try {
    return await getAuth(getAdminApp()).verifyIdToken(idToken);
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
      // ignore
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

function applyCors(req: Request, res: Response, next: NextFunction): void {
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

function getPesapalBaseUrl(): string {
  const env = (process.env.PESAPAL_ENV || 'sandbox').trim().toLowerCase();
  return env === 'live' || env === 'production'
    ? 'https://pay.pesapal.com/v3'
    : 'https://cybqa.pesapal.com/pesapalv3';
}

async function getPesapalToken(): Promise<string> {
  const key = process.env.PESAPAL_CONSUMER_KEY?.trim();
  const secret = process.env.PESAPAL_CONSUMER_SECRET?.trim();
  if (!key || !secret) throw new Error('Pesapal consumer credentials are not configured.');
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
  if (cached && Date.now() - cached.createdAt < 6 * 60 * 60 * 1000) return cached.ipnId;

  const regResp = await fetch(`${getPesapalBaseUrl()}/api/URLSetup/RegisterIPN`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: ipnUrl, ipn_notification_type: 'POST' }),
  });
  const regJson = (await regResp.json()) as { ipn_id?: string; message?: string };
  if (regResp.ok && regJson.ipn_id) {
    PESAPAL_IPN_CACHE.set(ipnUrl, { ipnId: regJson.ipn_id, createdAt: Date.now() });
    return regJson.ipn_id;
  }

  const listResp = await fetch(`${getPesapalBaseUrl()}/api/URLSetup/GetIpnList`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (listResp.ok) {
    const listJson = (await listResp.json()) as Array<{ ipn_id?: string }>;
    if (Array.isArray(listJson) && listJson[0]?.ipn_id) {
      PESAPAL_IPN_CACHE.set(ipnUrl, { ipnId: listJson[0].ipn_id, createdAt: Date.now() });
      return listJson[0].ipn_id;
    }
  }
  throw new Error(regJson.message || 'Unable to register Pesapal IPN URL.');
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
  if (!clientId || !clientSecret) throw new Error('Airtel Money credentials are not configured.');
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

const app = express();
app.use(applyCors);
app.use(express.json({ limit: '64kb' }));

function getConfigStatus() {
  const gateways = {
    pesapal: Boolean(
      process.env.PESAPAL_CONSUMER_KEY?.trim() && process.env.PESAPAL_CONSUMER_SECRET?.trim()
    ),
    flutterwave: Boolean(process.env.FLW_SECRET_KEY?.trim()),
    mtnMomo: Boolean(
      process.env.MOMO_SUBSCRIPTION_KEY?.trim() &&
        process.env.MOMO_API_USER?.trim() &&
        process.env.MOMO_API_KEY?.trim()
    ),
    airtelMoney: Boolean(
      process.env.AIRTEL_CLIENT_ID?.trim() && process.env.AIRTEL_CLIENT_SECRET?.trim()
    ),
  };
  return {
    configured:
      gateways.pesapal || gateways.flutterwave || gateways.mtnMomo || gateways.airtelMoney,
    gateways,
    supportedAmounts: [500, 5000, 10000] as const,
  };
}

app.get('/api/payments/momo/config', (_req, res) => {
  res.json(getConfigStatus());
});

app.post('/api/payments/momo/initiate', async (req, res) => {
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
    res.status(400).json({ error: 'Unsupported Mobile Money amount.' });
    return;
  }
  if (rawPhone.replace(/\D/g, '').length < 9) {
    res.status(400).json({ error: 'Enter a valid MTN or Airtel Uganda phone number.' });
    return;
  }

  const { e164NoPlus: normalizedPhone, localNine } = normalizeUgandaPhone(rawPhone);
  const txRef = `MIREX_PAY_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const cfg = getConfigStatus();
  const originHeader = String(req.headers.origin || process.env.APP_URL || 'https://netfly-33c03.web.app');
  const safeCallbackBase = isAllowedOrigin(originHeader) ? originHeader : 'https://netfly-33c03.web.app';
  const callbackUrlObj = new URL(safeCallbackBase);
  callbackUrlObj.searchParams.set('mirexPayRef', txRef);
  const safeCallbackUrl = callbackUrlObj.toString();

  const preferredGateway = body?.preferredGateway || 'auto';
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
        'Live Mobile Money merchant credentials are not configured on Firebase Functions yet.',
    });
    return;
  }

  let lastError = 'Payment initiation failed.';

  for (const gw of tryOrder) {
    if (gw === 'flutterwave') {
      try {
        const flwResp = await fetch(
          'https://api.flutterwave.com/v3/charges?type=mobile_money_uganda',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${process.env.FLW_SECRET_KEY?.trim()}`,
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
              meta: { uid: caller.uid, targetType, targetId, amountUgx: requestedAmount },
            }),
          }
        );
        const flwJson = (await flwResp.json()) as {
          status?: string;
          message?: string;
          data?: { id?: number | string; flw_ref?: string };
          meta?: { authorization?: { redirect?: string } };
        };
        if (flwResp.ok && flwJson.status === 'success') {
          const claims: SignedCheckoutClaims = {
            referenceId: txRef,
            gateway: 'flutterwave',
            provider,
            uid: caller.uid,
            amountUgx: requestedAmount,
            targetType,
            targetId,
            gatewayTrackingId: flwJson.data?.flw_ref || String(flwJson.data?.id || ''),
            exp: Date.now() + 2 * 60 * 60 * 1000,
          };
          res.json({
            referenceId: txRef,
            gateway: 'flutterwave',
            provider,
            status: 'PENDING',
            amountUgx: requestedAmount,
            redirectUrl: flwJson.meta?.authorization?.redirect || null,
            checkoutToken: signPayload(claims),
            message: `Approve the ${requestedAmount.toLocaleString()} UGX ${provider.toUpperCase()} Mobile Money prompt on ${normalizedPhone}.`,
          });
          return;
        }
        lastError = flwJson.message || 'Flutterwave rejected payment request.';
      } catch {
        lastError = 'Unable to connect to Flutterwave.';
      }
    }

    if (gw === 'pesapal') {
      try {
        const token = await getPesapalToken();
        const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
        const ipnUrl = `https://${host}/api/payments/pesapal/ipn`;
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
          redirect_url?: string;
          error?: { message?: string };
          message?: string;
        };
        if (orderResp.ok && orderJson.order_tracking_id && orderJson.redirect_url) {
          const claims: SignedCheckoutClaims = {
            referenceId: txRef,
            gateway: 'pesapal',
            provider,
            uid: caller.uid,
            amountUgx: requestedAmount,
            targetType,
            targetId,
            gatewayTrackingId: orderJson.order_tracking_id,
            exp: Date.now() + 2 * 60 * 60 * 1000,
          };
          res.json({
            referenceId: txRef,
            gateway: 'pesapal',
            provider,
            status: 'PENDING',
            amountUgx: requestedAmount,
            gatewayTrackingId: orderJson.order_tracking_id,
            redirectUrl: orderJson.redirect_url,
            checkoutToken: signPayload(claims),
            message: `Complete your ${requestedAmount.toLocaleString()} UGX ${provider.toUpperCase()} payment via Pesapal.`,
          });
          return;
        }
        lastError = orderJson.error?.message || orderJson.message || 'Pesapal rejected order.';
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Unable to reach Pesapal.';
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
        if (tokenResp.ok) {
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
            const claims: SignedCheckoutClaims = {
              referenceId: uuidRef,
              gateway: 'mtn_momo',
              provider: 'mtn',
              uid: caller.uid,
              amountUgx: requestedAmount,
              targetType,
              targetId,
              exp: Date.now() + 2 * 60 * 60 * 1000,
            };
            res.json({
              referenceId: uuidRef,
              gateway: 'mtn_momo',
              provider: 'mtn',
              status: 'PENDING',
              amountUgx: requestedAmount,
              checkoutToken: signPayload(claims),
              message: `MTN MoMo prompt sent to ${normalizedPhone} for ${requestedAmount.toLocaleString()} UGX.`,
            });
            return;
          }
        }
        lastError = 'MTN MoMo RequestToPay failed.';
      } catch {
        lastError = 'Unable to connect to MTN MoMo.';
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
            subscriber: { country: 'UG', currency: 'UGX', msisdn: localNine },
            transaction: {
              amount: requestedAmount,
              country: 'UG',
              currency: 'UGX',
              id: txRef,
            },
          }),
        });
        const airtelJson = (await airtelPayResp.json()) as {
          data?: { transaction?: { id?: string } };
          status?: { message?: string; success?: boolean };
        };
        if (airtelPayResp.ok && airtelJson.status?.success !== false) {
          const claims: SignedCheckoutClaims = {
            referenceId: txRef,
            gateway: 'airtel_money',
            provider: 'airtel',
            uid: caller.uid,
            amountUgx: requestedAmount,
            targetType,
            targetId,
            gatewayTrackingId: airtelJson.data?.transaction?.id || txRef,
            exp: Date.now() + 2 * 60 * 60 * 1000,
          };
          res.json({
            referenceId: txRef,
            gateway: 'airtel_money',
            provider: 'airtel',
            status: 'PENDING',
            amountUgx: requestedAmount,
            checkoutToken: signPayload(claims),
            message: `Airtel Money prompt sent to ${normalizedPhone} for ${requestedAmount.toLocaleString()} UGX.`,
          });
          return;
        }
        lastError = airtelJson.status?.message || 'Airtel Money rejected request.';
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Unable to reach Airtel Money.';
      }
    }
  }

  res.status(502).json({ error: lastError });
});

app.get('/api/payments/momo/status/:ref', async (req, res) => {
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
  const claims = checkoutTokenHeader
    ? verifySignedPayload<SignedCheckoutClaims>(checkoutTokenHeader)
    : null;

  if (claims && (claims.referenceId !== ref || claims.uid !== caller.uid || claims.exp < Date.now())) {
    res.status(403).json({ error: 'Checkout token is invalid or expired.' });
    return;
  }

  const expectedAmount = claims?.amountUgx ?? 0;
  const resolvedGateway: PaymentGatewayId | null =
    claims?.gateway ||
    (typeof req.query.orderTrackingId === 'string' && req.query.orderTrackingId.trim()
      ? 'pesapal'
      : null);
  const resolvedProvider: MoMoProvider = claims?.provider || 'mtn';
  const trackingId =
    claims?.gatewayTrackingId ||
    (typeof req.query.orderTrackingId === 'string' ? req.query.orderTrackingId.trim() : '');

  const respondVerified = (gw: PaymentGatewayId, txId: string, amountUgx: number) => {
    const verifiedAt = Date.now();
    res.json({
      referenceId: ref,
      transactionId: txId,
      gateway: gw,
      provider: resolvedProvider,
      status: 'SUCCESSFUL',
      amountUgx,
      verifiedAt,
      verificationToken: signPayload({
        referenceId: ref,
        transactionId: txId,
        gateway: gw,
        provider: resolvedProvider,
        uid: caller.uid,
        amountUgx,
        verifiedAt,
      }),
    });
  };

  if (resolvedGateway === 'pesapal' && process.env.PESAPAL_CONSUMER_KEY?.trim()) {
    try {
      const token = await getPesapalToken();
      const stResp = await fetch(
        `${getPesapalBaseUrl()}/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(trackingId)}`,
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
      );
      const stJson = (await stResp.json()) as {
        status_code?: number;
        payment_status_description?: string;
        amount?: number;
        currency?: string;
        confirmation_code?: string;
        merchant_reference?: string;
      };
      const desc = String(stJson.payment_status_description || '').toLowerCase();
      const paidAmount = Number(stJson.amount || 0);
      if (
        stResp.ok &&
        (stJson.status_code === 1 || desc === 'completed') &&
        (!stJson.merchant_reference || stJson.merchant_reference === ref) &&
        String(stJson.currency || '').toUpperCase() === 'UGX' &&
        (expectedAmount === 0 ? ALLOWED_MOMO_AMOUNTS_UGX.has(paidAmount) : paidAmount >= expectedAmount)
      ) {
        respondVerified('pesapal', String(stJson.confirmation_code || trackingId), paidAmount || expectedAmount);
        return;
      }
      if (stJson.status_code === 2 || desc === 'failed' || desc === 'reversed') {
        res.json({ referenceId: ref, status: 'FAILED', reason: 'Pesapal payment declined.' });
        return;
      }
      res.json({ referenceId: ref, status: 'PENDING' });
      return;
    } catch {
      res.status(502).json({ error: 'Unable to verify Pesapal status.' });
      return;
    }
  }

  if (
    process.env.FLW_SECRET_KEY?.trim() &&
    (resolvedGateway === 'flutterwave' || (!resolvedGateway && ref.startsWith('MIREX_PAY_')))
  ) {
    try {
      const verifyResp = await fetch(
        `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(ref)}`,
        { headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY.trim()}` } }
      );
      const verifyJson = (await verifyResp.json()) as {
        status?: string;
        data?: {
          id?: number | string;
          flw_ref?: string;
          status?: string;
          amount?: number;
          currency?: string;
          meta?: { uid?: string };
        };
      };
      const txStatus = String(verifyJson.data?.status || '').toLowerCase();
      const paidAmount = Number(verifyJson.data?.amount || 0);
      const ownerMatches = !verifyJson.data?.meta?.uid || verifyJson.data.meta.uid === caller.uid;
      if (
        verifyResp.ok &&
        verifyJson.status === 'success' &&
        txStatus === 'successful' &&
        ownerMatches &&
        String(verifyJson.data?.currency || '').toUpperCase() === 'UGX' &&
        (expectedAmount === 0 ? ALLOWED_MOMO_AMOUNTS_UGX.has(paidAmount) : paidAmount >= expectedAmount)
      ) {
        respondVerified(
          'flutterwave',
          String(verifyJson.data?.flw_ref || verifyJson.data?.id || ref),
          paidAmount || expectedAmount
        );
        return;
      }
      if (txStatus === 'failed' || txStatus === 'cancelled') {
        res.json({ referenceId: ref, status: 'FAILED', reason: 'Mobile Money payment declined.' });
        return;
      }
      res.json({ referenceId: ref, status: 'PENDING' });
      return;
    } catch {
      res.status(502).json({ error: 'Unable to verify Flutterwave transaction status.' });
      return;
    }
  }

  if (resolvedGateway === 'airtel_money' && process.env.AIRTEL_CLIENT_ID?.trim()) {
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
        data?: { transaction?: { id?: string; status?: string; airtel_money_id?: string } };
      };
      const code = String(stJson.data?.transaction?.status || '').toUpperCase();
      if (stResp.ok && code === 'TS') {
        respondVerified(
          'airtel_money',
          String(stJson.data?.transaction?.airtel_money_id || stJson.data?.transaction?.id || ref),
          expectedAmount || 5000
        );
        return;
      }
      if (code === 'TF') {
        res.json({ referenceId: ref, status: 'FAILED', reason: 'Airtel Money payment failed.' });
        return;
      }
      res.json({ referenceId: ref, status: 'PENDING' });
      return;
    } catch {
      res.status(502).json({ error: 'Unable to verify Airtel Money payment status.' });
      return;
    }
  }

  if (process.env.MOMO_SUBSCRIPTION_KEY?.trim() && (resolvedGateway === 'mtn_momo' || !resolvedGateway)) {
    const momoSubKey = process.env.MOMO_SUBSCRIPTION_KEY.trim();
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
      const { access_token } = (await tokenResp.json()) as { access_token?: string };
      const stResp = await fetch(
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
      const stJson = (await stResp.json()) as {
        status?: string;
        financialTransactionId?: string;
        reason?: string;
      };
      const st = String(stJson.status || '').toUpperCase();
      if (stResp.ok && st === 'SUCCESSFUL') {
        respondVerified('mtn_momo', String(stJson.financialTransactionId || ref), expectedAmount || 5000);
        return;
      }
      if (st === 'FAILED' || st === 'REJECTED' || st === 'TIMEOUT') {
        res.json({ referenceId: ref, status: 'FAILED', reason: stJson.reason || 'MTN MoMo failed.' });
        return;
      }
      res.json({ referenceId: ref, status: 'PENDING' });
      return;
    } catch {
      res.status(502).json({ error: 'Unable to query MTN MoMo status.' });
      return;
    }
  }

  res.status(503).json({
    code: 'GATEWAY_NOT_CONFIGURED',
    error: 'Payment gateway is not configured to verify transaction status.',
  });
});

app.all('/api/payments/pesapal/ipn', (req, res) => {
  res.json({
    orderNotificationType: String(req.query.OrderNotificationType || 'IPNCHANGE'),
    orderTrackingId: String(req.query.OrderTrackingId || ''),
    orderMerchantReference: String(req.query.OrderMerchantReference || ''),
    status: 200,
  });
});

export const momoApi = onRequest({ region: 'us-central1', cors: false }, app);
