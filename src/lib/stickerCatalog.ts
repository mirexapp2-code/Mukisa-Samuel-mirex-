export interface StickerItem {
  id: string;
  packId: string;
  packName: string;
  label: string;
  emoji: string;
  motion: string;
  url: string;
  isCustom?: boolean;
}

export interface StickerPack {
  id: string;
  name: string;
  badge: string;
  defaultInstalled?: boolean;
  stickers: StickerItem[];
}

const notoAnim = (code: string) =>
  `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp`;

export const makeSvgBadgeSticker = (
  title: string,
  subtitle: string,
  bg1: string,
  bg2: string,
  emoji: string,
  ring = '#FFFFFF'
): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><circle cx="120" cy="120" r="108" fill="url(#g)" stroke="${ring}" stroke-width="8"/><text x="120" y="106" text-anchor="middle" font-size="64">${emoji}</text><text x="120" y="154" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-weight="900" font-size="24">${title}</text><text x="120" y="180" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-family="system-ui,sans-serif" font-weight="700" font-size="14">${subtitle}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const FALLBACK_STICKER_PACKS: StickerPack[] = [
  {
    id: 'football',
    name: 'Football Stickers',
    badge: '⚽',
    defaultInstalled: true,
    stickers: [
      {
        id: 'fb_arsenal',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Arsenal COYG',
        emoji: '🔴',
        motion: 'bounce',
        url: makeSvgBadgeSticker('ARSENAL', 'COYG!', '#EF0107', '#9C0206', '⚽'),
      },
      {
        id: 'fb_chelsea',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Chelsea Blues',
        emoji: '🔵',
        motion: 'pulse',
        url: makeSvgBadgeSticker('CHELSEA', 'KTBFFH', '#034694', '#022758', '🦁'),
      },
      {
        id: 'fb_manutd',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Man Utd GGMU',
        emoji: '👹',
        motion: 'wiggle',
        url: makeSvgBadgeSticker('MAN UTD', 'GGMU', '#DA291C', '#111111', '🔱'),
      },
      {
        id: 'fb_kcca',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'KCCA FC',
        emoji: '💛',
        motion: 'bounce',
        url: makeSvgBadgeSticker('KCCA FC', 'KASASIRO BOYS', '#F59E0B', '#1D4ED8', '⚽'),
      },
      {
        id: 'fb_cranes',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Uganda Cranes',
        emoji: '🇺🇬',
        motion: 'float',
        url: makeSvgBadgeSticker('CRANES', 'UGANDA 🇺🇬', '#D90000', '#111111', '🦅', '#FCDC04'),
      },
      {
        id: 'fb_1',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'GOOOAL!',
        emoji: '⚽',
        motion: 'bounce',
        url: notoAnim('26bd'),
      },
      {
        id: 'fb_2',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Trophy Champion',
        emoji: '🏆',
        motion: 'float',
        url: notoAnim('1f3c6'),
      },
      {
        id: 'fb_3',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Red Card!',
        emoji: '🟥',
        motion: 'wiggle',
        url: makeSvgBadgeSticker('RED CARD!', 'SENT OFF', '#DC2626', '#7F1D1D', '🟥'),
      },
      {
        id: 'fb_4',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Gold Medal',
        emoji: '🥇',
        motion: 'pulse',
        url: notoAnim('1f947'),
      },
      {
        id: 'fb_5',
        packId: 'football',
        packName: 'Football Stickers',
        label: 'Top Form!',
        emoji: '🔥',
        motion: 'dance',
        url: notoAnim('1f525'),
      },
    ],
  },
  {
    id: 'funny',
    name: 'Funny Stickers',
    badge: '😂',
    defaultInstalled: true,
    stickers: [
      { id: 'fn_1', packId: 'funny', packName: 'Funny Stickers', label: 'Eeeh Laugh', emoji: '😂', motion: 'bounce', url: notoAnim('1f602') },
      { id: 'fn_2', packId: 'funny', packName: 'Funny Stickers', label: 'ROFL', emoji: '🤣', motion: 'wiggle', url: notoAnim('1f923') },
      { id: 'fn_3', packId: 'funny', packName: 'Funny Stickers', label: 'Kikankane!', emoji: '🤯', motion: 'wiggle', url: notoAnim('1f92f') },
      { id: 'fn_4', packId: 'funny', packName: 'Funny Stickers', label: 'Banange!', emoji: '😱', motion: 'bounce', url: notoAnim('1f631') },
      { id: 'fn_5', packId: 'funny', packName: 'Funny Stickers', label: 'Gwe Boss!', emoji: '😎', motion: 'pulse', url: notoAnim('1f60e') },
      { id: 'fn_6', packId: 'funny', packName: 'Funny Stickers', label: 'Side Eye', emoji: '😒', motion: 'wiggle', url: notoAnim('1f612') },
      { id: 'fn_7', packId: 'funny', packName: 'Funny Stickers', label: 'Clown Move', emoji: '🤡', motion: 'bounce', url: notoAnim('1f921') },
      { id: 'fn_8', packId: 'funny', packName: 'Funny Stickers', label: 'Sweating', emoji: '😅', motion: 'wiggle', url: notoAnim('1f605') },
    ],
  },
  {
    id: 'love',
    name: 'Love Stickers',
    badge: '❤️',
    defaultInstalled: true,
    stickers: [
      { id: 'lv_1', packId: 'love', packName: 'Love Stickers', label: 'Big Heart', emoji: '❤️', motion: 'pulse', url: notoAnim('2764_fe0f') },
      { id: 'lv_2', packId: 'love', packName: 'Love Stickers', label: 'In Love', emoji: '😍', motion: 'bounce', url: notoAnim('1f60d') },
      { id: 'lv_3', packId: 'love', packName: 'Love Stickers', label: 'Kiss You', emoji: '😘', motion: 'float', url: notoAnim('1f618') },
      { id: 'lv_4', packId: 'love', packName: 'Love Stickers', label: 'Sweet Hug', emoji: '🤗', motion: 'wiggle', url: notoAnim('1f917') },
      { id: 'lv_5', packId: 'love', packName: 'Love Stickers', label: 'Hearts', emoji: '🥰', motion: 'float', url: notoAnim('1f970') },
      { id: 'lv_6', packId: 'love', packName: 'Love Stickers', label: 'Sparkle Heart', emoji: '💖', motion: 'pulse', url: notoAnim('1f496') },
      { id: 'lv_7', packId: 'love', packName: 'Love Stickers', label: 'Red Rose', emoji: '🌹', motion: 'float', url: notoAnim('1f339') },
      { id: 'lv_8', packId: 'love', packName: 'Love Stickers', label: 'Ring', emoji: '💍', motion: 'wiggle', url: notoAnim('1f48d') },
    ],
  },
  {
    id: 'uganda',
    name: 'Uganda Stickers',
    badge: '🇺🇬',
    defaultInstalled: true,
    stickers: [
      { id: 'ug_1', packId: 'uganda', packName: 'Uganda Stickers', label: 'Kampala Vibe', emoji: '🇺🇬', motion: 'pulse', url: makeSvgBadgeSticker('KAMPALA', 'PEARL OF AFRICA', '#111111', '#D90000', '🇺🇬', '#FCDC04') },
      { id: 'ug_2', packId: 'uganda', packName: 'Uganda Stickers', label: 'Boda Speed', emoji: '🛵', motion: 'float', url: notoAnim('1f6f5') },
      { id: 'ug_3', packId: 'uganda', packName: 'Uganda Stickers', label: 'Rolex Time', emoji: '🌯', motion: 'bounce', url: notoAnim('1f32f') },
      { id: 'ug_4', packId: 'uganda', packName: 'Uganda Stickers', label: 'Webale Nyo', emoji: '🙏', motion: 'float', url: notoAnim('1f64f') },
      { id: 'ug_5', packId: 'uganda', packName: 'Uganda Stickers', label: 'Sente!', emoji: '💸', motion: 'float', url: notoAnim('1f4b8') },
      { id: 'ug_6', packId: 'uganda', packName: 'Uganda Stickers', label: 'Mpola Mpola', emoji: '🕺', motion: 'dance', url: notoAnim('1f57a') },
      { id: 'ug_7', packId: 'uganda', packName: 'Uganda Stickers', label: 'Gyebale Ko', emoji: '💪', motion: 'bounce', url: notoAnim('1f4aa') },
      { id: 'ug_8', packId: 'uganda', packName: 'Uganda Stickers', label: 'Pearl Pride', emoji: '🦅', motion: 'float', url: makeSvgBadgeSticker('UGANDA', 'PEARL PRIDE', '#B45309', '#111827', '🦅', '#FACC15') },
    ],
  },
  {
    id: 'mirex_gold',
    name: 'Mirex Gold Stickers',
    badge: '👑',
    defaultInstalled: true,
    stickers: [
      { id: 'mg_1', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Mirex Gold VIP', emoji: '👑', motion: 'pulse', url: makeSvgBadgeSticker('MIREX GOLD', 'VIP MEMBER', '#B45309', '#78350F', '👑', '#FDE047') },
      { id: 'mg_2', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Fan of Week', emoji: '🌟', motion: 'float', url: makeSvgBadgeSticker('FAN CROWN', '#1 SUPPORTER', '#D97706', '#111827', '🏆', '#FDE047') },
      { id: 'mg_3', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Captain 10%', emoji: '🎖️', motion: 'bounce', url: makeSvgBadgeSticker('CAPTAIN', '10% TEAM BONUS', '#047857', '#064E3B', '🎖️', '#FACC15') },
      { id: 'mg_4', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Crown King', emoji: '👑', motion: 'float', url: notoAnim('1f451') },
      { id: 'mg_5', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Gold Star', emoji: '🌟', motion: 'pulse', url: notoAnim('1f31f') },
      { id: 'mg_6', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Cash Rain', emoji: '💰', motion: 'bounce', url: notoAnim('1f4b0') },
      { id: 'mg_7', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: '100% Real', emoji: '💯', motion: 'pulse', url: notoAnim('1f4af') },
      { id: 'mg_8', packId: 'mirex_gold', packName: 'Mirex Gold Stickers', label: 'Diamond', emoji: '💎', motion: 'float', url: notoAnim('1f48e') },
    ],
  },
];

export const STICKER_INSTALLED_KEY = 'mirex_installed_sticker_packs_v2';
export const STICKER_FAVORITES_KEY = 'mirex_favorite_stickers_v1';
export const STICKER_CUSTOM_KEY = 'mirex_custom_photo_stickers_v1';

export function encodeStickerToken(sticker: StickerItem): string {
  return `[[MIREX_STICKER]]${sticker.packName}|${sticker.label}|${sticker.motion}`;
}

export function decodeStickerToken(text: string): {
  packName: string;
  label: string;
  motion: string;
} | null {
  if (!text.startsWith('[[MIREX_STICKER]]')) return null;
  const parts = text.replace('[[MIREX_STICKER]]', '').split('|');
  return {
    packName: parts[0] || 'Sticker',
    label: parts[1] || 'Sticker',
    motion: parts[2] || 'bounce',
  };
}

export function loadInstalledPackIds(): string[] {
  const defaults = FALLBACK_STICKER_PACKS.map((p) => p.id);
  try {
    const raw = localStorage.getItem(STICKER_INSTALLED_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return Array.from(new Set([...defaults, ...parsed.filter((x): x is string => typeof x === 'string')]));
    }
  } catch {
    // Ignore storage issues
  }
  return defaults;
}

export function saveInstalledPackIds(ids: string[]): void {
  try {
    localStorage.setItem(STICKER_INSTALLED_KEY, JSON.stringify(ids));
  } catch {
    // Ignore
  }
}

export function loadFavoriteStickers(): StickerItem[] {
  try {
    const raw = localStorage.getItem(STICKER_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFavoriteStickers(items: StickerItem[]): void {
  try {
    localStorage.setItem(STICKER_FAVORITES_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore
  }
}

export function loadCustomStickers(): StickerItem[] {
  try {
    const raw = localStorage.getItem(STICKER_CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomStickers(items: StickerItem[]): void {
  try {
    localStorage.setItem(STICKER_CUSTOM_KEY, JSON.stringify(items.slice(0, 24)));
  } catch {
    // Ignore
  }
}
