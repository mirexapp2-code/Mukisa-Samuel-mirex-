export const MIREX_GUEST_USER_KEY = 'mirex_guest_user';

export interface MirexGuestUser {
  uid: string;
  displayName: string;
  isGuest: true;
  createdAt: number;
}

export function getStoredGuestUser(): MirexGuestUser | null {
  try {
    const raw = localStorage.getItem(MIREX_GUEST_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MirexGuestUser>;
    if (
      parsed &&
      typeof parsed.uid === 'string' &&
      parsed.uid.trim().length > 0 &&
      typeof parsed.displayName === 'string' &&
      parsed.displayName.trim().length > 0
    ) {
      return {
        uid: parsed.uid.trim(),
        displayName: parsed.displayName.trim(),
        isGuest: true,
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      };
    }
  } catch {
    // Ignore localStorage parse/access errors
  }
  return null;
}

export function getOrCreateGuestUser(): MirexGuestUser {
  const existing = getStoredGuestUser();
  if (existing) return existing;

  const num = Math.floor(1000 + Math.random() * 9000);
  const rand = Math.random().toString(36).slice(2, 8);
  const guest: MirexGuestUser = {
    uid: `guest_${num}_${rand}`,
    displayName: `Guest_${num}`,
    isGuest: true,
    createdAt: Date.now(),
  };

  try {
    localStorage.setItem(MIREX_GUEST_USER_KEY, JSON.stringify(guest));
  } catch {
    // Ignore storage quota/privacy errors
  }

  return guest;
}

export function updateStoredGuestDisplayName(displayName: string): void {
  const existing = getStoredGuestUser();
  if (!existing) return;
  const trimmed = displayName.trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(
      MIREX_GUEST_USER_KEY,
      JSON.stringify({ ...existing, displayName: trimmed })
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredGuestUser(): void {
  try {
    localStorage.removeItem(MIREX_GUEST_USER_KEY);
  } catch {
    // Ignore storage errors
  }
}
