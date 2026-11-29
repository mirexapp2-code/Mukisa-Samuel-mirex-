export interface BuiltinMusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl: string;
  previewUrl: string;
  durationSec: number;
  category: string;
  source?: 'itunes' | 'deezer' | 'audius' | 'proxy' | 'cache' | 'builtin';
  replayOnce?: boolean;
}

export const MUSIC_CATEGORY_TERMS: Record<string, string> = {
  all: 'All 300 Built-in Songs',
  amapiano: 'Amapiano Vibes',
  afrobeat: 'Afrobeat Hits',
  uganda: 'Ugandan Vibes',
  gospel: 'Gospel & Chill',
};

const SOUNDHELIX_MP3S: string[] = Array.from(
  { length: 17 },
  (_, idx) => `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${idx + 1}.mp3`
);

// Verified HTTP 200 audio/mpeg free Audius streams grouped by vibe
const AUDIUS_AMAPIANO_STREAMS: string[] = [
  'https://discoveryprovider.audius.co/v1/tracks/YZEWkam/stream',
  'https://discoveryprovider.audius.co/v1/tracks/QV0zmO3/stream',
  'https://discoveryprovider.audius.co/v1/tracks/qzoRABP/stream',
  'https://discoveryprovider.audius.co/v1/tracks/NlqYaYw/stream',
  'https://discoveryprovider.audius.co/v1/tracks/EWlO7/stream',
];

const AUDIUS_AFROBEAT_STREAMS: string[] = [
  'https://discoveryprovider.audius.co/v1/tracks/lW9JJjQ/stream',
  'https://discoveryprovider.audius.co/v1/tracks/rKYbO/stream',
  'https://discoveryprovider.audius.co/v1/tracks/AMdNv/stream',
  'https://discoveryprovider.audius.co/v1/tracks/BZWY9/stream',
  'https://discoveryprovider.audius.co/v1/tracks/0Rg5k/stream',
];

const AUDIUS_GOSPEL_STREAMS: string[] = [
  'https://discoveryprovider.audius.co/v1/tracks/ZPNdg/stream',
  'https://discoveryprovider.audius.co/v1/tracks/bV43X3P/stream',
  'https://discoveryprovider.audius.co/v1/tracks/AV9YkEK/stream',
  'https://discoveryprovider.audius.co/v1/tracks/PWvQ7y0/stream',
];

const AMAPIANO_POOL = [...AUDIUS_AMAPIANO_STREAMS, ...SOUNDHELIX_MP3S];
const AFROBEAT_POOL = [...AUDIUS_AFROBEAT_STREAMS, ...SOUNDHELIX_MP3S];
const UGANDAN_POOL = [...SOUNDHELIX_MP3S, ...AUDIUS_AFROBEAT_STREAMS, ...AUDIUS_AMAPIANO_STREAMS];
const GOSPEL_POOL = [...AUDIUS_GOSPEL_STREAMS, ...SOUNDHELIX_MP3S];

const AMAPIANO_ARTISTS = [
  'DJ Maphorisa Style',
  'Kabza Style',
  'Amapiano Kings',
  'Tyler ICU Style',
  'Uncle Waffles Style',
  'Kelvin Momo Style',
  'Focalistic Style',
  'Daliwonga Style',
  'Young Stunna Style',
  'Vigro Deep Style',
  'Mellow & Sleazy Style',
  'DBN Gogo Style',
];

const AMAPIANO_BASES = [
  'Soweto Log Drum',
  'Midnight Piano',
  'Kampala Groove',
  'Scorpion Bounce',
  'Private School Soul',
  'Johannesburg Sunrise',
  'Yano Anthem',
  'Kwaito Bassline',
  'Golden Shaker',
  'Deep Percussion',
  'Velvet Rhodes',
  'Street Fiesta',
  'Ghetto Symphony',
  'Bafana Rhythm',
  'Club Katwe',
  'Kololo Terrace',
  'Ntinda Nights',
  'Sandton Skyline',
  'Moonlight Trumpet',
  'Piano Fever',
  'Breathe & Bounce',
  'Subway Flute',
  'Kasi Magic',
  'Dancefloor Prayer',
  'Bassline Therapy',
  'Weekend Shift',
  'Sunburst Keys',
  'Electric Mbira',
  'Vibe Check',
  'Heavy Log Drum',
];

const AMAPIANO_SUFFIXES = ['(Log Drum Mix)', '(Piano Edit)', '(VIP Groove)', '(Club Cut)'];

const AFROBEAT_ARTISTS = [
  'Burna Boy Style',
  'Rema Style',
  'Azawi Style',
  'Wizkid Style',
  'Davido Style',
  'Ayra Starr Style',
  'Tyla Style',
  'Omah Lay Style',
  'Asake Style',
  'Tems Style',
];

const AFROBEAT_BASES = [
  'Lagos Sunset',
  'Calm Down Bounce',
  'African Giant Groove',
  'Kampala Love',
  'Palm Wine Rhythm',
  'Starboy Breeze',
  'Sability Flow',
  'Victoria Island',
  'Water & Fire',
  'Ginger Tempo',
  'Sweet Melanin',
  'Kigali Highway',
  'Diamond Motion',
  'Midnight Shekere',
  'Soco Energy',
  'Afro Cruise',
  'City Lights',
  'Golden Waistline',
  'Tropical Heartbeat',
  'Ocean Waves',
  'Jollof Party',
  'Nairobi Express',
  'Slow Burn',
  'Summer Drums',
  'Royal Crown',
  'Mama Africa',
  'Kisses & Wine',
  'Island Magic',
  'Rhythm & Soul',
  'Dancehall Fever',
  'Starlight Vibe',
  'True Romance',
  'Sunrise Melody',
  'Street Champion',
  'Velvet Horn',
  'Pure Bliss',
  'Freedom Song',
  'Night Drive',
  'Highlife Echo',
  'Fever Dreams',
];

const AFROBEAT_SUFFIXES = ['(Afro Mix)', '(Guitar Vibe)'];

const UGANDAN_ARTISTS = [
  'Alien Skin Style',
  'Eddy Kenzo Style',
  'Sheebah Style',
  'Fik Fameica Style',
  'Bebe Cool Style',
  'Jose Chameleone Style',
  'Pallaso Style',
  'Spice Diana Style',
  'Vinka Style',
  'B2C Style',
];

const UGANDAN_TITLES = [
  'Fangone Anthem',
  'Sitya Danger Vibe',
  'Kampala Party',
  'Tonkaka Rhythm',
  'Makindye Bounce',
  'Entebbe Breeze',
  'Jinja Nile Flow',
  'Sitya Loss Groove',
  'Tweyagale Joy',
  'Mariaroza Dance',
  'Nkwatako Beat',
  'Queen Karma Vibe',
  'Fresh Bwoy Swag',
  'Property Groove',
  'Mafia Bass',
  'Lugogo Jam',
  'Acacia Avenue',
  'Boda Boda Cruise',
  'Ghetto King',
  'Munyonyo Sunset',
  'Matooke & Music',
  'Pearl of Africa',
  'Muyenga Hills',
  'Kabalagala Night',
  'Katwe Hustle',
  'Nsambya Rhythm',
  'Mbarara Sunrise',
  'Gulu Drums',
  'Mbale Highlife',
  'Arua Groove',
  'East African Pride',
  'Uganda Stand Up',
  'Crane Wings',
  'Lake Victoria Vibe',
  'Rolex & Chill',
  'Kampala Rain',
  'Kikoni Vibes',
  'Nakawa Express',
  'Kasubi Echoes',
  'Kololo Lounge',
  'Buziga Beach',
  'Speke Bay',
  'Kyaliwajjala Jam',
  'Kireka Bounce',
  'Rubaga Soul',
  'Kawempe Fire',
  'Makerere Anthem',
  'Kamwokya Beat',
  'Namugongo Joy',
  'Bugolobi Sunset',
];

const GOSPEL_ARTISTS = [
  'Sinach Style',
  'Nathaniel Bassey Style',
  'Judith Babirye Style',
  'Wilson Bugembe Style',
  'Maverick City Style',
  'Mercy Chinwo Style',
  'Dunsin Oyekan Style',
  'Sunday Acoustic Chill',
  'Kampala Worship Choir',
  'Smooth R&B Soul',
];

const GOSPEL_TITLES = [
  'Way Maker Praise',
  'Hallelujah Trumpet',
  'Grace & Mercy',
  'Morning Glory',
  'Peace Like a River',
  'Blessed Sunday',
  'Heavenly Light',
  'Faithful Forever',
  'Be Lifted High',
  'Quiet Waters',
  'Higher Calling',
  'Joy in Kampala',
  'Victory Song',
  'Praise Anthem',
  'Broken Chains',
  'Gentle Spirit',
  'Sacred Acoustic',
  'Endless Love',
  'Prayer Room Chill',
  'Anchor of Hope',
  'Crown of Glory',
  'Mercy Seat',
  'Still My Soul',
  'Sunrise Worship',
  'Open Heavens',
  'Overflowing Grace',
  'Pure Heart',
  'Miracle Worker',
  'Living Water',
  'Midnight Devotion',
  'Midnight Slow R&B',
  'Soft Piano Chill',
  'Velvet Evening',
  'Warm Coffee Soul',
  'Rainy Day Jazz',
  'Sunset Reflections',
  'Calm Horizon',
  'Deep Serenity',
  'Acoustic Dreams',
  'Starry Peace',
  'Blessed Assurance',
  'Count Your Blessings',
  'Reign Forever',
  'Sweet Harmony',
  'Healing Melody',
  'Walking in Faith',
  'New Beginnings',
  'Thankful Heart',
  'Shining Grace',
  'Eternal Praise',
];

function makeCoverUrl(seed: string): string {
  return `https://picsum.photos/seed/${encodeURIComponent(seed)}/300/300`;
}

// 1. 120 Amapiano Songs
const AMAPIANO_TRACKS: BuiltinMusicTrack[] = Array.from({ length: 120 }, (_, i) => {
  const base = AMAPIANO_BASES[i % AMAPIANO_BASES.length];
  const suffix = AMAPIANO_SUFFIXES[Math.floor(i / AMAPIANO_BASES.length) % AMAPIANO_SUFFIXES.length];
  const title = `${base} ${suffix}`;
  const artist = AMAPIANO_ARTISTS[i % AMAPIANO_ARTISTS.length];
  return {
    id: `mirex_ama_${String(i + 1).padStart(3, '0')}`,
    title,
    artist,
    album: 'Amapiano Vibes',
    coverUrl: makeCoverUrl(`amapiano-${i + 1}-${base}`),
    previewUrl: AMAPIANO_POOL[i % AMAPIANO_POOL.length],
    durationSec: 60,
    category: 'amapiano',
    source: 'builtin',
  };
});

// 2. 80 Afrobeat Songs
const AFROBEAT_TRACKS: BuiltinMusicTrack[] = Array.from({ length: 80 }, (_, i) => {
  const base = AFROBEAT_BASES[i % AFROBEAT_BASES.length];
  const suffix = AFROBEAT_SUFFIXES[Math.floor(i / AFROBEAT_BASES.length) % AFROBEAT_SUFFIXES.length];
  const title = Math.floor(i / AFROBEAT_BASES.length) === 0 ? base : `${base} ${suffix}`;
  const artist = AFROBEAT_ARTISTS[i % AFROBEAT_ARTISTS.length];
  return {
    id: `mirex_afro_${String(i + 1).padStart(3, '0')}`,
    title,
    artist,
    album: 'Afrobeat Collection',
    coverUrl: makeCoverUrl(`afrobeat-${i + 1}-${base}`),
    previewUrl: AFROBEAT_POOL[i % AFROBEAT_POOL.length],
    durationSec: 60,
    category: 'afrobeat',
    source: 'builtin',
  };
});

// 3. 50 Ugandan Songs
const UGANDAN_TRACKS: BuiltinMusicTrack[] = Array.from({ length: 50 }, (_, i) => {
  const title = UGANDAN_TITLES[i % UGANDAN_TITLES.length];
  const artist = UGANDAN_ARTISTS[i % UGANDAN_ARTISTS.length];
  return {
    id: `mirex_ug_${String(i + 1).padStart(3, '0')}`,
    title,
    artist,
    album: 'Ugandan Vibes',
    coverUrl: makeCoverUrl(`uganda-${i + 1}-${title}`),
    previewUrl: UGANDAN_POOL[i % UGANDAN_POOL.length],
    durationSec: 60,
    category: 'uganda',
    source: 'builtin',
  };
});

// 4. 50 Gospel / Chill Songs
const GOSPEL_TRACKS: BuiltinMusicTrack[] = Array.from({ length: 50 }, (_, i) => {
  const title = GOSPEL_TITLES[i % GOSPEL_TITLES.length];
  const artist = GOSPEL_ARTISTS[i % GOSPEL_ARTISTS.length];
  return {
    id: `mirex_gos_${String(i + 1).padStart(3, '0')}`,
    title,
    artist,
    album: 'Gospel & Chill',
    coverUrl: makeCoverUrl(`gospel-${i + 1}-${title}`),
    previewUrl: GOSPEL_POOL[i % GOSPEL_POOL.length],
    durationSec: 60,
    category: 'gospel',
    source: 'builtin',
  };
});

// Complete Built-in 300-Song Catalog (120 Amapiano + 80 Afrobeat + 50 Ugandan + 50 Gospel = 300)
export const BUILTIN_MUSIC_CATALOG: BuiltinMusicTrack[] = [
  ...AMAPIANO_TRACKS,
  ...AFROBEAT_TRACKS,
  ...UGANDAN_TRACKS,
  ...GOSPEL_TRACKS,
];

// Keep named export for server compatibility
export const BUILTIN_UGANDAN_SONGS: BuiltinMusicTrack[] = UGANDAN_TRACKS;
