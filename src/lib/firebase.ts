import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import { doc, getDocFromServer, getFirestore, Timestamp } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyBkDXdjCyHd1GMIyjsrmAYAi0vf3faznsg",
  authDomain: "netfly-33c03.firebaseapp.com",
  projectId: "netfly-33c03",
  storageBucket: "netfly-33c03.firebasestorage.app",
  messagingSenderId: "778479302209",
  appId: "1:778479302209:web:4c379a9cea70367a2938c0",
  measurementId: "G-4PEKL6XKV7"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = '';
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;

const configuredRtdbUrl =
  (firebaseConfig as { databaseURL?: string }).databaseURL ||
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  '';

export const rtdbUrl = configuredRtdbUrl.trim();

let rtdbInstance: Database | null = null;
if (rtdbUrl) {
  try {
    rtdbInstance = getDatabase(app, rtdbUrl);
  } catch (err) {
    console.warn('Realtime Database initialization skipped:', err);
  }
}
export const rtdb = rtdbInstance;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function sha256Hex(raw: string): Promise<string> {
  const normalized = raw.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizePhone(raw: string): string {
  let cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  return cleaned;
}

export function buildPhoneLookupCandidates(raw: string): string[] {
  const norm = normalizePhone(raw);
  const digits = norm.replace(/\D/g, '');
  if (digits.length < 6) return [];

  const candidates = new Set<string>();
  candidates.add(norm);
  candidates.add(digits);
  const noLeadingZero = digits.replace(/^0+/, '');
  if (noLeadingZero.length >= 7) {
    candidates.add(`nozero:${noLeadingZero}`);
  }
  if (digits.length >= 9) {
    candidates.add(`tel9:${digits.slice(-9)}`);
  }
  if (digits.length >= 10) {
    candidates.add(`tel10:${digits.slice(-10)}`);
  }
  return Array.from(candidates);
}

