import type { PrivacyLevel, UserPublic } from '../types/mirex';

export async function compressImageFile(
  file: File,
  maxDim = 960,
  maxBytes = 240000
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.82;
  let result = canvas.toDataURL('image/jpeg', quality);
  while (result.length > maxBytes && quality > 0.35) {
    quality -= 0.12;
    result = canvas.toDataURL('image/jpeg', quality);
  }
  return result;
}

export interface ParsedVCardContact {
  name: string;
  phone: string;
  email: string;
}

export function parseVCardFile(content: string): ParsedVCardContact[] {
  const blocks = content.split(/BEGIN:VCARD/i).slice(1);
  const results: ParsedVCardContact[] = [];

  for (const block of blocks) {
    const unfolded = block.replace(/\r?\n[ \t]/g, '');
    const lines = unfolded.split(/\r?\n/);
    let name = '';
    const phones: string[] = [];
    let email = '';

    for (const line of lines) {
      const upper = line.toUpperCase();
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const val = line.substring(colonIdx + 1).replace(/\\,/g, ',').trim();
      if (!val) continue;

      if (upper.startsWith('FN:') || upper.startsWith('FN;')) {
        name = val;
      } else if (!name && (upper.startsWith('N:') || upper.startsWith('N;'))) {
        const parts = val
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean);
        name = parts.reverse().join(' ');
      } else if (upper.startsWith('TEL')) {
        if (!phones.includes(val)) phones.push(val);
      } else if (!email && upper.startsWith('EMAIL')) {
        email = val;
      }
    }

    const primaryPhone = phones[0] || '';
    if (name || primaryPhone || email) {
      results.push({
        name: name || primaryPhone || email,
        phone: primaryPhone,
        email,
      });
    }
  }
  return results;
}

export function parsePhoneNumberLines(content: string): ParsedVCardContact[] {
  const chunks = content
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter(Boolean);

  const results: ParsedVCardContact[] = [];
  const phoneRegex = /(\+?\d[\d\s\-().]{5,}\d)/;

  for (const chunk of chunks) {
    const match = chunk.match(phoneRegex);
    if (!match) continue;
    const phone = match[1].trim();
    const withoutPhone = chunk
      .replace(match[0], ' ')
      .replace(/[:,|-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    results.push({
      name: withoutPhone || phone,
      phone,
      email: '',
    });
  }

  return results;
}

export function parseCsvContactsFile(content: string): ParsedVCardContact[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitRow = (row: string) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.findIndex((h) => h === 'name' || h.includes('first name') || h.includes('given name'));
  const lastIdx = headers.findIndex((h) => h.includes('last name') || h.includes('family name'));
  const phoneIdx = headers.findIndex((h) => h.includes('phone') || h.includes('mobile') || h.includes('tel'));
  const emailIdx = headers.findIndex((h) => h.includes('e-mail') || h.includes('email'));

  const results: ParsedVCardContact[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    const first = nameIdx >= 0 ? cols[nameIdx] || '' : '';
    const last = lastIdx >= 0 ? cols[lastIdx] || '' : '';
    const name = `${first} ${last}`.trim();
    const phone = phoneIdx >= 0 ? cols[phoneIdx] || '' : '';
    const email = emailIdx >= 0 ? cols[emailIdx] || '' : '';
    if (name || phone || email) {
      results.push({
        name: name || phone || email,
        phone,
        email,
      });
    }
  }
  return results;
}

export function formatChatTime(epochMs: number): string {
  if (!epochMs) return '';
  const date = new Date(epochMs);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatMessageTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeStatusTime(epochMs: number): string {
  if (!epochMs) return '';
  const diffMin = Math.floor((Date.now() - epochMs) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const date = new Date(epochMs);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return 'Yesterday';
}

export function formatCallDate(epochMs: number): string {
  if (!epochMs) return '';
  const date = new Date(epochMs);
  const monthDay = date.toLocaleDateString([], { month: 'long', day: 'numeric' });
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${monthDay}, ${time}`;
}

export function isProfileOnline(
  profile: Pick<UserPublic, 'uid' | 'isOnline' | 'lastSeen'> | undefined
): boolean {
  if (!profile?.isOnline) return false;
  if (profile.uid.startsWith('demo_')) return true;
  if (!profile.lastSeen) return true;
  return Date.now() - profile.lastSeen < 80_000;
}

export function formatLastSeen(epochMs: number, isOnline: boolean): string {
  if (isOnline && (!epochMs || Date.now() - epochMs < 80_000)) return 'online';
  if (!epochMs) return 'last seen recently';
  const diffMin = Math.floor((Date.now() - epochMs) / 60000);
  if (diffMin < 1) return 'last seen just now';
  if (diffMin < 60) return `last seen ${diffMin}m ago`;
  const date = new Date(epochMs);
  return `last seen ${formatChatTime(epochMs)} at ${date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function formatCallDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_TONES = [
  'bg-[#E67E22] text-white',
  'bg-[#1DAA61] text-white',
  'bg-[#075E54] text-white',
  'bg-[#7C4DFF] text-white',
  'bg-[#027EB5] text-white',
  'bg-[#B84A62] text-white',
];

export function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function canViewByPrivacy(
  level: PrivacyLevel | undefined,
  isSelf: boolean,
  isContact: boolean
): boolean {
  if (isSelf) return true;
  if (!level || level === 'everyone') return true;
  if (level === 'contacts') return isContact;
  return false;
}

export function resolveVisiblePhoto(
  profile: Partial<UserPublic> | undefined,
  isSelf: boolean,
  isContact: boolean
): string {
  if (!profile?.photoUrl) return '';
  return canViewByPrivacy(profile.photoPrivacy, isSelf, isContact)
    ? profile.photoUrl
    : '';
}

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockListenersAttached = false;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockAudioContext(): void {
  if (typeof window === 'undefined' || audioUnlockListenersAttached) return;
  audioUnlockListenersAttached = true;

  const unlock = () => {
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      if (ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
        window.removeEventListener('touchstart', unlock);
      }
    } catch {
      // Ignore AudioContext unlock restrictions
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
}

function scheduleSoftTone(
  ctx: AudioContext,
  kind: 'ring' | 'send' | 'receive' | 'end'
): void {
  const now = ctx.currentTime + 0.01;

  if (kind === 'receive') {
    // WhatsApp-style clean two-note incoming message chime (E5 -> B5)
    const playChimeNote = (
      freq: number,
      startOffset: number,
      duration: number,
      peakGain: number
    ) => {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const overtoneGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, now + startOffset);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      overtoneGain.gain.setValueAtTime(0.0001, now + startOffset);
      overtoneGain.gain.exponentialRampToValueAtTime(peakGain * 0.2, now + startOffset + 0.012);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration * 0.7);

      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + startOffset);
      overtone.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
      overtone.stop(now + startOffset + duration + 0.02);
    };

    playChimeNote(659.25, 0, 0.14, 0.12);
    playChimeNote(987.77, 0.095, 0.22, 0.14);
    return;
  }

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (kind === 'ring') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.14);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.start(now);
    osc.stop(now + 0.36);
  } else if (kind === 'send') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, now);
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.start(now);
    osc.stop(now + 0.09);
  } else {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.2);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.start(now);
    osc.stop(now + 0.23);
  }
}

export function playSoftTone(kind: 'ring' | 'send' | 'receive' | 'end'): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          scheduleSoftTone(ctx, kind);
        })
        .catch(() => {});
      return;
    }
    scheduleSoftTone(ctx, kind);
  } catch {
    // Ignore audio context restrictions
  }
}

function scheduleGoalCelebration(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.02;

  // Dynamics compressor + high master gain so the goal sound is loud, rich, and distortion-free
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, now);
  compressor.knee.setValueAtTime(12, now);
  compressor.ratio.setValueAtTime(6, now);
  compressor.attack.setValueAtTime(0.003, now);
  compressor.release.setValueAtTime(0.2, now);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.85, now);
  master.connect(compressor);
  compressor.connect(ctx.destination);

  // 1. Stadium Goal Horn / Brass Blast chord (F4 + C5 + F5)
  const hornFreqs = [349.23, 523.25, 698.46];
  hornFreqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = idx === 1 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.detune.setValueAtTime(idx === 0 ? -6 : idx === 2 ? 6 : 0, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(3800, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.68);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.04);
    g.gain.setValueAtTime(0.26, now + 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    osc.connect(filter);
    filter.connect(g);
    g.connect(master);

    osc.start(now);
    osc.stop(now + 0.75);
  });

  // 2. High-energy ascending stadium fanfare chime (C5 -> E5 -> G5 -> C6 -> E6)
  const fanfare = [
    { f: 523.25, t: 0.12, d: 0.16, peak: 0.34 },
    { f: 659.25, t: 0.24, d: 0.16, peak: 0.36 },
    { f: 783.99, t: 0.36, d: 0.18, peak: 0.40 },
    { f: 1046.5, t: 0.50, d: 0.42, peak: 0.48 },
    { f: 1318.51, t: 0.66, d: 0.55, peak: 0.44 },
  ];

  fanfare.forEach(({ f, t, d, peak }) => {
    const osc = ctx.createOscillator();
    const shimmer = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + t);

    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(f * 2, now + t);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.28, now + t);

    g.gain.setValueAtTime(0.0001, now + t);
    g.gain.exponentialRampToValueAtTime(peak, now + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + t + d);

    osc.connect(g);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(g);
    g.connect(master);

    osc.start(now + t);
    shimmer.start(now + t);
    osc.stop(now + t + d + 0.03);
    shimmer.stop(now + t + d + 0.03);
  });

  // 3. Stadium crowd roar swell (filtered noise)
  try {
    const durationSec = 1.35;
    const bufferSize = Math.floor(ctx.sampleRate * durationSec);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.Q.setValueAtTime(1.1, now);
    bandpass.frequency.setValueAtTime(650, now);
    bandpass.frequency.exponentialRampToValueAtTime(2200, now + 0.45);
    bandpass.frequency.exponentialRampToValueAtTime(850, now + durationSec);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.32, now + 0.18);
    noiseGain.gain.setValueAtTime(0.28, now + 0.65);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    noise.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(master);

    noise.start(now);
    noise.stop(now + durationSec + 0.02);
  } catch {
    // Ignore buffer errors
  }
}

export function playGoalCelebrationSound(): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          scheduleGoalCelebration(ctx);
        })
        .catch(() => {});
      return;
    }
    scheduleGoalCelebration(ctx);
  } catch {
    // Ignore audio context restrictions
  }
}

function scheduleKickoffWhistle(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.02;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.55, now);
  master.connect(ctx.destination);

  const blasts = [
    { start: 0, dur: 0.22 },
    { start: 0.28, dur: 0.42 },
  ];

  blasts.forEach(({ start, dur }) => {
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2780, now + start);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(36, now + start);
    lfoGain.gain.setValueAtTime(140, now + start);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.exponentialRampToValueAtTime(0.45, now + start + 0.02);
    g.gain.setValueAtTime(0.42, now + start + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

    osc.connect(g);
    g.connect(master);

    osc.start(now + start);
    lfo.start(now + start);
    osc.stop(now + start + dur + 0.02);
    lfo.stop(now + start + dur + 0.02);
  });
}

export function playKickoffWhistleSound(): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          scheduleKickoffWhistle(ctx);
        })
        .catch(() => {});
      return;
    }
    scheduleKickoffWhistle(ctx);
  } catch {
    // Ignore audio context restrictions
  }
}

let activeCallLoopInterval: number | null = null;
let activeCallAudioEl: HTMLAudioElement | null = null;
let activeCallVibrateInterval: number | null = null;

function playRingbackPulse(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.02;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gain = ctx.createGain();
  osc1.type = 'sine';
  osc2.type = 'sine';
  osc1.frequency.setValueAtTime(440, now);
  osc2.frequency.setValueAtTime(480, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.085, now + 0.04);
  gain.gain.setValueAtTime(0.085, now + 1.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.18);
  osc1.connect(gain);
  osc2.connect(gain);
  gain.connect(ctx.destination);
  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + 1.2);
  osc2.stop(now + 1.2);
}

function playIncomingRingPulse(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.02;
  const notes = [
    { f: 659.25, t: 0, d: 0.14 },
    { f: 880, t: 0.14, d: 0.14 },
    { f: 987.77, t: 0.28, d: 0.18 },
    { f: 1318.5, t: 0.48, d: 0.28 },
    { f: 987.77, t: 0.8, d: 0.16 },
    { f: 1318.5, t: 0.98, d: 0.34 },
  ];
  notes.forEach(({ f, t, d }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + t);
    gain.gain.setValueAtTime(0.0001, now + t);
    gain.gain.exponentialRampToValueAtTime(0.14, now + t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + t + d);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + t);
    osc.stop(now + t + d + 0.02);
  });
}

export function stopLoopingCallTone(): void {
  if (typeof window === 'undefined') return;
  if (activeCallLoopInterval !== null) {
    window.clearInterval(activeCallLoopInterval);
    activeCallLoopInterval = null;
  }
  if (activeCallVibrateInterval !== null) {
    window.clearInterval(activeCallVibrateInterval);
    activeCallVibrateInterval = null;
  }
  if (activeCallAudioEl) {
    try {
      activeCallAudioEl.pause();
      activeCallAudioEl.currentTime = 0;
    } catch {
      // Ignore audio element stop issues
    }
    activeCallAudioEl = null;
  }
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(0);
    }
  } catch {
    // Ignore vibration errors
  }
}

export function startLoopingCallTone(mode: 'ringback' | 'incoming'): void {
  if (typeof window === 'undefined') return;
  stopLoopingCallTone();

  const firePulse = () => {
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) return;
      const exec = () => {
        if (mode === 'ringback') {
          playRingbackPulse(ctx);
        } else {
          playIncomingRingPulse(ctx);
        }
      };
      if (ctx.state === 'suspended') {
        void ctx.resume().then(exec).catch(() => {});
      } else {
        exec();
      }
    } catch {
      // Ignore AudioContext issues
    }
  };

  // Start looping audio cadence immediately so calls are never silent
  firePulse();
  activeCallLoopInterval = window.setInterval(
    firePulse,
    mode === 'ringback' ? 3000 : 2100
  );

  // Vibrate on incoming calls where supported
  if (mode === 'incoming' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    const triggerVib = () => {
      try {
        navigator.vibrate([450, 220, 450, 900]);
      } catch {
        // Ignore vibrate restrictions
      }
    };
    triggerVib();
    activeCallVibrateInterval = window.setInterval(triggerVib, 2100);
  }
}

export function dispatchCallAudioState(active: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('mirex-call-audio-state', { detail: { active } }));
}

export function dispatchVoiceAudioState(playing: boolean, voiceId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('mirex-voice-audio-state', { detail: { playing, voiceId } })
  );
}

export function showIncomingMessageBrowserNotification(params: {
  title: string;
  body: string;
  tag?: string;
}): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (!document.hidden && document.hasFocus() && !params.tag) return;

    const notif = new Notification(params.title, {
      body: params.body,
      tag: params.tag || 'mirex-incoming-message',
    });
    window.setTimeout(() => {
      try {
        notif.close();
      } catch {
        // Ignore close error
      }
    }, 6000);
  } catch {
    // Ignore browser notification restrictions
  }
}

export function showIncomingCallNotification(params: {
  callId: string;
  hostName: string;
  type: 'audio' | 'video';
}): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') {
      void Notification.requestPermission();
      return;
    }

    const title = `Incoming ${params.type === 'video' ? 'Video' : 'Voice'} Call`;
    const body = `${params.hostName} is calling you on Mirex. Tap to answer!`;
    const tag = `mirex-call-${params.callId}`;

    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      void navigator.serviceWorker.ready.then((reg) => {
        void reg.showNotification(title, {
          body,
          tag,
          requireInteraction: true,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          actions: [
            { action: 'accept', title: 'Accept' },
            { action: 'decline', title: 'Decline' },
          ],
        } as NotificationOptions);
      });
    } else {
      const notif = new Notification(title, {
        body,
        tag,
        requireInteraction: true,
      });
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
    }
  } catch {
    // Ignore notification restrictions
  }
}

export function safeId(prefix: string): string {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

export function formatSeconds(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function createAudioRecorder() {
  let mediaRecorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  return {
    async start() {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      mediaRecorder.start();
    },
    async stop(): Promise<Blob> {
      return new Promise((resolve, reject) => {
        if (!mediaRecorder) {
          reject(new Error('Recorder not started'));
          return;
        }
        mediaRecorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          mediaRecorder?.stream.getTracks().forEach((t) => t.stop());
          resolve(blob);
        };
        mediaRecorder.stop();
      });
    },
  };
}
