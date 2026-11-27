import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart2,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Crown,
  ExternalLink,
  Flame,
  Gift,
  Globe,
  HelpCircle,
  MapPin,
  MessageSquare,
  Play,
  Radio,
  RefreshCw,
  Search,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Video,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  Contact,
  Conversation,
  LiveMatchItem,
  LiveNewsItem,
  LiveStandingItem,
  RewardProfile,
  UserPublic,
  WorldProfile,
} from '../types/mirex';
import { triggerRealRewardedAd } from '../lib/admobConfig';
import { formatChatTime, isProfileOnline } from '../lib/mediaUtils';
import { Avatar } from './Avatar';
import { TeamLogoAvatar } from './TeamLogoAvatar';
import {
  FAMOUS_PLAYERS,
  FOOTBALL_HERO_IMAGE,
  FOOTBALL_NEWS,
  LEAGUE_META,
  LIVE_TICKERS,
  MATCH_FIXTURES,
  TEAM_CHAT_GROUPS,
  type FootballPlayer,
  type LeagueKey,
  type MatchFixture,
  type NewsItem,
  type TeamChatGroup,
} from '../data/footballData';

interface FootballHubViewProps {
  currentUid: string;
  conversations: Conversation[];
  contacts: Contact[];
  peerProfiles: Record<string, UserPublic>;
  onOpenChat: (convId: string) => void;
  onCreateGroupTeam: (
    teamName: string,
    color: string,
    selectedContacts?: Contact[]
  ) => Promise<string>;
  onAddGroupMember: (convId: string, contact: Contact) => Promise<void>;
  onSyncPhoneContacts: () => Promise<{
    supported: boolean;
    blockedByFrame?: boolean;
    importedCount: number;
    onlineMatchedCount?: number;
  }>;
  onOpenProfile: () => void;
  onOpenMirexAI: (prompt?: string) => void;
  onOpenContacts?: () => void;
  onShareToChat?: (convId: string, text: string) => Promise<void>;
  directoryUsers?: UserPublic[];
  worldProfiles?: WorldProfile[];
  liveMatches?: LiveMatchItem[];
  upcomingMatches?: LiveMatchItem[];
  finishedMatches?: LiveMatchItem[];
  liveStandings?: LiveStandingItem[];
  standingsLeague?: string;
  onChangeStandingsLeague?: (leagueCode: string) => void;
  allFootballNews?: LiveNewsItem[];
  breakingBanner?: LiveNewsItem | null;
  footballSyncedAt?: number;
  unreadTransferAlertCount?: number;
  isGoldActive?: boolean;
  rewardProfile?: RewardProfile | null;
  onOpenTransferAlerts?: () => void;
  onOpenDailyQuiz?: () => void;
  onOpenReferEarn?: () => void;
  onOpenGoldModal?: () => void;
  onRefreshLiveFootball?: () => Promise<void>;
  onStartPrivateChat?: (person: {
    uid: string;
    displayName: string;
    photoUrl?: string;
  }) => Promise<void>;
  onNotify?: (msg: string) => void;
}

type HubTab = 'news' | 'matches' | 'players' | 'tables' | 'chatlist';
type SearchScope = 'all' | 'players' | 'matches' | 'highlights' | 'clubs' | 'history';

interface GroundingSource {
  title: string;
  uri: string;
}

interface YouTubeDiscoveryItem {
  id: string;
  title: string;
  channel: string;
  url: string;
  tag: string;
}

interface FootballSearchResult {
  query: string;
  filter: SearchScope;
  answer: string;
  sources: GroundingSource[];
  youtubeDiscovery: YouTubeDiscoveryItem[];
  relatedQueries: string[];
  updatedAt: number;
  fromCache?: boolean;
  isSavedFallback?: boolean;
}

interface LiveFeedResult {
  league: string;
  briefing: string;
  sources: GroundingSource[];
  syncedAt: number;
  fromCache?: boolean;
  isSavedFallback?: boolean;
}

const SEARCH_CACHE_KEY = 'mirex_football_search_cache_v1';
const LIVE_CACHE_KEY = 'mirex_football_live_cache_v1';
const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const LIVE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MIN_AI_GAP_MS = 2000;
const QUOTA_REST_MESSAGE =
  'Mirex is resting, too many fans! Please wait 1 minute and tap Retry.';

function loadSearchCache(): Record<string, FootballSearchResult> {
  try {
    const raw = localStorage.getItem(SEARCH_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FootballSearchResult>;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const cleaned: Record<string, FootballSearchResult> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.answer === 'string' && now - (v.updatedAt || 0) < SEARCH_CACHE_TTL_MS) {
        cleaned[k] = v;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function saveSearchCacheEntry(key: string, result: FootballSearchResult): void {
  try {
    const cache = loadSearchCache();
    cache[key] = result;
    const entries = Object.entries(cache)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, 40);
    localStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLiveCache(): LiveFeedResult | null {
  try {
    const raw = localStorage.getItem(LIVE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveFeedResult;
    if (
      parsed &&
      typeof parsed.briefing === 'string' &&
      Date.now() - (parsed.syncedAt || 0) < LIVE_CACHE_TTL_MS
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveLiveCache(feed: LiveFeedResult): void {
  try {
    localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify(feed));
  } catch {
    // Ignore storage quota errors
  }
}

function formatFriendlyFootballError(
  rawMessage: string,
  status?: number
): { message: string; isQuota: boolean } {
  const lower = (rawMessage || '').toLowerCase();
  const isQuota =
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('mirex is resting');

  if (isQuota) {
    return { message: QUOTA_REST_MESSAGE, isQuota: true };
  }

  if (rawMessage.trim().startsWith('{') || (rawMessage.includes('{') && rawMessage.includes('}'))) {
    return { message: QUOTA_REST_MESSAGE, isQuota: true };
  }

  return {
    message:
      'Showing saved Mirex football news, live scores & players while online search reconnects.',
    isQuota: false,
  };
}

function buildSavedSearchFallback(query: string, scope: SearchScope): FootballSearchResult {
  const qLower = query.trim().toLowerCase();
  const tokens = qLower.split(/\s+/).filter((t) => t.length >= 2);
  const encoded = encodeURIComponent(query);

  const cache = loadSearchCache();
  for (const cachedItem of Object.values(cache)) {
    const cq = cachedItem.query.toLowerCase();
    if (cq === qLower || (tokens.length > 0 && tokens.every((t) => cq.includes(t)))) {
      return { ...cachedItem, fromCache: true };
    }
  }

  const matchedPlayers = FAMOUS_PLAYERS.filter((p) => {
    const hay = `${p.name} ${p.nationality} ${p.currentOrIconicClub} ${p.clubs.join(' ')} ${p.bio}`.toLowerCase();
    return tokens.some((t) => hay.includes(t));
  }).slice(0, 4);

  const matchedNews = FOOTBALL_NEWS.filter((n) => {
    const hay = `${n.title} ${n.summary} ${n.team} ${n.category}`.toLowerCase();
    return tokens.some((t) => hay.includes(t));
  });
  const newsToShow = (matchedNews.length > 0 ? matchedNews : FOOTBALL_NEWS).slice(0, 3);

  const matchedMatches = MATCH_FIXTURES.filter((m) => {
    const hay = `${m.homeTeam} ${m.awayTeam} ${m.competition} ${m.stadium}`.toLowerCase();
    return tokens.some((t) => hay.includes(t));
  });
  const matchesToShow = (matchedMatches.length > 0 ? matchedMatches : MATCH_FIXTURES).slice(0, 3);

  const sections: string[] = [];
  sections.push(
    `### Saved Football Knowledge for "${query}"\nShowing saved Mirex football news, scores, fixtures, and tables.`
  );

  if (matchedPlayers.length > 0) {
    sections.push(
      '### Matching Famous Players\n' +
        matchedPlayers
          .map(
            (p) =>
              `- **${p.name}** (${p.flag} ${p.nationality} · ${p.currentOrIconicClub} · ${
                p.era === 'legend' ? 'Past Legend' : 'Current Star'
              }): ${p.careerStats.goals} goals in ${p.careerStats.appearances} apps. ${p.bio}`
          )
          .join('\n')
    );
  }

  sections.push(
    '### Saved Breaking Football News\n' +
      newsToShow.map((n) => `- **${n.title}** (${n.source} · ${n.category}) — ${n.summary}`).join('\n')
  );

  sections.push(
    '### Saved Live & Upcoming Matches\n' +
      matchesToShow
        .map(
          (m) =>
            `- **${m.homeTeam} ${m.score} ${m.awayTeam}** (${m.competition} · ${m.date} ${m.time} · ${m.stadium})`
        )
        .join('\n')
  );

  return {
    query,
    filter: scope,
    answer: sections.join('\n\n'),
    sources: [],
    youtubeDiscovery: [
      {
        id: 'yt_highlights',
        title: `${query} — Match Highlights & Best Goals`,
        channel: 'YouTube Worldwide Search',
        url: `https://www.youtube.com/results?search_query=${encoded}+football+highlights+goals`,
        tag: 'Highlights',
      },
      {
        id: 'yt_skills',
        title: `${query} — Skills, Documentary & Career Moments`,
        channel: 'YouTube Worldwide Search',
        url: `https://www.youtube.com/results?search_query=${encoded}+skills+story`,
        tag: 'Skills & Bio',
      },
      {
        id: 'yt_analysis',
        title: `${query} — Live News & Reactions`,
        channel: 'YouTube Worldwide Search',
        url: `https://www.youtube.com/results?search_query=${encoded}+analysis+news`,
        tag: 'Analysis',
      },
    ],
    relatedQueries: [
      'Lamine Yamal stats 2026',
      'Pelé vs Maradona career',
      'Arsenal vs Man City',
      'Allan Okello Uganda Cranes',
    ],
    updatedAt: Date.now(),
    isSavedFallback: true,
  };
}

function buildSavedLiveBriefing(league: string): LiveFeedResult {
  const cached = loadLiveCache();
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const briefing = [
    '### Saved Live Scores & Fixtures',
    ...MATCH_FIXTURES.slice(0, 4).map(
      (m) => `- **${m.homeTeam} ${m.score} ${m.awayTeam}** — ${m.competition} (${m.date} · ${m.time})`
    ),
    '',
    '### Saved Breaking Football News',
    ...FOOTBALL_NEWS.map((n) => `- **${n.title}** (${n.source}) — ${n.summary}`),
    '',
    '### Saved League Leaders',
    `- **Premier League:** ${LEAGUE_META.premier_league.rows[0].team} (${LEAGUE_META.premier_league.rows[0].points} pts)`,
    `- **La Liga:** ${LEAGUE_META.la_liga.rows[0].team} (${LEAGUE_META.la_liga.rows[0].points} pts)`,
    `- **Uganda Premier League:** ${LEAGUE_META.upl.rows[0].team} (${LEAGUE_META.upl.rows[0].points} pts)`,
  ].join('\n');

  return {
    league,
    briefing,
    sources: [],
    syncedAt: Date.now(),
    isSavedFallback: true,
  };
}

const SEARCH_SCOPES: Array<{ id: SearchScope; label: string }> = [
  { id: 'all', label: 'All World' },
  { id: 'matches', label: 'Live Scores & Fixtures' },
  { id: 'clubs', label: 'Tables & Clubs' },
  { id: 'players', label: 'Players & Legends' },
  { id: 'highlights', label: 'YouTube & Highlights' },
  { id: 'history', label: 'History' },
];

const TRENDING_SEARCHES = [
  'Live football scores today',
  'Premier League table & news',
  'KCCA vs Vipers Uganda PL',
  'Arsenal vs Man City preview',
  'Lamine Yamal stats 2026',
  'Pelé vs Maradona career',
];

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-2 text-sm leading-relaxed text-[#1E293B] dark:text-[#D1D7DB]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        if (line.startsWith('### ') || line.startsWith('## ')) {
          const heading = line.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '');
          return (
            <h4
              key={idx}
              className="pt-2 text-base font-bold text-[#0F172A] dark:text-white font-hub-sans"
            >
              {heading}
            </h4>
          );
        }

        const renderInline = (content: string) => {
          const parts = content.split(/(\*\*[^*]+\*\*)/g);
          return parts.map((part, pIdx) => {
            if (part.startsWith('**') && part.endsWith('**')) {
              return (
                <strong key={pIdx} className="font-semibold text-[#0F172A] dark:text-white">
                  {part.slice(2, -2)}
                </strong>
              );
            }
            return <React.Fragment key={pIdx}>{part}</React.Fragment>;
          });
        };

        if (line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line)) {
          const cleanBullet = line.replace(/^([-*]|\d+\.)\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#00A884] shrink-0" />
              <p className="flex-1">{renderInline(cleanBullet)}</p>
            </div>
          );
        }

        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

const ResilientEditorialImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-[#064E3B] via-[#0F172A] to-[#022C22] flex flex-col items-center justify-center p-4 text-center text-white ${className}`}
      >
        <Trophy className="w-8 h-8 text-[#25D366] mb-2" />
        <span className="text-xs font-medium text-white/80 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

const TeamCrestBadge: React.FC<{
  team: TeamChatGroup;
  size?: 'sm' | 'md' | 'lg';
  showOnlineDot?: boolean;
}> = ({ team, size = 'md', showOnlineDot = false }) => (
  <TeamLogoAvatar team={team} size={size} showOnlineDot={showOnlineDot} />
);

function resolveTeamGroupByName(teamName: string): TeamChatGroup {
  const lower = teamName.toLowerCase().trim();
  const aliasMap: Array<[string, string]> = [
    ['arsenal', 'g_arsenal'],
    ['man city', 'g_mancity'],
    ['manchester city', 'g_mancity'],
    ['liverpool', 'g_liverpool'],
    ['chelsea', 'g_chelsea'],
    ['man united', 'g_manutd'],
    ['man utd', 'g_manutd'],
    ['manchester united', 'g_manutd'],
    ['real madrid', 'g_realmadrid'],
    ['barcelona', 'g_barcelona'],
    ['barça', 'g_barcelona'],
    ['kcca', 'g_kcca'],
    ['vipers', 'g_vipers'],
    ['cranes', 'g_cranes'],
    ['tottenham', 'g_tottenham'],
    ['spurs', 'g_tottenham'],
    ['bayern', 'g_bayern'],
    ['express', 'g_express'],
  ];

  for (const [needle, id] of aliasMap) {
    if (lower.includes(needle)) {
      const found = TEAM_CHAT_GROUPS.find((g) => g.id === id);
      if (found) return found;
    }
  }

  const direct = TEAM_CHAT_GROUPS.find(
    (g) =>
      g.name.toLowerCase() === lower ||
      g.shortName.toLowerCase() === lower ||
      g.name.toLowerCase().includes(lower)
  );
  if (direct) return direct;

  const cleanShort = teamName.split(' ').slice(0, 1).join('').slice(0, 10) || teamName;
  return {
    id: `g_custom_${lower.replace(/[^a-z0-9]/g, '_')}`,
    name: teamName,
    shortName: cleanShort,
    league: 'World Football',
    label: `${cleanShort} Fans`,
    colorBg: 'bg-emerald-700',
    badgeBg: 'bg-emerald-700',
    crestPrimary: '#008069',
    crestSecondary: '#0F172A',
    crestAccent: '#25D366',
    stadium: 'Home Stadium',
    squadPlayers: ['First Team Captain', 'Top Striker', 'Playmaker'],
    onlineFans: 640,
    lastMessage: `Welcome to the official ${teamName} supporter group!`,
    lastMessageTime: 'Just now',
  };
}

export const FootballHubView: React.FC<FootballHubViewProps> = ({
  currentUid,
  conversations,
  contacts,
  peerProfiles,
  onOpenChat,
  onCreateGroupTeam,
  onAddGroupMember,
  onSyncPhoneContacts,
  onOpenProfile,
  onOpenMirexAI,
  onOpenContacts,
  onShareToChat,
  directoryUsers = [],
  worldProfiles = [],
  liveMatches = [],
  upcomingMatches = [],
  finishedMatches = [],
  liveStandings = [],
  standingsLeague = 'eng.1',
  onChangeStandingsLeague,
  allFootballNews = [],
  breakingBanner = null,
  footballSyncedAt = 0,
  unreadTransferAlertCount = 0,
  isGoldActive = false,
  rewardProfile = null,
  onOpenTransferAlerts,
  onOpenDailyQuiz,
  onOpenReferEarn,
  onOpenGoldModal,
  onRefreshLiveFootball,
  onStartPrivateChat,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('news');
  const [joiningGroup, setJoiningGroup] = useState<string | null>(null);
  const [notificationBanner, setNotificationBanner] = useState<string | null>(null);
  const [nowSecClock, setNowSecClock] = useState<number>(() => Date.now());
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );

  // Live ticker & live match minute clock
  const [tickerIndex, setTickerIndex] = useState(0);
  const [minuteTickOffset, setMinuteTickOffset] = useState(0);

  // Fan polls
  const [pollVoted, setPollVoted] = useState<string | null>(null);
  const [pollVotes, setPollVotes] = useState({ arsenal: 64, city: 36 });
  const [goatVoted, setGoatVoted] = useState<string | null>(null);
  const [goatVotes, setGoatVotes] = useState({ messi: 39, pele: 26, maradona: 18, ronaldo: 17 });

  // Universal Worldwide Football Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<FootballSearchResult | null>(null);

  // Live Global Feed Sync
  const [liveSyncing, setLiveSyncing] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveFeed, setLiveFeed] = useState<LiveFeedResult | null>(null);

  // Matches filter
  const [matchFilter, setMatchFilter] = useState<
    'all' | 'live' | 'Premier League' | 'Uganda Premier League' | 'Europe'
  >('all');

  // Players & Legends Explorer
  const [playerEraFilter, setPlayerEraFilter] = useState<
    'all' | 'current' | 'legend' | 'africa-uganda'
  >('all');
  const [playerPosFilter, setPlayerPosFilter] = useState<'All' | FootballPlayer['position']>('All');
  const [playerQuickFilter, setPlayerQuickFilter] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState<FootballPlayer | null>(null);

  // Tables & Stats
  const [selectedLeague, setSelectedLeague] = useState<LeagueKey>('premier_league');

  // Team Chats filter
  const [teamFilter, setTeamFilter] = useState('');

  // Tappable Modals (Live Matches Page, News Details, Full Table, Team Details, Invite Contacts, Share)
  const [showLivePageModal, setShowLivePageModal] = useState(false);
  const [focusedLiveMatch, setFocusedLiveMatch] = useState<MatchFixture | null>(null);
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);
  const [showFullTableModal, setShowFullTableModal] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState<TeamChatGroup | null>(null);

  // Contacts Invite Modal for Football Fan Groups
  const [inviteTeamTarget, setInviteTeamTarget] = useState<TeamChatGroup | null>(null);
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteSelectedIds, setInviteSelectedIds] = useState<Set<string>>(new Set());
  const [invitingContacts, setInvitingContacts] = useState(false);
  const [invitePhoneNotice, setInvitePhoneNotice] = useState<string | null>(null);

  // Share to Chat modal
  const [sharePayload, setSharePayload] = useState<string | null>(null);
  const [sharingConvId, setSharingConvId] = useState<string | null>(null);

  // Rate-spacing & duplicate-call protection (max 1 AI call per search, >=2s apart)
  const lastAiCallAtRef = useRef<number>(0);
  const searchInFlightRef = useRef<boolean>(false);
  const liveInFlightRef = useRef<boolean>(false);

  // Track online/offline browser state reliably
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Rotate live ticker every 4.5 seconds & update "Updated Xs ago" clock
  useEffect(() => {
    const tickerLen = liveMatches.length > 0 ? liveMatches.length : Math.max(1, allFootballNews.length || LIVE_TICKERS.length);
    const tickerTimer = setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % tickerLen);
      setNowSecClock(Date.now());
    }, 4500);
    return () => clearInterval(tickerTimer);
  }, [liveMatches.length, allFootballNews.length]);

  // Advance live match clocks once every 45 seconds (capped at 90+)
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setMinuteTickOffset((prev) => (prev < 6 ? prev + 1 : prev));
    }, 45000);
    return () => clearInterval(clockTimer);
  }, []);

  const showToastBanner = (msg: string) => {
    setNotificationBanner(msg);
    setTimeout(() => setNotificationBanner(null), 4000);
  };

  const waitAiCooldown = async () => {
    const elapsed = Date.now() - lastAiCallAtRef.current;
    if (elapsed < MIN_AI_GAP_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_AI_GAP_MS - elapsed));
    }
    lastAiCallAtRef.current = Date.now();
  };

  const runWorldSearch = async (
    overrideQuery?: string,
    overrideScope?: SearchScope,
    bypassCache = false
  ) => {
    const q = (overrideQuery ?? searchQuery).trim();
    const scope = overrideScope ?? searchScope;
    if (!q || searchInFlightRef.current) return;

    if (overrideQuery !== undefined) setSearchQuery(q);
    if (overrideScope !== undefined) setSearchScope(scope);

    const cacheKey = `${scope}::${q.toLowerCase()}`;
    if (!bypassCache) {
      const cached = loadSearchCache()[cacheKey];
      if (cached) {
        setSearchError(null);
        setSearchResult({ ...cached, fromCache: true });
        return;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setSearchError('You are offline. Showing saved football news, scores, fixtures & tables.');
      setSearchResult(buildSavedSearchFallback(q, scope));
      return;
    }

    searchInFlightRef.current = true;
    setSearching(true);
    setSearchError(null);

    try {
      await waitAiCooldown();
      const res = await fetch('/api/football/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, filter: scope }),
      });

      let data: Partial<FootballSearchResult> & { error?: string; code?: string } = {};
      try {
        data = (await res.json()) as Partial<FootballSearchResult> & {
          error?: string;
          code?: string;
        };
      } catch {
        data = {};
      }

      if (!res.ok || !data.answer) {
        const friendly = formatFriendlyFootballError(data.error || '', res.status);
        setSearchError(friendly.message);
        setSearchResult(buildSavedSearchFallback(q, scope));
        return;
      }

      const freshResult: FootballSearchResult = {
        query: data.query || q,
        filter: (data.filter as SearchScope) || scope,
        answer: data.answer,
        sources: Array.isArray(data.sources) ? data.sources : [],
        youtubeDiscovery: Array.isArray(data.youtubeDiscovery) ? data.youtubeDiscovery : [],
        relatedQueries: Array.isArray(data.relatedQueries) ? data.relatedQueries : [],
        updatedAt: data.updatedAt || Date.now(),
      };

      saveSearchCacheEntry(cacheKey, freshResult);
      setSearchResult(freshResult);
    } catch (err) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
        setSearchError('You are offline. Showing saved football news, scores & players.');
      } else {
        const raw = err instanceof Error ? err.message : '';
        const friendly = formatFriendlyFootballError(raw);
        setSearchError(friendly.message);
      }
      setSearchResult(buildSavedSearchFallback(q, scope));
    } finally {
      searchInFlightRef.current = false;
      setSearching(false);
    }
  };

  const syncLiveWorldFeed = async (
    league = 'world football, Premier League, Champions League, La Liga & Uganda Premier League',
    bypassCache = false
  ) => {
    if (liveInFlightRef.current) return;

    if (!bypassCache) {
      const cached = loadLiveCache();
      if (cached) {
        setLiveError(null);
        setLiveFeed({ ...cached, fromCache: true });
        showToastBanner('Loaded live football briefing');
        return;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setLiveError('You are offline. Showing saved football news & match scores.');
      setLiveFeed(buildSavedLiveBriefing(league));
      return;
    }

    liveInFlightRef.current = true;
    setLiveSyncing(true);
    setLiveError(null);
    try {
      await waitAiCooldown();
      const res = await fetch('/api/football/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ league }),
      });

      let data: Partial<LiveFeedResult> & { error?: string } = {};
      try {
        data = (await res.json()) as Partial<LiveFeedResult> & { error?: string };
      } catch {
        data = {};
      }

      if (!res.ok || !data.briefing) {
        const friendly = formatFriendlyFootballError(data.error || '', res.status);
        setLiveError(friendly.message);
        setLiveFeed(buildSavedLiveBriefing(league));
        return;
      }

      const freshFeed: LiveFeedResult = {
        league: data.league || league,
        briefing: data.briefing,
        sources: Array.isArray(data.sources) ? data.sources : [],
        syncedAt: data.syncedAt || Date.now(),
      };
      saveLiveCache(freshFeed);
      setLiveFeed(freshFeed);
      showToastBanner('Live global football scores & headlines synced');
    } catch (err) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
        setLiveError('You are offline. Showing saved football news & match scores.');
      } else {
        const raw = err instanceof Error ? err.message : '';
        const friendly = formatFriendlyFootballError(raw);
        setLiveError(friendly.message);
      }
      setLiveFeed(buildSavedLiveBriefing(league));
    } finally {
      liveInFlightRef.current = false;
      setLiveSyncing(false);
    }
  };

  const openLiveMatchesPage = (match?: MatchFixture) => {
    setFocusedLiveMatch(match || MATCH_FIXTURES.find((m) => m.status === 'live') || MATCH_FIXTURES[0]);
    setShowLivePageModal(true);
    if (!liveFeed && !isOffline) {
      void syncLiveWorldFeed();
    }
  };

  const handleJoinTeam = async (group: TeamChatGroup) => {
    setJoiningGroup(group.id);
    try {
      const existing = conversations.find((c) => c.type === 'group' && c.title === group.name);
      if (existing) {
        onOpenChat(existing.id);
      } else {
        const newConvId = await onCreateGroupTeam(group.name, group.badgeBg);
        showToastBanner(`Joined ${group.name} (${group.label}) chat`);
        onOpenChat(newConvId);
      }
    } finally {
      setJoiningGroup(null);
    }
  };

  const openInviteContactsForTeam = (group: TeamChatGroup) => {
    setInviteTeamTarget(group);
    setInviteSearch('');
    setInviteSelectedIds(new Set());
    setInvitePhoneNotice(null);
  };

  const handleSendTeamInvites = async () => {
    if (!inviteTeamTarget || inviteSelectedIds.size === 0 || invitingContacts) return;
    const chosen = contacts.filter((c) => inviteSelectedIds.has(c.id));
    if (chosen.length === 0) return;

    setInvitingContacts(true);
    try {
      const existing = conversations.find(
        (c) => c.type === 'group' && c.title === inviteTeamTarget.name
      );
      let convId = existing?.id || '';
      if (!convId) {
        convId = await onCreateGroupTeam(
          inviteTeamTarget.name,
          inviteTeamTarget.badgeBg,
          chosen
        );
      } else {
        for (const contact of chosen) {
          await onAddGroupMember(convId, contact);
        }
      }
      if (convId && onShareToChat) {
        await onShareToChat(
          convId,
          `⚽ Invited ${chosen.map((c) => c.name).join(', ')} to ${inviteTeamTarget.name} (${inviteTeamTarget.label})!`
        );
      }
      const teamName = inviteTeamTarget.name;
      setInviteTeamTarget(null);
      showToastBanner(`Invited ${chosen.length} friend${chosen.length > 1 ? 's' : ''} to ${teamName}`);
      if (convId) onOpenChat(convId);
    } finally {
      setInvitingContacts(false);
    }
  };

  const handleVotePoll = (team: 'arsenal' | 'city') => {
    if (pollVoted) return;
    setPollVoted(team);
    setPollVotes((prev) => ({
      arsenal: team === 'arsenal' ? prev.arsenal + 1 : prev.arsenal,
      city: team === 'city' ? prev.city + 1 : prev.city,
    }));
  };

  const handleVoteGoat = (player: 'messi' | 'pele' | 'maradona' | 'ronaldo') => {
    if (goatVoted) return;
    setGoatVoted(player);
    setGoatVotes((prev) => ({
      ...prev,
      [player]: prev[player] + 1,
    }));
  };

  const filteredMatches = useMemo(() => {
    return MATCH_FIXTURES.filter((m) => {
      if (matchFilter === 'all') return true;
      if (matchFilter === 'live') return m.status === 'live';
      if (matchFilter === 'Europe') {
        return m.competition === 'Champions League' || m.competition === 'La Liga';
      }
      return m.competition === matchFilter;
    });
  }, [matchFilter]);

  const filteredPlayers = useMemo(() => {
    const q = playerQuickFilter.trim().toLowerCase();
    return FAMOUS_PLAYERS.filter((p) => {
      if (playerEraFilter === 'current' && p.era !== 'current') return false;
      if (playerEraFilter === 'legend' && p.era !== 'legend') return false;
      if (playerEraFilter === 'africa-uganda' && p.region !== 'africa-uganda') return false;
      if (playerPosFilter !== 'All' && p.position !== playerPosFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nationality.toLowerCase().includes(q) ||
        p.currentOrIconicClub.toLowerCase().includes(q) ||
        p.clubs.some((c) => c.toLowerCase().includes(q)) ||
        p.bio.toLowerCase().includes(q)
      );
    });
  }, [playerEraFilter, playerPosFilter, playerQuickFilter]);

  const matchingLocalPlayers = useMemo(() => {
    const q = searchResult?.query.trim().toLowerCase();
    if (!q) return [];
    return FAMOUS_PLAYERS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        q.includes(p.name.split(' ')[0].toLowerCase()) ||
        p.currentOrIconicClub.toLowerCase().includes(q) ||
        p.nationality.toLowerCase().includes(q)
    ).slice(0, 3);
  }, [searchResult]);

  const matchingLocalTeams = useMemo(() => {
    const q = searchResult?.query.trim().toLowerCase();
    if (!q) return [];
    return TEAM_CHAT_GROUPS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.shortName.toLowerCase().includes(q) ||
        q.includes(t.shortName.toLowerCase())
    ).slice(0, 3);
  }, [searchResult]);

  const filteredTeams = useMemo(() => {
    const q = teamFilter.trim().toLowerCase();
    if (!q) return TEAM_CHAT_GROUPS;
    return TEAM_CHAT_GROUPS.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.league.toLowerCase().includes(q) ||
        g.label.toLowerCase().includes(q)
    );
  }, [teamFilter]);

  // #14 SEARCH - REAL: Live filter real Mirex Users & real Mirex Groups from Firebase
  const realMatchingUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    const results: Array<{
      uid: string;
      displayName: string;
      photoUrl: string;
      subtitle: string;
      isOnline: boolean;
    }> = [];

    directoryUsers.forEach((u) => {
      if (!u.uid || u.uid === currentUid || seen.has(u.uid)) return;
      if (u.displayName.toLowerCase().includes(q) || (u.about || '').toLowerCase().includes(q)) {
        seen.add(u.uid);
        results.push({
          uid: u.uid,
          displayName: u.displayName,
          photoUrl: u.photoUrl,
          subtitle: u.about || 'Mirex User',
          isOnline: isProfileOnline(u),
        });
      }
    });

    worldProfiles.forEach((wp) => {
      if (!wp.uid || wp.uid === currentUid || seen.has(wp.uid)) return;
      const hay = `${wp.username} ${wp.displayName} ${wp.countryName} ${wp.interests.join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        seen.add(wp.uid);
        results.push({
          uid: wp.uid,
          displayName: wp.displayName || wp.username,
          photoUrl: wp.photoUrl,
          subtitle: `${wp.countryFlag} ${wp.countryName} · ${wp.interests.slice(0, 2).join(', ')}`,
          isOnline: wp.isOnline,
        });
      }
    });

    contacts.forEach((c) => {
      const uidKey = c.linkedUid || `contact_${c.id}`;
      if (uidKey === currentUid || seen.has(uidKey)) return;
      if (c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)) {
        seen.add(uidKey);
        results.push({
          uid: c.linkedUid || '',
          displayName: c.name,
          photoUrl: c.photoUrl,
          subtitle: c.phone || 'Contact',
          isOnline: Boolean(c.linkedUid && isProfileOnline(peerProfiles[c.linkedUid])),
        });
      }
    });

    return results.slice(0, 8);
  }, [searchQuery, directoryUsers, worldProfiles, contacts, currentUid, peerProfiles]);

  const realMatchingGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const matchedConvs = conversations
      .filter((c) => c.type === 'group' && (c.title.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q)))
      .slice(0, 6)
      .map((c) => ({
        kind: 'conv' as const,
        id: c.id,
        title: c.title,
        subtitle: `${c.participantIds.length} members`,
        conv: c,
      }));
    const existingTitles = new Set(matchedConvs.map((m) => m.title.toLowerCase()));
    const matchedTeamClubs = TEAM_CHAT_GROUPS.filter(
      (g) =>
        !existingTitles.has(g.name.toLowerCase()) &&
        (g.name.toLowerCase().includes(q) ||
          g.shortName.toLowerCase().includes(q) ||
          g.league.toLowerCase().includes(q))
    )
      .slice(0, 4)
      .map((g) => ({
        kind: 'club' as const,
        id: g.id,
        title: g.name,
        subtitle: `${g.label} · ${g.league}`,
        team: g,
      }));
    return [...matchedConvs, ...matchedTeamClubs];
  }, [searchQuery, conversations]);

  const updatedAgoLabel = useMemo(() => {
    if (!footballSyncedAt) return 'Syncing live...';
    const secs = Math.max(0, Math.floor((nowSecClock - footballSyncedAt) / 1000));
    if (secs < 60) return `Updated ${secs}s ago`;
    return `Updated ${Math.floor(secs / 60)}m ago`;
  }, [footballSyncedAt, nowSecClock]);

  const nextMatchCountdown = useMemo(() => {
    const next = upcomingMatches[0];
    if (!next?.startTimeMs) return null;
    const diff = next.startTimeMs - nowSecClock;
    if (diff <= 0) return 'Kickoff soon';
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  }, [upcomingMatches, nowSecClock]);

  const filteredInviteContacts = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [contacts, inviteSearch]);

  const leagueData = LEAGUE_META[selectedLeague];

  const getTeamStandingSummary = (team: TeamChatGroup) => {
    const keys: LeagueKey[] = team.leagueKey
      ? [team.leagueKey]
      : ['premier_league', 'la_liga', 'upl', 'champions_league'];
    for (const k of keys) {
      const meta = LEAGUE_META[k];
      const row = meta.rows.find(
        (r) =>
          r.team.toLowerCase() === team.name.toLowerCase() ||
          r.team.toLowerCase().includes(team.shortName.toLowerCase()) ||
          team.name.toLowerCase().includes(r.team.toLowerCase())
      );
      if (row) return { league: meta.label, row };
    }
    return null;
  };

  const getTeamNextMatch = (team: TeamChatGroup): MatchFixture | undefined => {
    const tLow = team.name.toLowerCase();
    const sLow = team.shortName.toLowerCase();
    return MATCH_FIXTURES.find(
      (m) =>
        m.homeTeam.toLowerCase().includes(sLow) ||
        m.awayTeam.toLowerCase().includes(sLow) ||
        tLow.includes(m.homeTeam.toLowerCase()) ||
        tLow.includes(m.awayTeam.toLowerCase())
    );
  };

  const renderMatchClock = (fix: MatchFixture) => {
    if (fix.status === 'live' && typeof fix.minute === 'number') {
      const liveMin = Math.min(90, fix.minute + minuteTickOffset);
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 font-tabular">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
          LIVE {liveMin}&apos;
        </span>
      );
    }
    return (
      <span className="text-xs font-medium text-[#54656F] dark:text-[#8696A0] font-tabular">
        {fix.date} · {fix.time}
      </span>
    );
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#F6F8FA] dark:bg-[#0B141A] text-[#111B21] dark:text-[#E9EDEF] font-hub-sans">
      {/* Top Broadcast Header */}
      <header className="px-4 sm:px-6 py-3 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#008069] text-white flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <h1 className="font-athletic text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111B21] dark:text-white whitespace-nowrap shrink-0">
              Mirex Football Hub
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenTransferAlerts && (
              <button
                type="button"
                onClick={onOpenTransferAlerts}
                aria-label="Transfer & Injury Alerts"
                title="Transfer & Injury Alerts"
                className="relative w-9 h-9 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadTransferAlertCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadTransferAlertCount > 9 ? '9+' : unreadTransferAlertCount}
                  </span>
                )}
              </button>
            )}

            {onOpenGoldModal && (
              <button
                type="button"
                onClick={onOpenGoldModal}
                className={`px-2.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isGoldActive
                    ? 'bg-amber-400 text-black'
                    : 'bg-[#F0F2F5] dark:bg-[#202C33] text-amber-600 dark:text-amber-400 hover:bg-amber-400/15'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isGoldActive ? 'GOLD' : 'Go Gold'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openLiveMatchesPage()}
              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span>{liveMatches.length > 0 ? `Live (${liveMatches.length})` : 'Live Scores'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void syncLiveWorldFeed(undefined, true);
                if (onRefreshLiveFootball) void onRefreshLiveFootball();
              }}
              disabled={liveSyncing}
              className="px-3.5 py-2 rounded-xl bg-[#008069] hover:bg-[#006B57] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${liveSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {liveSyncing ? 'Syncing Live...' : 'Sync Live'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenMirexAI('Give me live global football updates, top scores, and player analysis')
              }
              className="px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#00A884]" />
              <span className="hidden md:inline">Ask Mirex AI</span>
            </button>

            {onOpenContacts && (
              <button
                type="button"
                onClick={onOpenContacts}
                aria-label="Contacts"
                className="px-3 py-2 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B]/70 hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Contacts</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Open profile"
              className="w-9 h-9 rounded-full bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] flex items-center justify-center text-xs font-bold lg:hidden cursor-pointer shrink-0"
            >
              ME
            </button>
          </div>
        </div>
      </header>

      {/* REAL BREAKING Red Transfer / Injury Alert Banner */}
      {breakingBanner && (
        <button
          type="button"
          onClick={() => {
            if (onOpenTransferAlerts) onOpenTransferAlerts();
            else window.open(breakingBanner.url, '_blank', 'noopener,noreferrer');
          }}
          className="w-full text-left bg-red-600 hover:bg-red-700 text-white px-4 sm:px-6 py-2 text-xs shrink-0 cursor-pointer transition-colors"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2 py-0.5 rounded bg-white text-red-600 text-[10px] font-black uppercase tracking-wider shrink-0">
                BREAKING
              </span>
              <p className="truncate font-bold">{breakingBanner.headline}</p>
            </div>
            <span className="text-[11px] font-semibold text-white/90 shrink-0 hidden sm:inline">
              View Alerts →
            </span>
          </div>
        </button>
      )}

      {/* Real Live Match & News Wire Ticker */}
      <button
        type="button"
        onClick={() => openLiveMatchesPage()}
        className="w-full text-left bg-[#0F172A] dark:bg-[#080F14] hover:bg-[#16213A] text-white px-4 sm:px-6 py-2 text-xs border-b border-white/10 shrink-0 cursor-pointer transition-colors"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#25D366] shrink-0">
              <span className={`w-2 h-2 rounded-full ${liveMatches.length > 0 ? 'bg-rose-500 animate-ping' : 'bg-[#25D366]'}`} />
              {liveMatches.length > 0 ? 'Live Now' : updatedAgoLabel}
            </span>
            <span className="text-white/30" aria-hidden="true">|</span>
            <p className="truncate text-white/90 font-medium">
              {liveMatches.length > 0
                ? (() => {
                    const m = liveMatches[tickerIndex % liveMatches.length];
                    return `${m.league}: ${m.homeTeam} ${m.homeScore}-${m.awayScore} ${m.awayTeam} (${m.clock})`;
                  })()
                : allFootballNews.length > 0
                  ? allFootballNews[tickerIndex % allFootballNews.length].headline
                  : upcomingMatches.length > 0
                    ? `Next Fixture: ${upcomingMatches[0].homeTeam} vs ${upcomingMatches[0].awayTeam} (${upcomingMatches[0].league} · ${nextMatchCountdown || upcomingMatches[0].clock})`
                    : 'Fetching real-time football scores & news...'}
            </p>
          </div>
          <span className="text-[11px] font-semibold text-[#25D366] shrink-0 hidden sm:inline">
            Open Live Center →
          </span>
        </div>
      </button>

      {/* Offline Status Banner (Explicit "You are offline" + saved news indicator) */}
      {isOffline && (
        <div className="bg-amber-100 dark:bg-amber-950/60 border-b border-amber-300/60 dark:border-amber-700/40 text-amber-950 dark:text-amber-100 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 shrink-0">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You are offline · Showing saved football news, scores, tables &amp; fan groups.</span>
        </div>
      )}

      {/* Notification Banner */}
      {notificationBanner && (
        <div className="bg-[#008069] text-white px-4 py-2 text-xs font-semibold text-center flex items-center justify-center gap-2 shrink-0">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notificationBanner}</span>
        </div>
      )}

      {/* Main Scrollable Wide Workspace */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-6">
          {/* WORLDWIDE FOOTBALL ONLINE SEARCH BAR */}
          <section
            aria-label="Worldwide Football Search"
            className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#00A884] shrink-0" />
                <h2 className="text-sm font-bold text-[#111B21] dark:text-white">
                  Online Football Search · News, Live Scores, Fixtures &amp; Tables
                </h2>
              </div>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                {isOffline
                  ? 'You are offline — searches automatically show saved news & scores'
                  : 'Real-time search across global leagues, Uganda PL & YouTube highlights'}
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runWorldSearch();
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#667781] dark:text-[#8696A0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search live scores, fixtures, tables, news, or any player (e.g. Arsenal, KCCA, Lamine Yamal)..."
                  className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-white placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResult(null);
                      setSearchError(null);
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#667781] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={searching || !searchQuery.trim()}
                className="h-11 px-6 rounded-xl bg-[#00A884] hover:bg-[#008F6F] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{searching ? 'Searching...' : 'Search Online'}</span>
              </button>
            </form>

            {/* Scope Filter Controls & Quick Trending Topics */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {SEARCH_SCOPES.map((scope) => (
                  <button
                    key={scope.id}
                    type="button"
                    onClick={() => setSearchScope(scope.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      searchScope === scope.id
                        ? 'bg-[#111B21] dark:bg-white text-white dark:text-[#111B21]'
                        : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942]'
                    }`}
                  >
                    {scope.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
                <span className="text-xs text-[#667781] dark:text-[#8696A0] whitespace-nowrap shrink-0">
                  Quick Search:
                </span>
                {TRENDING_SEARCHES.slice(0, 4).map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => void runWorldSearch(topic)}
                    className="text-xs font-medium text-[#008069] dark:text-[#25D366] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </div>

            {/* #14 SEARCH - REAL: Live Matching Mirex Users & Real Mirex Groups */}
            {(realMatchingUsers.length > 0 || realMatchingGroups.length > 0) && (
              <div className="pt-3 border-t border-black/8 dark:border-white/10 grid grid-cols-1 md:grid-cols-2 gap-3">
                {realMatchingUsers.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#54656F] dark:text-[#8696A0]">
                      Real Mirex Users ({realMatchingUsers.length})
                    </p>
                    <div className="space-y-1.5">
                      {realMatchingUsers.map((u, idx) => (
                        <div
                          key={`${u.uid || u.displayName}_${idx}`}
                          className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#F8FAFC] dark:bg-[#172329] border border-black/6 dark:border-white/8"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              name={u.displayName}
                              photoUrl={u.photoUrl}
                              isOnline={u.isOnline}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#111B21] dark:text-white truncate">
                                {u.displayName}
                              </p>
                              <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                                {u.subtitle}
                              </p>
                            </div>
                          </div>
                          {u.uid && onStartPrivateChat && (
                            <button
                              type="button"
                              onClick={() => void onStartPrivateChat(u)}
                              className="px-3 py-1 rounded-lg bg-[#1DAA61] text-white text-xs font-bold shrink-0 cursor-pointer"
                            >
                              Chat
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {realMatchingGroups.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#54656F] dark:text-[#8696A0]">
                      Real Mirex Groups ({realMatchingGroups.length})
                    </p>
                    <div className="space-y-1.5">
                      {realMatchingGroups.map((g) => (
                        <div
                          key={g.id}
                          className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#F8FAFC] dark:bg-[#172329] border border-black/6 dark:border-white/8"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#111B21] dark:text-white truncate">
                              {g.title}
                            </p>
                            <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                              {g.subtitle}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (g.kind === 'conv') onOpenChat(g.conv.id);
                              else void handleJoinTeam(g.team);
                            }}
                            className="px-3 py-1 rounded-lg bg-[#008069] text-white text-xs font-bold shrink-0 cursor-pointer"
                          >
                            {g.kind === 'conv' ? 'Open' : 'Join'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Search Loading State */}
            {searching && (
              <div className="pt-3 border-t border-black/8 dark:border-white/10 space-y-3 animate-pulse">
                <div className="h-4 w-48 rounded bg-black/10 dark:bg-white/10" />
                <div className="h-3 w-full rounded bg-black/8 dark:bg-white/8" />
                <div className="h-3 w-5/6 rounded bg-black/8 dark:bg-white/8" />
              </div>
            )}

            {/* Friendly Offline / Quota Notice (Never shows raw JSON) */}
            {searchError && !searching && (
              <div className="pt-3 border-t border-black/8 dark:border-white/10">
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/60 dark:border-amber-700/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-medium">{searchError}</p>
                  <button
                    type="button"
                    onClick={() => void runWorldSearch(undefined, undefined, true)}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Retry Search
                  </button>
                </div>
              </div>
            )}

            {/* WORLDWIDE SEARCH RESULTS PANEL */}
            {searchResult && !searching && (
              <div className="pt-4 border-t border-black/8 dark:border-white/10 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs text-[#667781] dark:text-[#8696A0]">
                      <span>
                        {searchResult.isSavedFallback
                          ? isOffline
                            ? 'You are offline · Saved News & Scores'
                            : 'Saved Offline Football Data'
                          : searchResult.fromCache
                          ? 'Instant Cached Result'
                          : 'Live Online Result'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{searchResult.filter}</span>
                    </div>
                    <h3 className="text-lg font-bold text-[#111B21] dark:text-white">
                      {searchResult.query}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {onShareToChat && (
                      <button
                        type="button"
                        onClick={() =>
                          setSharePayload(
                            `⚽ Football World Search: ${searchResult.query}\n\n${searchResult.answer.slice(0, 700)}`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#00A884]" />
                        <span>Share to Chat</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMirexAI(
                          `Tell me more and answer follow-up questions about: ${searchResult.query}`
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ask Mirex AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchResult(null)}
                      aria-label="Close search results"
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#667781] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-7 space-y-4">
                    <div className="bg-[#F8FAFC] dark:bg-[#172329] rounded-xl border border-black/6 dark:border-white/8 p-4 sm:p-5">
                      {renderFormattedText(searchResult.answer)}
                    </div>

                    {searchResult.sources.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-[#54656F] dark:text-[#8696A0]">
                          Verified Online Sources ({searchResult.sources.length})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {searchResult.sources.map((src, idx) => (
                            <a
                              key={`${src.uri}_${idx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-black/8 dark:border-white/10 hover:border-[#00A884] bg-white dark:bg-[#172329] text-xs transition-colors"
                            >
                              <span className="truncate font-medium text-[#111B21] dark:text-[#E9EDEF]">
                                {src.title}
                              </span>
                              <ExternalLink className="w-3.5 h-3.5 text-[#00A884] shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {searchResult.relatedQueries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                          Related:
                        </span>
                        {searchResult.relatedQueries.map((rq) => (
                          <button
                            key={rq}
                            type="button"
                            onClick={() => void runWorldSearch(rq)}
                            className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] cursor-pointer"
                          >
                            {rq}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#54656F] dark:text-[#8696A0] flex items-center gap-1.5">
                          <Video className="w-4 h-4 text-rose-600" />
                          <span>YouTube Video Highlights</span>
                        </h4>
                        <a
                          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                            searchResult.query + ' football'
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline flex items-center gap-1"
                        >
                          <span>Open All</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <div className="space-y-2.5">
                        {searchResult.youtubeDiscovery.map((vid) => (
                          <a
                            key={vid.id}
                            href={vid.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-3 p-2.5 rounded-xl border border-black/8 dark:border-white/10 hover:border-rose-500/60 bg-white dark:bg-[#172329] transition-colors group"
                          >
                            <div className="w-24 h-16 rounded-lg bg-[#0F172A] relative overflow-hidden flex items-center justify-center shrink-0">
                              <img
                                src={FOOTBALL_HERO_IMAGE}
                                alt={vid.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover opacity-55 group-hover:scale-105 transition-transform"
                              />
                              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                                <div className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center shadow">
                                  <Play className="w-4 h-4 fill-white ml-0.5" />
                                </div>
                              </div>
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-xs font-bold text-[#111B21] dark:text-white line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400">
                                {vid.title}
                              </p>
                              <div className="flex items-center gap-1.5 text-[11px] text-[#667781] dark:text-[#8696A0]">
                                <span>{vid.channel}</span>
                                <span aria-hidden="true">·</span>
                                <span>{vid.tag}</span>
                              </div>
                            </div>
                            <ExternalLink className="w-3.5 h-3.5 text-[#667781] shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>

                    {matchingLocalPlayers.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-black/8 dark:border-white/10">
                        <p className="text-xs font-bold text-[#54656F] dark:text-[#8696A0]">
                          Matching Player Profiles
                        </p>
                        {matchingLocalPlayers.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPlayer(p)}
                            className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#172329] hover:bg-[#EFF3F7] dark:hover:bg-[#202C33] border border-black/6 dark:border-white/8 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-9 h-9 rounded-lg text-white font-athletic font-bold text-base flex items-center justify-center shrink-0"
                                style={{ backgroundColor: p.kitColor }}
                              >
                                {p.jerseyNumber}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate">
                                  {p.flag} {p.name}
                                </p>
                                <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                                  {p.currentOrIconicClub} ·{' '}
                                  {p.era === 'legend' ? 'Past Legend' : 'Current Star'}
                                </p>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[#667781] shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingLocalTeams.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-black/8 dark:border-white/10">
                        <p className="text-xs font-bold text-[#54656F] dark:text-[#8696A0]">
                          Matching Team Fan Groups
                        </p>
                        {matchingLocalTeams.map((team) => (
                          <div
                            key={team.id}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#172329] border border-black/6 dark:border-white/8"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedTeam(team)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <TeamCrestBadge team={team} size="sm" />
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate">{team.name}</p>
                                <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                                  {team.label} · {team.onlineFans.toLocaleString()} fans online
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleJoinTeam(team)}
                              className="px-3 py-1.5 rounded-lg bg-[#008069] text-white text-xs font-semibold cursor-pointer shrink-0"
                            >
                              Join
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 5-Tab Hub Navigation Bar */}
          <nav
            aria-label="Football hub sections"
            className="flex items-center gap-1.5 p-1.5 bg-white dark:bg-[#111B21] rounded-xl border border-black/8 dark:border-white/10 overflow-x-auto no-scrollbar"
          >
            {[
              { id: 'news' as HubTab, label: 'Live & News', icon: Flame },
              { id: 'matches' as HubTab, label: 'Matches & Scores', icon: Calendar },
              { id: 'players' as HubTab, label: 'Players & Legends', icon: Award },
              { id: 'tables' as HubTab, label: 'Tables & Stats', icon: Trophy },
              {
                id: 'chatlist' as HubTab,
                label: `Fan Chat Groups (${TEAM_CHAT_GROUPS.length})`,
                icon: Users,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-w-fit px-4 py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#008069] text-white'
                      : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* ==================== TAB 1: LIVE & NEWS (TAPPABLE EVERYTHING) ==================== */}
          {activeTab === 'news' && (
            <div className="space-y-6">
              {liveError && (
                <div className="bg-amber-50 dark:bg-amber-950/35 rounded-2xl border border-amber-300/60 dark:border-amber-700/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <span className="font-medium">{liveError}</span>
                  <button
                    type="button"
                    onClick={() => void syncLiveWorldFeed(undefined, true)}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Retry Sync
                  </button>
                </div>
              )}

              {liveFeed && (
                <section className="bg-white dark:bg-[#111B21] rounded-2xl border border-[#00A884]/35 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Radio className="w-4 h-4 text-[#00A884]" />
                      <h2 className="text-base font-bold text-[#111B21] dark:text-white">
                        {liveFeed.isSavedFallback
                          ? 'Saved Football News & Match Briefing'
                          : 'Live Global Football Briefing'}
                      </h2>
                      <span className="text-xs text-[#667781] dark:text-[#8696A0]">
                        · Synced{' '}
                        {new Date(liveFeed.syncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLiveFeed(null)}
                      className="text-xs font-semibold text-[#667781] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>

                  {renderFormattedText(liveFeed.briefing)}

                  {liveFeed.sources.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-black/8 dark:border-white/10">
                      {liveFeed.sources.slice(0, 5).map((src, i) => (
                        <a
                          key={i}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-medium hover:text-[#008069]"
                        >
                          <span className="truncate max-w-[180px]">{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Real Fan Rewards & Daily Quiz / Refer & Earn / Watch Ad Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {onOpenDailyQuiz && (
                  <button
                    type="button"
                    onClick={onOpenDailyQuiz}
                    className="p-3 rounded-2xl bg-white dark:bg-[#111B21] border border-black/8 dark:border-white/10 hover:border-[#1DAA61] flex items-center gap-3 text-left cursor-pointer transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#1DAA61]/15 text-[#1DAA61] flex items-center justify-center shrink-0">
                      <HelpCircle className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#111B21] dark:text-white truncate">
                        Daily 9 AM Quiz
                      </p>
                      <p className="text-[11px] font-semibold text-[#1DAA61] truncate">
                        +300 UGX · {rewardProfile?.quizStreak || 0}d streak
                      </p>
                    </div>
                  </button>
                )}

                {onOpenReferEarn && (
                  <button
                    type="button"
                    onClick={onOpenReferEarn}
                    className="p-3 rounded-2xl bg-white dark:bg-[#111B21] border border-black/8 dark:border-white/10 hover:border-[#1DAA61] flex items-center gap-3 text-left cursor-pointer transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#1DAA61]/15 text-[#1DAA61] flex items-center justify-center shrink-0">
                      <Gift className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#111B21] dark:text-white truncate">
                        Refer &amp; Earn Team
                      </p>
                      <p className="text-[11px] font-semibold text-[#1DAA61] truncate">
                        +500 UGX · {rewardProfile?.isCaptain ? 'Captain 10%' : `${rewardProfile?.referralCount || 0}/5 friends`}
                      </p>
                    </div>
                  </button>
                )}

                {onOpenGoldModal && (
                  <button
                    type="button"
                    onClick={onOpenGoldModal}
                    className="p-3 rounded-2xl bg-white dark:bg-[#111B21] border border-black/8 dark:border-white/10 hover:border-amber-500 flex items-center gap-3 text-left cursor-pointer transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                      <Crown className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#111B21] dark:text-white truncate">
                        {isGoldActive ? 'Mirex Gold Active' : 'Mirex Gold'}
                      </p>
                      <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
                        {isGoldActive ? 'Ad-Free + Gold Theme' : '5,000 UGX/mo · Ad-Free'}
                      </p>
                    </div>
                  </button>
                )}

                {!isGoldActive && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await triggerRealRewardedAd();
                      if (onNotify) onNotify(res.message);
                      else showToastBanner(res.message);
                    }}
                    className="p-3 rounded-2xl bg-white dark:bg-[#111B21] border border-black/8 dark:border-white/10 hover:border-[#008069] flex items-center gap-3 text-left cursor-pointer transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#008069]/12 text-[#008069] dark:text-[#25D366] flex items-center justify-center shrink-0">
                      <Play className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#111B21] dark:text-white truncate">
                        Watch Rewarded Ad
                      </p>
                      <p className="text-[11px] font-semibold text-[#667781] truncate">
                        Wallet: {(rewardProfile?.balanceUgx || 0).toLocaleString()} UGX
                      </p>
                    </div>
                  </button>
                )}
              </div>

              {/* Split Hero Spotlight + Tappable REAL Live Matches Card & Fan Polls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Tappable Hero Match Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => openLiveMatchesPage()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openLiveMatchesPage();
                    }
                  }}
                  className="lg:col-span-7 relative rounded-2xl overflow-hidden min-h-[280px] sm:min-h-[330px] border border-black/8 dark:border-white/10 hover:border-[#00A884] transition-colors cursor-pointer group text-left"
                >
                  <ResilientEditorialImage
                    src={FOOTBALL_HERO_IMAGE}
                    alt="Floodlit football stadium for live global match coverage"
                    className="w-full h-full object-cover absolute inset-0 group-hover:scale-[1.02] transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />
                  <div className="relative h-full p-5 sm:p-7 flex flex-col justify-end text-white space-y-3">
                    {(() => {
                      const spotlight = liveMatches[0] || upcomingMatches[0] || finishedMatches[0] || null;
                      return (
                        <>
                          <div className="flex items-center gap-2 text-xs text-white/80 font-medium">
                            <span className="text-[#25D366] font-bold">
                              {spotlight?.status === 'LIVE' ? '🔴 LIVE NOW' : spotlight ? spotlight.status : 'Live Football Center'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{spotlight?.league || 'ESPN Global Feed'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-tabular">{spotlight?.clock || updatedAgoLabel}</span>
                          </div>
                          <h2 className="font-athletic text-3xl sm:text-4xl font-extrabold leading-none tracking-tight text-balance">
                            {spotlight
                              ? `${spotlight.homeTeam} ${spotlight.status === 'UPCOMING' ? 'vs' : `${spotlight.homeScore} - ${spotlight.awayScore}`} ${spotlight.awayTeam}`
                              : 'Real-Time Football Scores, News & Fan Clubs'}
                          </h2>
                          <p className="text-xs sm:text-sm text-white/85 max-w-2xl leading-relaxed">
                            {spotlight
                              ? `${spotlight.venue || spotlight.league} · ${updatedAgoLabel}. Tap to inspect live match timeline, scorers, and real upcoming fixtures.`
                              : 'Connected to real ESPN Soccer scores, transfer alerts, and live league tables.'}
                          </p>
                        </>
                      );
                    })()}
                    <div
                      className="flex flex-wrap items-center gap-2.5 pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openLiveMatchesPage()}
                        className="px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1DAA61] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>Open Live Matches</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTeam(
                            resolveTeamGroupByName(
                              (liveMatches[0] || upcomingMatches[0])?.homeTeam || 'Arsenal FC'
                            )
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold backdrop-blur-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Club &amp; Fan Chat</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Column: REAL Live Matches Now (or Next Real Upcoming Match Countdown) */}
                <div className="lg:col-span-5 flex flex-col justify-between gap-4">
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 hover:border-[#00A884] transition-colors p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openLiveMatchesPage()}
                        className="flex items-center gap-2 text-left cursor-pointer group"
                      >
                        <span className={`w-2 h-2 rounded-full ${liveMatches.length > 0 ? 'bg-rose-500 animate-ping' : 'bg-[#1DAA61]'}`} />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#111B21] dark:text-white group-hover:text-[#008069] dark:group-hover:text-[#25D366]">
                          {liveMatches.length > 0 ? `Live Matches Now (${liveMatches.length})` : 'Real Live Scoreboard'}
                        </h3>
                      </button>
                      <span className="text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                        {updatedAgoLabel}
                      </span>
                    </div>

                    {liveMatches.length > 0 ? (
                      <div className="divide-y divide-black/6 dark:divide-white/8">
                        {liveMatches.slice(0, 4).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => openLiveMatchesPage()}
                            className="w-full py-2.5 first:pt-0 last:pb-0 space-y-1 text-left hover:bg-[#F6F8FA] dark:hover:bg-[#172329] rounded-lg px-1.5 -mx-1.5 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696A0]">
                              <span>{m.league}</span>
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400 font-tabular">
                                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                                {m.status} {m.clock}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-sm font-bold">
                              <span className="truncate">{m.homeTeam}</span>
                              <span className="px-2.5 py-0.5 rounded-md bg-[#0F172A] text-white font-tabular text-xs mx-2 shrink-0">
                                {m.homeScore} - {m.awayScore}
                              </span>
                              <span className="truncate text-right">{m.awayTeam}</span>
                            </div>
                            {(m.events || []).length > 0 && (
                              <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] truncate font-tabular">
                                {(m.events || []).map((ev) => `${ev.minute} ${ev.player}${ev.redCard ? ' 🟥' : ' ⚽'}`).join(' · ')}
                              </p>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="p-2.5 rounded-xl bg-[#F6F8FA] dark:bg-[#172329] text-xs">
                          <p className="font-bold text-[#111B21] dark:text-white">
                            No Live Matches Right Now
                            {nextMatchCountdown ? ` — Next Match in ${nextMatchCountdown}` : ''}
                          </p>
                          <p className="text-[11px] text-[#667781] dark:text-[#8696A0] mt-0.5">
                            Auto-refreshing every 20s from ESPN Soccer API
                          </p>
                        </div>
                        <div className="divide-y divide-black/6 dark:divide-white/8">
                          {(upcomingMatches.length > 0 ? upcomingMatches : finishedMatches).slice(0, 3).map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => openLiveMatchesPage()}
                              className="w-full py-2 first:pt-0 last:pb-0 text-left hover:bg-[#F6F8FA] dark:hover:bg-[#172329] rounded-lg px-1.5 -mx-1.5 cursor-pointer"
                            >
                              <div className="flex items-center justify-between text-[11px] text-[#667781]">
                                <span>{m.league}</span>
                                <span className="font-tabular">{m.clock}</span>
                              </div>
                              <div className="flex items-center justify-between text-xs font-bold mt-0.5">
                                <span className="truncate">{m.homeTeam}</span>
                                <span className="px-2 py-0.5 rounded bg-[#0F172A] text-white font-tabular mx-2 shrink-0">
                                  {m.status === 'UPCOMING' ? 'VS' : `${m.homeScore}-${m.awayScore}`}
                                </span>
                                <span className="truncate text-right">{m.awayTeam}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Interactive Fan Poll */}
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BarChart2 className="w-4 h-4 text-[#00A884]" />
                        <h3 className="text-xs font-bold text-[#111B21] dark:text-white">
                          Fan Poll · Arsenal vs Man City
                        </h3>
                      </div>
                      <span className="text-xs text-[#667781] dark:text-[#8696A0] font-tabular">
                        {(2480 + (pollVoted ? 1 : 0)).toLocaleString()} votes
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleVotePoll('arsenal')}
                        className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center justify-between ${
                          pollVoted === 'arsenal'
                            ? 'bg-[#008069] text-white border-[#008069]'
                            : 'bg-[#F6F8FA] dark:bg-[#202C33] border-black/8 dark:border-white/10 hover:border-[#008069]'
                        }`}
                      >
                        <span>Arsenal Win</span>
                        <span className="font-tabular">{pollVotes.arsenal}%</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVotePoll('city')}
                        className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center justify-between ${
                          pollVoted === 'city'
                            ? 'bg-[#008069] text-white border-[#008069]'
                            : 'bg-[#F6F8FA] dark:bg-[#202C33] border-black/8 dark:border-white/10 hover:border-[#008069]'
                        }`}
                      >
                        <span>Man City Win</span>
                        <span className="font-tabular">{pollVotes.city}%</span>
                      </button>
                    </div>

                    <div className="pt-2 border-t border-black/6 dark:border-white/8 space-y-2">
                      <p className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                        Greatest Football Legend Poll
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(['messi', 'pele', 'maradona', 'ronaldo'] as const).map((legendKey) => (
                          <button
                            key={legendKey}
                            type="button"
                            onClick={() => handleVoteGoat(legendKey)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold capitalize border transition-colors cursor-pointer flex items-center justify-between ${
                              goatVoted === legendKey
                                ? 'bg-[#111B21] dark:bg-white text-white dark:text-[#111B21] border-transparent'
                                : 'bg-[#F6F8FA] dark:bg-[#202C33] border-black/8 dark:border-white/10'
                            }`}
                          >
                            <span>{legendKey === 'pele' ? 'Pelé' : legendKey}</span>
                            <span className="font-tabular">{goatVotes[legendKey]}%</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Real Online Breaking News Cards from ESPN API */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#111B21] dark:text-white">
                    Real-Time Global Football News &amp; Transfers
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      void syncLiveWorldFeed(undefined, true);
                      if (onRefreshLiveFootball) void onRefreshLiveFootball();
                    }}
                    className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                  >
                    Refresh Online News
                  </button>
                </div>

                {allFootballNews.length === 0 ? (
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-8 text-center text-xs text-[#667781]">
                    Loading live football headlines &amp; transfer alerts from ESPN...
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    {allFootballNews.slice(0, 8).map((item) => (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-white dark:bg-[#111B21] rounded-2xl overflow-hidden border border-black/8 dark:border-white/10 hover:border-[#00A884] flex flex-col group transition-colors"
                      >
                        <div className="relative aspect-video bg-black/10 overflow-hidden">
                          <ResilientEditorialImage
                            src={item.imageUrl || FOOTBALL_HERO_IMAGE}
                            alt={item.headline}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs text-[#667781] dark:text-[#8696A0]">
                              <span
                                className={`font-semibold uppercase ${
                                  item.category === 'transfer'
                                    ? 'text-red-600'
                                    : item.category === 'injury'
                                      ? 'text-amber-600'
                                      : 'text-[#008069] dark:text-[#25D366]'
                                }`}
                              >
                                {item.category}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{item.league}</span>
                            </div>
                            <h3 className="text-sm font-bold leading-snug text-[#111B21] dark:text-white group-hover:text-[#008069] dark:group-hover:text-[#25D366] line-clamp-2">
                              {item.headline}
                            </h3>
                            <p className="text-xs text-[#54656F] dark:text-[#8696A0] line-clamp-2 leading-relaxed">
                              {item.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/6 dark:border-white/8">
                            <span className="text-xs font-semibold text-[#008069] dark:text-[#25D366] flex items-center gap-1">
                              <span>Read on ESPN</span>
                              <ExternalLink className="w-3 h-3" />
                            </span>
                            {onShareToChat && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setSharePayload(`📰 ${item.headline}\n${item.url}`);
                                }}
                                className="text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
                              >
                                Share
                              </button>
                            )}
                          </div>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Table Preview Card (Tappable -> Opens Full Table) + Quick Fan Groups Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Tappable League Table Preview Card */}
                <div className="lg:col-span-5 bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 hover:border-[#00A884] transition-colors overflow-hidden flex flex-col">
                  <button
                    type="button"
                    onClick={() => setShowFullTableModal(true)}
                    className="w-full px-5 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between text-left cursor-pointer hover:bg-[#F6F8FA] dark:hover:bg-[#172329]"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-[#111B21] dark:text-white">
                        {leagueData.label} Table
                      </h3>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                        Tap any club for Team Details or open Full Table
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#008069] dark:text-[#25D366] flex items-center gap-1 shrink-0">
                      <span>Full Table</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  <div className="divide-y divide-black/6 dark:divide-white/8 text-xs font-tabular flex-1">
                    {leagueData.rows.slice(0, 5).map((row) => (
                      <button
                        key={row.team}
                        type="button"
                        onClick={() => setSelectedTeam(resolveTeamGroupByName(row.team))}
                        className="w-full px-5 py-2.5 flex items-center justify-between hover:bg-[#F6F8FA] dark:hover:bg-[#172329] text-left cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 font-bold text-[#667781]">{row.position}</span>
                          <span className="font-sans font-bold text-[#111B21] dark:text-white truncate">
                            {row.team}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <span className="text-[#667781] dark:text-[#8696A0]">Pl {row.played}</span>
                          <span className="text-[#008069] dark:text-[#25D366] font-semibold">
                            {row.goalsDiff}
                          </span>
                          <span className="font-extrabold text-sm w-7 text-right">{row.points}</span>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="px-4 py-2.5 bg-[#F6F8FA] dark:bg-[#172329] border-t border-black/6 dark:border-white/8 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {(Object.keys(LEAGUE_META) as LeagueKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSelectedLeague(key)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                            selectedLeague === key
                              ? 'bg-[#008069] text-white'
                              : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          {LEAGUE_META[key].label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Official Fan Chat Groups Quick Launch Strip */}
                <div className="lg:col-span-7 bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-4 sm:p-5 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#111B21] dark:text-white">
                        Official Fan Chat Groups
                      </h3>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                        Arsenal, Man City, Liverpool, Chelsea, Man United, Real Madrid, Barça, KCCA, Vipers
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('chatlist')}
                      className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <span>All Groups</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {TEAM_CHAT_GROUPS.slice(0, 9).map((group) => (
                      <div
                        key={group.id}
                        className="rounded-xl border border-black/8 dark:border-white/10 hover:border-[#00A884] p-3 flex flex-col items-center text-center gap-2 bg-[#F8FAFC] dark:bg-[#172329] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedTeam(group)}
                          className="flex flex-col items-center gap-1.5 cursor-pointer group w-full"
                        >
                          <TeamCrestBadge team={group} size="sm" />
                          <p className="text-xs font-bold text-[#111B21] dark:text-white truncate w-full group-hover:text-[#008069]">
                            {group.shortName}
                          </p>
                          <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate w-full">
                            {group.label}
                          </p>
                        </button>
                        <div className="w-full flex items-center justify-between gap-1 pt-1 border-t border-black/6 dark:border-white/8">
                          <span className="text-[10px] font-semibold text-[#008069] dark:text-[#25D366] font-tabular">
                            {group.onlineFans.toLocaleString()} online
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleJoinTeam(group)}
                            className="px-2.5 py-1 rounded-md bg-[#008069] hover:bg-[#006B57] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Join
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Quick Spotlight: Famous Current & Past Legends Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#111B21] dark:text-white">
                    Featured Current Stars &amp; All-Time Legends
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('players')}
                    className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Browse All {FAMOUS_PLAYERS.length} Players</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {FAMOUS_PLAYERS.filter((p) =>
                    ['p_yamal', 'p_pele', 'p_okello', 'p_zidane'].includes(p.id)
                  ).map((player) => (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => setSelectedPlayer(player)}
                      className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 hover:border-[#00A884] p-4 text-left transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-10 h-10 rounded-xl text-white font-athletic font-bold text-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: player.kitColor }}
                        >
                          {player.jerseyNumber}
                        </span>
                        <span className="text-xs font-medium text-[#667781] dark:text-[#8696A0]">
                          {player.era === 'legend' ? 'Past Legend' : 'Current Star'}
                        </span>
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[#111B21] dark:text-white truncate">
                          {player.flag} {player.name}
                        </h3>
                        <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                          {player.currentOrIconicClub} · {player.position}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-black/6 dark:border-white/8 font-tabular">
                        <span>Goals: {player.careerStats.goals}</span>
                        <span className="text-[#008069] dark:text-[#25D366] font-semibold">
                          View Dossier
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: REAL LIVE MATCHES & FIXTURES ==================== */}
          {activeTab === 'matches' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${liveMatches.length > 0 ? 'bg-rose-500 animate-ping' : 'bg-[#1DAA61]'}`} />
                  <span className="text-xs font-bold text-[#111B21] dark:text-white">
                    {liveMatches.length > 0
                      ? `${liveMatches.length} Live Matches · ${updatedAgoLabel}`
                      : `No Live Matches Right Now${nextMatchCountdown ? ` · Next Match in ${nextMatchCountdown}` : ''} · ${updatedAgoLabel}`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {onRefreshLiveFootball && (
                    <button
                      type="button"
                      onClick={() => void onRefreshLiveFootball()}
                      className="px-3.5 py-2 rounded-lg bg-[#008069] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh Now</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void runWorldSearch('live football scores today worldwide', 'matches')
                    }
                    className="px-3.5 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#00A884]" />
                    <span>Search Live Scores</span>
                  </button>
                </div>
              </div>

              {liveMatches.length === 0 && upcomingMatches.length === 0 && finishedMatches.length === 0 ? (
                <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-8 text-center text-xs text-[#667781]">
                  Fetching real-time matches &amp; fixtures from ESPN Soccer API...
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {[...liveMatches, ...upcomingMatches, ...finishedMatches].slice(0, 24).map((m) => {
                    const homeGroup = resolveTeamGroupByName(m.homeTeam);
                    const awayGroup = resolveTeamGroupByName(m.awayTeam);
                    return (
                      <div
                        key={m.id}
                        className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 hover:border-[#00A884] p-5 flex flex-col justify-between space-y-4 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#008069] dark:text-[#25D366]">
                            {m.league}
                          </span>
                          {m.status === 'LIVE' || m.status === 'HT' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 font-tabular">
                              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                              {m.status} {m.clock}
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-[#54656F] dark:text-[#8696A0] font-tabular">
                              {m.status} · {m.clock}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-3 py-3 px-4 rounded-xl bg-[#F6F8FA] dark:bg-[#172329]">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-[#667781] dark:text-[#8696A0] font-tabular">
                              {m.homeShort}
                            </p>
                            <p className="text-sm font-bold truncate">{m.homeTeam}</p>
                          </div>

                          <div className="px-3.5 py-1.5 rounded-lg bg-[#0F172A] text-white font-athletic font-bold text-lg font-tabular shrink-0">
                            {m.status === 'UPCOMING' ? 'VS' : `${m.homeScore} - ${m.awayScore}`}
                          </div>

                          <div className="min-w-0 flex-1 text-right">
                            <p className="text-xs text-[#667781] dark:text-[#8696A0] font-tabular">
                              {m.awayShort}
                            </p>
                            <p className="text-sm font-bold truncate">{m.awayTeam}</p>
                          </div>
                        </div>

                        {(m.events || []).length > 0 && (
                          <p className="text-xs text-[#54656F] dark:text-[#8696A0] font-tabular">
                            {(m.events || []).map((ev) => `${ev.minute} ${ev.player}${ev.redCard ? ' 🟥' : ' ⚽'}`).join(' · ')}
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/6 dark:border-white/8 text-xs">
                          <span className="flex items-center gap-1 text-[#667781] dark:text-[#8696A0] truncate">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{m.venue || m.league}</span>
                          </span>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSelectedTeam(homeGroup)}
                              className="font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:text-[#008069] cursor-pointer"
                            >
                              {homeGroup.shortName}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedTeam(awayGroup)}
                              className="font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:text-[#008069] cursor-pointer"
                            >
                              {awayGroup.shortName}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: FAMOUS CURRENT & PAST PLAYERS ==================== */}
          {activeTab === 'players' && (
            <div className="space-y-5">
              <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[
                      { id: 'all' as const, label: `All Players (${FAMOUS_PLAYERS.length})` },
                      { id: 'current' as const, label: 'Current Stars' },
                      { id: 'legend' as const, label: 'Past Football Legends' },
                      { id: 'africa-uganda' as const, label: 'African & Ugandan Icons' },
                    ].map((era) => (
                      <button
                        key={era.id}
                        type="button"
                        onClick={() => setPlayerEraFilter(era.id)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          playerEraFilter === era.id
                            ? 'bg-[#008069] text-white'
                            : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1]'
                        }`}
                      >
                        {era.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-3.5 h-3.5 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={playerQuickFilter}
                        onChange={(e) => setPlayerQuickFilter(e.target.value)}
                        placeholder="Filter by player, club, or country..."
                        className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-xs focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/8">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(['All', 'Forward', 'Midfielder', 'Defender', 'Goalkeeper'] as const).map(
                      (pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => setPlayerPosFilter(pos)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                            playerPosFilter === pos
                              ? 'bg-[#111B21] dark:bg-white text-white dark:text-[#111B21]'
                              : 'text-[#667781] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          {pos}
                        </button>
                      )
                    )}
                  </div>

                  {playerQuickFilter.trim() && (
                    <button
                      type="button"
                      onClick={() => void runWorldSearch(playerQuickFilter.trim(), 'players')}
                      className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Search worldwide for &ldquo;{playerQuickFilter.trim()}&rdquo;</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredPlayers.length === 0 ? (
                <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-8 text-center space-y-3">
                  <p className="text-sm font-semibold">
                    No player in the quick list matched &ldquo;{playerQuickFilter}&rdquo;.
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Search any current or historical footballer in the world using Online Search.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void runWorldSearch(playerQuickFilter || 'famous football players', 'players')
                    }
                    className="px-4 py-2 rounded-xl bg-[#008069] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Search Worldwide for &ldquo;{playerQuickFilter || 'Player'}&rdquo;</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredPlayers.map((player) => (
                    <article
                      key={player.id}
                      onClick={() => setSelectedPlayer(player)}
                      className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 hover:border-[#00A884] p-5 flex flex-col justify-between space-y-4 transition-colors cursor-pointer"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-12 h-12 rounded-xl text-white font-athletic font-extrabold text-xl flex items-center justify-center shrink-0"
                              style={{ backgroundColor: player.kitColor }}
                            >
                              {player.jerseyNumber}
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-base font-bold text-[#111B21] dark:text-white truncate">
                                {player.flag} {player.name}
                              </h3>
                              <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                                {player.currentOrIconicClub}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[#008069] dark:text-[#25D366] whitespace-nowrap shrink-0">
                            {player.era === 'legend' ? 'Past Legend' : 'Current Star'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-[#667781] dark:text-[#8696A0]">
                          <span>{player.nationality}</span>
                          <span aria-hidden="true">·</span>
                          <span>{player.position}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">{player.activeYears}</span>
                        </div>

                        <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] line-clamp-2 leading-relaxed">
                          {player.bio}
                        </p>
                      </div>

                      <div className="space-y-3 pt-2 border-t border-black/6 dark:border-white/8">
                        <div className="grid grid-cols-3 gap-2 text-center font-tabular">
                          <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-lg py-2 px-1">
                            <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">Apps</p>
                            <p className="text-xs font-bold">{player.careerStats.appearances}</p>
                          </div>
                          <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-lg py-2 px-1">
                            <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">Goals</p>
                            <p className="text-xs font-bold">{player.careerStats.goals}</p>
                          </div>
                          <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-lg py-2 px-1">
                            <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">Trophies</p>
                            <p className="text-xs font-bold">{player.careerStats.trophies}</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-[#008069] dark:text-[#25D366]">
                            Open Full Bio &amp; Honours
                          </span>
                          <ChevronRight className="w-4 h-4 text-[#667781]" />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 4: MULTI-LEAGUE TABLES & SCORERS ==================== */}
          {activeTab === 'tables' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(Object.keys(LEAGUE_META) as LeagueKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedLeague(key)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedLeague === key
                          ? 'bg-[#008069] text-white'
                          : 'bg-white dark:bg-[#111B21] border border-black/8 dark:border-white/10 text-[#54656F] dark:text-[#AEBAC1]'
                      }`}
                    >
                      {LEAGUE_META[key].label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFullTableModal(true)}
                    className="px-3.5 py-2 rounded-lg bg-[#008069] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Open Full Table View
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runWorldSearch(`${leagueData.label} live standings table top scorers`, 'clubs')
                    }
                    className="px-3.5 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#00A884]" />
                    <span>Sync Online Table</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Standings Table (8 cols, every club row tappable -> opens Team Details) */}
                <div className="lg:col-span-8 bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-[#111B21] dark:text-white">
                        {leagueData.label} Standings
                      </h2>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                        {leagueData.region} · {leagueData.season} · Tap any club to open Team Details
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F6F8FA] dark:bg-[#172329] text-[11px] font-bold text-[#54656F] dark:text-[#8696A0] uppercase tracking-wider">
                          <th className="py-3 px-4">#</th>
                          <th className="py-3 px-4">Club</th>
                          <th className="py-3 px-3 text-right">Pl</th>
                          <th className="py-3 px-3 text-right">W</th>
                          <th className="py-3 px-3 text-right">D</th>
                          <th className="py-3 px-3 text-right">L</th>
                          <th className="py-3 px-3 text-right">GD</th>
                          <th className="py-3 px-4 text-right">Pts</th>
                          <th className="py-3 px-4 hidden sm:table-cell text-right">Form</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/6 dark:divide-white/8 text-xs font-tabular">
                        {leagueData.rows.map((row) => (
                          <tr
                            key={row.team}
                            onClick={() => setSelectedTeam(resolveTeamGroupByName(row.team))}
                            className={`transition-colors cursor-pointer ${
                              row.position === 1
                                ? 'bg-[#E7FCE3]/50 dark:bg-[#005C4B]/25 font-semibold hover:bg-[#D9FDD3]/70'
                                : 'hover:bg-[#F6F8FA] dark:hover:bg-[#172329]'
                            }`}
                          >
                            <td className="py-3 px-4 font-bold">{row.position}</td>
                            <td className="py-3 px-4 font-sans font-bold text-[#111B21] dark:text-white">
                              <span className="hover:text-[#008069] dark:hover:text-[#25D366]">
                                {row.team}
                              </span>
                              {row.position === 1 && (
                                <span className="ml-2 text-[11px] font-semibold text-[#008069] dark:text-[#25D366]">
                                  Leader
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right text-[#667781] dark:text-[#8696A0]">
                              {row.played}
                            </td>
                            <td className="py-3 px-3 text-right">{row.won}</td>
                            <td className="py-3 px-3 text-right">{row.drawn}</td>
                            <td className="py-3 px-3 text-right">{row.lost}</td>
                            <td className="py-3 px-3 text-right font-semibold text-[#008069] dark:text-[#25D366]">
                              {row.goalsDiff}
                            </td>
                            <td className="py-3 px-4 text-right font-extrabold text-sm">
                              {row.points}
                            </td>
                            <td className="py-3 px-4 hidden sm:table-cell">
                              <div className="flex items-center justify-end gap-1">
                                {row.form.map((f, idx) => (
                                  <span
                                    key={idx}
                                    className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${
                                      f === 'W'
                                        ? 'bg-emerald-600 text-white'
                                        : f === 'D'
                                        ? 'bg-slate-400 text-white'
                                        : 'bg-rose-600 text-white'
                                    }`}
                                  >
                                    {f}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Scorers Sidebar (4 cols) */}
                <div className="lg:col-span-4 bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#111B21] dark:text-white">
                      {leagueData.label} Top Scorers
                    </h3>
                    <span className="text-xs text-[#667781] dark:text-[#8696A0]">
                      Goals / Assists
                    </span>
                  </div>

                  <div className="divide-y divide-black/6 dark:divide-white/8">
                    {leagueData.scorers.map((scorer) => (
                      <button
                        key={scorer.player}
                        type="button"
                        onClick={() => {
                          const found = FAMOUS_PLAYERS.find((p) =>
                            p.name.toLowerCase().includes(scorer.player.toLowerCase())
                          );
                          if (found) setSelectedPlayer(found);
                          else void runWorldSearch(`${scorer.player} ${scorer.club} stats`, 'players');
                        }}
                        className="w-full py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8FA] dark:hover:bg-[#172329] rounded-lg px-1.5 -mx-1.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-bold flex items-center justify-center font-tabular shrink-0">
                            {scorer.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{scorer.player}</p>
                            <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                              {scorer.club}
                            </p>
                          </div>
                        </div>
                        <div className="text-right font-tabular shrink-0">
                          <span className="text-sm font-extrabold text-[#008069] dark:text-[#25D366]">
                            {scorer.goals}G
                          </span>
                          <span className="text-xs text-[#667781] dark:text-[#8696A0] ml-1.5">
                            {scorer.assists}A
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 5: OFFICIAL FAN CLUB CHAT GROUPS ==================== */}
          {activeTab === 'chatlist' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#111B21] dark:text-white">
                    Official Football Fan Chat Groups ({TEAM_CHAT_GROUPS.length})
                  </h2>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Send text, voice notes, photos, voice &amp; video calls, react ❤️🔥😂, reply, delete &amp; see who&apos;s online
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative flex-1 sm:w-60">
                    <Search className="w-3.5 h-3.5 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={teamFilter}
                      onChange={(e) => setTeamFilter(e.target.value)}
                      placeholder="Filter team chat groups..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-white dark:bg-[#111B21] border border-black/10 dark:border-white/10 text-xs focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => openInviteContactsForTeam(filteredTeams[0] || TEAM_CHAT_GROUPS[0])}
                    className="h-9 px-3.5 rounded-lg bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Invite from Contacts</span>
                  </button>
                </div>
              </div>

              {/* WhatsApp-Style Football Groups Chat List: Round Team Badge Pic + Green Online Dot + Team Name + Label + Last Message & Time */}
              <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-black/8 dark:border-white/10 overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {filteredTeams.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-sm font-semibold text-[#111B21] dark:text-white">
                      No team group matches &ldquo;{teamFilter}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => setTeamFilter('')}
                      className="text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                    >
                      Show all team chat groups
                    </button>
                  </div>
                ) : (
                  filteredTeams.map((group) => {
                    const matchedConv = conversations.find(
                      (c) => c.type === 'group' && c.title === group.name
                    );
                    const isOnline = group.onlineFans > 0;
                    const displayMessage =
                      matchedConv?.lastMessageText || group.lastMessage;
                    const displayTime = matchedConv
                      ? formatChatTime(matchedConv.lastMessageAt)
                      : group.lastMessageTime;
                    const unreadCount = matchedConv?.unreadCount || 0;

                    return (
                      <div
                        key={group.id}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#F3FAF6] dark:hover:bg-[#182229] transition-colors"
                      >
                        {/* Tapping the logo OR team row opens that team group chat */}
                        <button
                          type="button"
                          onClick={() => void handleJoinTeam(group)}
                          disabled={joiningGroup === group.id}
                          className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer group"
                        >
                          <TeamLogoAvatar
                            team={group}
                            size="lg"
                            showOnlineDot={isOnline}
                            className="group-hover:scale-[1.04] transition-transform"
                          />

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-[16px] font-bold text-[#111B21] dark:text-white truncate group-hover:text-[#008069] dark:group-hover:text-[#25D366]">
                                {group.name}
                              </h3>
                              <span
                                className={`text-[12px] font-tabular shrink-0 ${
                                  unreadCount > 0
                                    ? 'text-[#1DAA61] dark:text-[#25D366] font-bold'
                                    : 'text-[#667781] dark:text-[#8696A0]'
                                }`}
                              >
                                {displayTime}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                              <span className="text-xs font-semibold text-[#008069] dark:text-[#25D366] truncate">
                                {group.label}
                              </span>
                              <span className="text-[11px] text-[#667781] dark:text-[#8696A0] shrink-0 font-tabular">
                                · {group.onlineFans.toLocaleString()} online
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 mt-1">
                              <p className="text-[13px] text-[#54656F] dark:text-[#AEBAC1] truncate">
                                {joiningGroup === group.id
                                  ? `Opening ${group.name} chat...`
                                  : displayMessage}
                              </p>
                              {unreadCount > 0 && (
                                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25D366] text-[#053322] text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                                  {unreadCount > 99 ? '99+' : unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        {/* Compact Invite & Team Info Controls */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openInviteContactsForTeam(group)}
                            title={`Invite contacts to ${group.name}`}
                            aria-label={`Invite contacts to ${group.name}`}
                            className="w-9 h-9 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] text-[#008069] dark:text-[#25D366] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <UserPlus className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedTeam(group)}
                            title={`${group.name} squad & next match`}
                            aria-label={`View ${group.name} details`}
                            className="w-9 h-9 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-[#54656F] dark:text-[#AEBAC1] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================== MODAL 1: LIVE MATCHES PAGE ==================== */}
      {showLivePageModal && (
        <div
          onClick={() => setShowLivePageModal(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-athletic text-2xl font-extrabold leading-none truncate">
                    Live Matches &amp; Scores Center
                  </h2>
                  <p className="text-xs text-white/75 mt-0.5 truncate">
                    Real-time minutes, goal scorers, stadium updates &amp; live football news
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void syncLiveWorldFeed(undefined, true)}
                  disabled={liveSyncing}
                  className="px-3 py-1.5 rounded-lg bg-[#008069] hover:bg-[#006B57] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${liveSyncing ? 'animate-spin' : ''}`} />
                  <span>{liveSyncing ? 'Updating...' : 'Refresh Live'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLivePageModal(false)}
                  aria-label="Close live matches"
                  className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Focused Match Hero */}
              {focusedLiveMatch && (
                <div className="rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#172554] to-[#064E3B] text-white p-5 space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#25D366]">{focusedLiveMatch.competition}</span>
                    {renderMatchClock(focusedLiveMatch)}
                  </div>

                  <div className="grid grid-cols-3 items-center gap-3 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setShowLivePageModal(false);
                        setSelectedTeam(resolveTeamGroupByName(focusedLiveMatch.homeTeam));
                      }}
                      className="space-y-1 cursor-pointer hover:opacity-90"
                    >
                      <p className="font-athletic text-2xl sm:text-3xl font-extrabold">
                        {focusedLiveMatch.homeTeam}
                      </p>
                      <p className="text-[11px] text-white/75">Tap for Team Details</p>
                    </button>

                    <div className="py-2 px-4 rounded-xl bg-black/35 font-athletic text-3xl sm:text-4xl font-extrabold font-tabular">
                      {focusedLiveMatch.score}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowLivePageModal(false);
                        setSelectedTeam(resolveTeamGroupByName(focusedLiveMatch.awayTeam));
                      }}
                      className="space-y-1 cursor-pointer hover:opacity-90"
                    >
                      <p className="font-athletic text-2xl sm:text-3xl font-extrabold">
                        {focusedLiveMatch.awayTeam}
                      </p>
                      <p className="text-[11px] text-white/75">Tap for Team Details</p>
                    </button>
                  </div>

                  {focusedLiveMatch.liveEvents && focusedLiveMatch.liveEvents.length > 0 && (
                    <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-center gap-2 text-xs font-tabular">
                      <span className="text-white/70">Goal Scorers:</span>
                      {focusedLiveMatch.liveEvents.map((ev) => (
                        <span
                          key={ev}
                          className="px-2.5 py-1 rounded-lg bg-white/10 font-semibold"
                        >
                          ⚽ {ev}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                    <span className="flex items-center gap-1.5 text-white/80">
                      <MapPin className="w-3.5 h-3.5" />
                      {focusedLiveMatch.stadium}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const group = resolveTeamGroupByName(focusedLiveMatch.homeTeam);
                          setShowLivePageModal(false);
                          void handleJoinTeam(group);
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#25D366] text-[#052E16] font-bold cursor-pointer"
                      >
                        Join {resolveTeamGroupByName(focusedLiveMatch.homeTeam).shortName} Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowLivePageModal(false);
                          void runWorldSearch(
                            `${focusedLiveMatch.homeTeam} vs ${focusedLiveMatch.awayTeam} live score news`,
                            'matches'
                          );
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold cursor-pointer"
                      >
                        Search Live Match News
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* All REAL Live, Upcoming & Finished Matchday Scoreboard Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                    {liveMatches.length > 0
                      ? `Live Matches (${liveMatches.length}) & Today's Schedule`
                      : `No Live Matches Right Now${nextMatchCountdown ? ` — Next Match in ${nextMatchCountdown}` : ''}`}
                  </h3>
                  <span className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366]">
                    {updatedAgoLabel}
                  </span>
                </div>

                {liveMatches.length === 0 && upcomingMatches.length === 0 && finishedMatches.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#F8FAFC] dark:bg-[#172329] text-center text-xs text-[#667781]">
                    Loading live football scores from ESPN Soccer API...
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[...liveMatches, ...upcomingMatches, ...finishedMatches].slice(0, 14).map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-xl border border-black/8 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#172329] space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696A0]">
                          <span className="font-semibold text-[#008069] dark:text-[#25D366]">
                            {m.league}
                          </span>
                          {m.status === 'LIVE' || m.status === 'HT' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-rose-600 font-tabular">
                              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                              {m.status} {m.clock}
                            </span>
                          ) : (
                            <span className="font-tabular">{m.status} · {m.clock}</span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-sm font-bold">
                          <span className="truncate">{m.homeTeam}</span>
                          <span className="px-2.5 py-0.5 rounded bg-[#0F172A] text-white text-xs font-tabular mx-2 shrink-0">
                            {m.status === 'UPCOMING' ? 'VS' : `${m.homeScore} - ${m.awayScore}`}
                          </span>
                          <span className="truncate text-right">{m.awayTeam}</span>
                        </div>
                        {(m.events || []).length > 0 && (
                          <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] truncate font-tabular">
                            {(m.events || []).map((ev) => `${ev.minute} ${ev.player}${ev.redCard ? ' 🟥' : ' ⚽'}`).join(' · ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Real Live News & Updates Feed inside Live Page */}
              <div className="space-y-3 pt-2 border-t border-black/8 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#111B21] dark:text-white">
                    Live Football News Updates
                  </h3>
                  {isOffline && (
                    <span className="text-xs font-semibold text-amber-600 dark:text-amber-300">
                      You are offline
                    </span>
                  )}
                </div>

                {liveFeed && (
                  <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#172329] border border-black/8 dark:border-white/10">
                    {renderFormattedText(liveFeed.briefing)}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {allFootballNews.slice(0, 4).map((news) => (
                    <a
                      key={news.id}
                      href={news.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 p-3 rounded-xl border border-black/8 dark:border-white/10 hover:border-[#00A884] text-left"
                    >
                      <img
                        src={news.imageUrl || FOOTBALL_HERO_IMAGE}
                        alt={news.headline}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] uppercase">
                          {news.category} · {news.league}
                        </p>
                        <p className="text-xs font-bold line-clamp-2">{news.headline}</p>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: FULL NEWS DETAILS MODAL ==================== */}
      {selectedNews && (
        <div
          onClick={() => setSelectedNews(null)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="relative h-52 sm:h-64 bg-black shrink-0">
              <ResilientEditorialImage
                src={selectedNews.image}
                alt={selectedNews.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
              <button
                type="button"
                onClick={() => setSelectedNews(null)}
                aria-label="Close news details"
                className="absolute top-3.5 right-3.5 p-2 rounded-full bg-black/45 hover:bg-black/65 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="absolute bottom-4 left-5 right-5 text-white space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-white/85 font-medium">
                  <span className="text-[#25D366] font-bold">{selectedNews.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedNews.source}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedNews.time}</span>
                </div>
                <h2 className="font-athletic text-2xl sm:text-3xl font-extrabold leading-tight">
                  {selectedNews.title}
                </h2>
              </div>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div className="space-y-3 text-sm leading-relaxed text-[#1E293B] dark:text-[#D1D7DB]">
                {selectedNews.fullContent.map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>

              {selectedNews.keyHighlights.length > 0 && (
                <div className="rounded-xl bg-[#F6F8FA] dark:bg-[#172329] border border-black/6 dark:border-white/8 p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#008069] dark:text-[#25D366]">
                    Key Match &amp; Story Takeaways
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {selectedNews.keyHighlights.map((hl) => (
                      <li key={hl} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#00A884] mt-0.5 shrink-0" />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-black/8 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    const title = selectedNews.title;
                    setSelectedNews(null);
                    void runWorldSearch(title, 'matches');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#008069] hover:bg-[#006B57] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Live Online Updates</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const team = resolveTeamGroupByName(selectedNews.team);
                    setSelectedNews(null);
                    setSelectedTeam(team);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Open {selectedNews.team}</span>
                </button>

                {onShareToChat && (
                  <button
                    type="button"
                    onClick={() => {
                      const summaryText = `📰 ${selectedNews.title}\n\n${selectedNews.summary}`;
                      setSelectedNews(null);
                      setSharePayload(summaryText);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#00A884]" />
                    <span>Share to Chat</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const title = selectedNews.title;
                    setSelectedNews(null);
                    onOpenMirexAI(`Tell me full analysis on this football story: ${title}`);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#00A884]" />
                  <span>Ask Mirex AI</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: FULL LEAGUE TABLE MODAL ==================== */}
      {showFullTableModal && (
        <div
          onClick={() => setShowFullTableModal(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 bg-[#008069] text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="font-athletic text-2xl font-extrabold leading-none">
                  {leagueData.label} Full Table &amp; Scorers
                </h2>
                <p className="text-xs text-white/85 mt-0.5">
                  {leagueData.region} · {leagueData.season} · Tap any club for Team Details
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFullTableModal(false)}
                aria-label="Close full table"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-black/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(Object.keys(LEAGUE_META) as LeagueKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedLeague(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      selectedLeague === key
                        ? 'bg-[#111B21] dark:bg-white text-white dark:text-[#111B21]'
                        : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1]'
                    }`}
                  >
                    {LEAGUE_META[key].label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowFullTableModal(false);
                  void runWorldSearch(`${leagueData.label} live table standings`, 'clubs');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Live Online Table</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div className="overflow-x-auto rounded-xl border border-black/8 dark:border-white/10">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F6F8FA] dark:bg-[#172329] text-[11px] font-bold text-[#54656F] dark:text-[#8696A0] uppercase tracking-wider">
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Club</th>
                      <th className="py-3 px-3 text-right">Pl</th>
                      <th className="py-3 px-3 text-right">W</th>
                      <th className="py-3 px-3 text-right">D</th>
                      <th className="py-3 px-3 text-right">L</th>
                      <th className="py-3 px-3 text-right">GD</th>
                      <th className="py-3 px-4 text-right">Pts</th>
                      <th className="py-3 px-4 hidden sm:table-cell text-right">Form</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/6 dark:divide-white/8 text-xs font-tabular">
                    {leagueData.rows.map((row) => (
                      <tr
                        key={row.team}
                        onClick={() => {
                          setShowFullTableModal(false);
                          setSelectedTeam(resolveTeamGroupByName(row.team));
                        }}
                        className="hover:bg-[#E7FCE3]/45 dark:hover:bg-[#005C4B]/30 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-bold">{row.position}</td>
                        <td className="py-3 px-4 font-sans font-bold text-[#111B21] dark:text-white">
                          {row.team}
                        </td>
                        <td className="py-3 px-3 text-right">{row.played}</td>
                        <td className="py-3 px-3 text-right">{row.won}</td>
                        <td className="py-3 px-3 text-right">{row.drawn}</td>
                        <td className="py-3 px-3 text-right">{row.lost}</td>
                        <td className="py-3 px-3 text-right font-semibold text-[#008069] dark:text-[#25D366]">
                          {row.goalsDiff}
                        </td>
                        <td className="py-3 px-4 text-right font-extrabold text-sm">{row.points}</td>
                        <td className="py-3 px-4 hidden sm:table-cell">
                          <div className="flex items-center justify-end gap-1">
                            {row.form.map((f, idx) => (
                              <span
                                key={idx}
                                className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${
                                  f === 'W'
                                    ? 'bg-emerald-600 text-white'
                                    : f === 'D'
                                    ? 'bg-slate-400 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {leagueData.scorers.map((scorer) => (
                  <div
                    key={scorer.player}
                    className="p-3 rounded-xl bg-[#F6F8FA] dark:bg-[#172329] border border-black/6 dark:border-white/8 flex items-center justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        #{scorer.rank} {scorer.player}
                      </p>
                      <p className="text-[11px] text-[#667781] truncate">{scorer.club}</p>
                    </div>
                    <span className="text-xs font-extrabold text-[#008069] dark:text-[#25D366] font-tabular shrink-0">
                      {scorer.goals}G
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: TEAM DETAILS MODAL ==================== */}
      {selectedTeam && (() => {
        const standing = getTeamStandingSummary(selectedTeam);
        const nextMatch = getTeamNextMatch(selectedTeam);
        return (
          <div
            onClick={() => setSelectedTeam(null)}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-2xl w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div
                className="p-5 sm:p-6 text-white flex items-center justify-between gap-4 shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${selectedTeam.crestPrimary} 0%, ${selectedTeam.crestSecondary} 100%)`,
                }}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <TeamCrestBadge team={selectedTeam} size="lg" />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-white/85">
                      {selectedTeam.label} · {selectedTeam.league}
                    </p>
                    <h2 className="font-athletic text-3xl font-extrabold leading-none truncate">
                      {selectedTeam.name}
                    </h2>
                    <p className="text-xs text-white/90 truncate">
                      {selectedTeam.stadium} · {selectedTeam.onlineFans.toLocaleString()} fans online
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTeam(null)}
                  aria-label="Close team details"
                  className="p-2 rounded-full bg-black/25 hover:bg-black/40 text-white cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
                {/* Standing & Next Match */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="p-4 rounded-xl bg-[#F6F8FA] dark:bg-[#172329] border border-black/6 dark:border-white/8 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                      League Position
                    </p>
                    {standing ? (
                      <>
                        <p className="text-lg font-extrabold font-tabular text-[#008069] dark:text-[#25D366]">
                          #{standing.row.position} in {standing.league}
                        </p>
                        <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] font-tabular">
                          {standing.row.points} pts · {standing.row.won}W {standing.row.drawn}D{' '}
                          {standing.row.lost}L · GD {standing.row.goalsDiff}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm font-bold">{selectedTeam.league}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (nextMatch) {
                        setSelectedTeam(null);
                        openLiveMatchesPage(nextMatch);
                      }
                    }}
                    className="p-4 rounded-xl bg-[#F6F8FA] dark:bg-[#172329] border border-black/6 dark:border-white/8 hover:border-[#00A884] text-left space-y-1.5 cursor-pointer"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                      Featured Match
                    </p>
                    {nextMatch ? (
                      <>
                        <p className="text-sm font-bold truncate">
                          {nextMatch.homeTeam} {nextMatch.score} {nextMatch.awayTeam}
                        </p>
                        <p className="text-xs text-[#008069] dark:text-[#25D366] font-semibold">
                          {nextMatch.date} · {nextMatch.time} →
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[#667781]">
                        Check live fixtures for upcoming matchday dates
                      </p>
                    )}
                  </button>
                </div>

                {/* Squad Players */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                    Key Squad Players
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {selectedTeam.squadPlayers.map((playerName) => {
                      const profile = FAMOUS_PLAYERS.find((p) =>
                        p.name.toLowerCase().includes(playerName.toLowerCase())
                      );
                      return (
                        <button
                          key={playerName}
                          type="button"
                          onClick={() => {
                            setSelectedTeam(null);
                            if (profile) {
                              setSelectedPlayer(profile);
                            } else {
                              void runWorldSearch(
                                `${playerName} ${selectedTeam.name} stats news`,
                                'players'
                              );
                            }
                          }}
                          className="p-3 rounded-xl bg-[#F6F8FA] dark:bg-[#172329] hover:bg-[#E7FCE3]/60 dark:hover:bg-[#005C4B]/40 border border-black/6 dark:border-white/8 text-left transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-bold truncate">{playerName}</p>
                          <p className="text-[11px] text-[#008069] dark:text-[#25D366]">
                            {profile ? `${profile.position} · Dossier` : 'Search Stats →'}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-black/8 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      const team = selectedTeam;
                      setSelectedTeam(null);
                      void handleJoinTeam(team);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#008069] hover:bg-[#006B57] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Join {selectedTeam.shortName} Fan Group</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const team = selectedTeam;
                      setSelectedTeam(null);
                      openInviteContactsForTeam(team);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Invite from Contacts</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const name = selectedTeam.name;
                      setSelectedTeam(null);
                      void runWorldSearch(`${name} latest news squad next match`, 'clubs');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-[#00A884]" />
                    <span>Online Club News</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ==================== MODAL 5: INVITE FROM CONTACTS (FAN GROUPS) ==================== */}
      {inviteTeamTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invite from Contacts"
          onClick={() => setInviteTeamTarget(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-4 py-3.5 bg-[#008069] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamCrestBadge team={inviteTeamTarget} size="sm" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">Invite from Contacts</h3>
                  <p className="text-[11px] text-white/85 truncate">
                    {inviteTeamTarget.name} · {inviteTeamTarget.label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInviteTeamTarget(null)}
                aria-label="Close contacts invite"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-black/8 dark:border-white/10 space-y-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inviteSearch}
                    onChange={(e) => setInviteSearch(e.target.value)}
                    placeholder="Search contacts..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await onSyncPhoneContacts();
                    if (res.blockedByFrame) {
                      setInvitePhoneNotice(
                        'Open Mirex in your mobile browser tab to pick directly from your phonebook.'
                      );
                    } else if (!res.supported) {
                      setInvitePhoneNotice(
                        'Phone Contact Picker is supported on Android Chrome. You can also add contacts from the Contacts button.'
                      );
                    } else if (res.importedCount > 0) {
                      setInvitePhoneNotice(`Synced ${res.importedCount} phone contact(s).`);
                    }
                  }}
                  className="h-9 px-3 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Phone Contacts</span>
                </button>
              </div>

              {invitePhoneNotice && (
                <p className="text-[11px] text-[#008069] dark:text-[#25D366] bg-[#E7FCE3]/70 dark:bg-[#005C4B]/40 rounded-lg px-3 py-2">
                  {invitePhoneNotice}
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.05]">
              {filteredInviteContacts.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-semibold">No contacts yet</p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Tap Phone Contacts above or add contacts in Mirex Contacts to invite friends.
                  </p>
                </div>
              ) : (
                filteredInviteContacts.map((c) => {
                  const isChecked = inviteSelectedIds.has(c.id);
                  const online = Boolean(
                    c.linkedUid && isProfileOnline(peerProfiles[c.linkedUid])
                  );
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setInviteSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(c.id)) next.delete(c.id);
                          else next.add(c.id);
                          return next;
                        });
                      }}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F6F8FA] dark:hover:bg-[#172329] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={c.name}
                          photoUrl={c.photoUrl}
                          isOnline={online}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{c.name}</p>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                            {online
                              ? 'Online on Mirex'
                              : c.phone || c.email || 'Mirex contact'}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-[#00A884] border-[#00A884] text-white'
                            : 'border-[#8696A0]/50'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-3 border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInviteTeamTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#54656F] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={inviteSelectedIds.size === 0 || invitingContacts}
                onClick={() => void handleSendTeamInvites()}
                className="px-4 py-2 rounded-xl bg-[#008069] hover:bg-[#006B57] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {invitingContacts
                    ? 'Inviting...'
                    : `Invite to ${inviteTeamTarget.shortName} (${inviteSelectedIds.size})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 6: PLAYER DOSSIER MODAL ==================== */}
      {selectedPlayer && (
        <div
          onClick={() => setSelectedPlayer(null)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div
              className="p-5 sm:p-6 text-white flex items-start justify-between gap-4"
              style={{ backgroundColor: selectedPlayer.kitColor }}
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-black/25 backdrop-blur-xs flex items-center justify-center font-athletic font-extrabold text-3xl shrink-0">
                  #{selectedPlayer.jerseyNumber}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-white/85 font-medium">
                    {selectedPlayer.era === 'legend' ? 'Past Football Legend' : 'Current Football Star'} ·{' '}
                    {selectedPlayer.position} · {selectedPlayer.activeYears}
                  </div>
                  <h2 className="font-athletic text-3xl font-extrabold leading-none truncate">
                    {selectedPlayer.flag} {selectedPlayer.name}
                  </h2>
                  <p className="text-xs text-white/90 truncate">{selectedPlayer.currentOrIconicClub}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPlayer(null)}
                aria-label="Close player profile"
                className="p-2 rounded-full bg-black/20 hover:bg-black/35 text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-tabular">
                <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-xl p-3 text-center">
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">Appearances</p>
                  <p className="text-lg font-extrabold">{selectedPlayer.careerStats.appearances}</p>
                </div>
                <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-xl p-3 text-center">
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">Goals</p>
                  <p className="text-lg font-extrabold text-[#008069] dark:text-[#25D366]">
                    {selectedPlayer.careerStats.goals}
                  </p>
                </div>
                <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-xl p-3 text-center">
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    {selectedPlayer.careerStats.statLabel3}
                  </p>
                  <p className="text-lg font-extrabold">
                    {selectedPlayer.careerStats.assistsOrCleanSheets}
                  </p>
                </div>
                <div className="bg-[#F6F8FA] dark:bg-[#172329] rounded-xl p-3 text-center">
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">Honours</p>
                  <p className="text-lg font-extrabold">{selectedPlayer.careerStats.trophies}</p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                  Biography &amp; Legacy
                </h3>
                <p className="text-sm leading-relaxed text-[#1E293B] dark:text-[#D1D7DB]">
                  {selectedPlayer.bio}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                    Signature Playstyle
                  </h4>
                  <p className="text-xs leading-relaxed text-[#54656F] dark:text-[#AEBAC1]">
                    {selectedPlayer.signatureStyle}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                    Clubs Played For
                  </h4>
                  <p className="text-xs leading-relaxed font-medium text-[#111B21] dark:text-white">
                    {selectedPlayer.clubs.join(' → ')}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
                  Major Career Honours
                </h4>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {selectedPlayer.honours.map((honour) => (
                    <li
                      key={honour}
                      className="flex items-center gap-2 text-xs text-[#111B21] dark:text-[#E9EDEF]"
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{honour}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-black/8 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    const name = selectedPlayer.name;
                    setSelectedPlayer(null);
                    void runWorldSearch(`${name} career stats news trophies`, 'players');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#008069] hover:bg-[#006B57] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Globe className="w-4 h-4" />
                  <span>Live World Info &amp; Stats</span>
                </button>

                <a
                  href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                    selectedPlayer.youtubeQuery
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>Watch Highlights on YouTube</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    const name = selectedPlayer.name;
                    setSelectedPlayer(null);
                    onOpenMirexAI(`Tell me amazing facts and career highlights about ${name}`);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4 text-[#00A884]" />
                  <span>Ask Mirex AI</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 7: SHARE TO CHAT MODAL ==================== */}
      {sharePayload && onShareToChat && (
        <div
          onClick={() => setSharePayload(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#111B21] rounded-2xl border border-black/10 dark:border-white/15 shadow-xl overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="px-4 py-3 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#00A884]" />
                <span>Share Football Info to Chat</span>
              </h3>
              <button
                type="button"
                onClick={() => setSharePayload(null)}
                aria-label="Close share sheet"
                className="p-1 rounded-full text-[#667781] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 overflow-y-auto space-y-1">
              {conversations.length === 0 ? (
                <p className="text-xs text-[#667781] text-center py-6">
                  Join a team chat or start a chat first to share updates.
                </p>
              ) : (
                conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    disabled={sharingConvId === conv.id}
                    onClick={async () => {
                      setSharingConvId(conv.id);
                      try {
                        await onShareToChat(conv.id, sharePayload);
                        setSharePayload(null);
                        onOpenChat(conv.id);
                      } finally {
                        setSharingConvId(null);
                      }
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] text-left cursor-pointer"
                  >
                    <span className="text-sm font-semibold truncate">{conv.title}</span>
                    <Send className="w-4 h-4 text-[#00A884] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
