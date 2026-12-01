import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { safeId } from '../lib/mediaUtils';
import type { MoMoProvider, PaymentGatewayId } from '../lib/paymentApi';
import type {
  DailyQuizQuestion,
  GroupFanAward,
  LiveMatchItem,
  LiveNewsItem,
  LiveStandingItem,
  Message,
  ReferralRecord,
  RewardLedgerEntry,
  RewardProfile,
  UserPublic,
  WeeklyFanRank,
  WorldFriendRequest,
  WorldInterest,
  WorldProfile,
  WorldRoomInfo,
  WorldRoomMessage,
} from '../types/mirex';

export const WORLD_ROOMS: WorldRoomInfo[] = [
  {
    id: 'world_football',
    title: 'Football Fans World',
    subtitle: 'Match banter, Premier League, UCL & Uganda Cranes worldwide',
    badge: '⚽',
    interest: 'Football',
  },
  {
    id: 'world_music',
    title: 'Music Lovers',
    subtitle: 'Afrobeat, Ugandan hits, Amapiano & global playlists',
    badge: '🎵',
    interest: 'Music',
  },
  {
    id: 'world_movies',
    title: 'Movie Lovers',
    subtitle: 'Cinema reviews, Nollywood, Hollywood & series talk',
    badge: '🎬',
    interest: 'Movies',
  },
  {
    id: 'world_jazz',
    title: 'Jazz & Chill',
    subtitle: 'Late-night jazz, acoustic sessions & calm conversations',
    badge: '🎷',
    interest: 'Jazz',
  },
  {
    id: 'world_uganda',
    title: 'Uganda Meets World',
    subtitle: 'Connect Kampala & diaspora friends with fans everywhere',
    badge: '🇺🇬',
    interest: 'Uganda',
  },
];

export const WORLD_COUNTRIES = [
  { code: 'UG', name: 'Uganda', flag: '🇺🇬' },
  { code: 'KE', name: 'Kenya', flag: '🇰🇪' },
  { code: 'TZ', name: 'Tanzania', flag: '🇹🇿' },
  { code: 'RW', name: 'Rwanda', flag: '🇷🇼' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭' },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'AE', name: 'UAE', flag: '🇦🇪' },
];

export const WORLD_INTERESTS: WorldInterest[] = ['Football', 'Music', 'Movies', 'Jazz'];

const toMillis = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toMillis?: () => number }).toMillis === 'function') {
    return (v as { toMillis: () => number }).toMillis();
  }
  return Date.now();
};

export function getMondayWeekInfo(offsetWeeks = 0): {
  weekKey: string;
  startMs: number;
  endMs: number;
} {
  const now = new Date();
  const day = now.getDay(); // 0 = Sun, 1 = Mon
  const diffToMon = (day === 0 ? -6 : 1 - day) + offsetWeeks * 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon, 0, 0, 0, 0);
  const end = new Date(start.getTime() + 7 * 86400 * 1000);
  const weekKey = `${start.getFullYear()}_W${String(start.getMonth() + 1).padStart(2, '0')}${String(start.getDate()).padStart(2, '0')}`;
  return { weekKey, startMs: start.getTime(), endMs: end.getTime() };
}

export function computeGroupWeeklyStats(params: {
  messages: Message[];
  currentUid: string;
  profilesByUid: Record<string, { displayName: string; photoUrl: string }>;
  offsetWeeks?: number;
}): {
  weekKey: string;
  rankings: WeeklyFanRank[];
  leader: WeeklyFanRank | null;
  myRank: WeeklyFanRank | null;
  messagesToLead: number;
} {
  const { weekKey, startMs, endMs } = getMondayWeekInfo(params.offsetWeeks || 0);
  const counts = new Map<string, { uid: string; displayName: string; photoUrl: string; count: number }>();

  for (const m of params.messages) {
    if (m.deletedForEveryone || m.type === 'call') continue;
    if (m.createdAt < startMs || m.createdAt >= endMs) continue;
    if (!m.senderId) continue;
    const prev = counts.get(m.senderId);
    const prof = params.profilesByUid[m.senderId];
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(m.senderId, {
        uid: m.senderId,
        displayName: prof?.displayName || m.senderName || 'Fan',
        photoUrl: prof?.photoUrl || '',
        count: 1,
      });
    }
  }

  const rankings: WeeklyFanRank[] = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .map((entry, idx) => ({
      uid: entry.uid,
      displayName: entry.displayName,
      photoUrl: entry.photoUrl,
      messageCount: entry.count,
      rank: idx + 1,
    }));

  const leader = rankings[0] || null;
  const myRank = rankings.find((r) => r.uid === params.currentUid) || null;
  const myCount = myRank?.messageCount || 0;
  const messagesToLead = leader && leader.uid !== params.currentUid
    ? Math.max(1, leader.messageCount - myCount + 1)
    : 0;

  return { weekKey, rankings, leader, myRank, messagesToLead };
}

export function useRewardsAndWorld(params: {
  firebaseUser: User | null;
  currentUid: string;
  userPublic: UserPublic;
  notify: (msg: string) => void;
}) {
  const { firebaseUser, currentUid, userPublic, notify } = params;

  const [rewardProfile, setRewardProfile] = useState<RewardProfile | null>(null);
  const [ledger, setLedger] = useState<RewardLedgerEntry[]>([]);
  const [teamReferrals, setTeamReferrals] = useState<ReferralRecord[]>([]);
  const [groupFanAwards, setGroupFanAwards] = useState<GroupFanAward[]>([]);
  const [goldMapByUid, setGoldMapByUid] = useState<Record<string, boolean>>({});

  // Live Football & Transfer Alerts (hydrated from cache immediately, refreshed in background)
  const [cachedFootball] = useState<{
    liveMatches?: LiveMatchItem[];
    upcomingMatches?: LiveMatchItem[];
    finishedMatches?: LiveMatchItem[];
    standings?: LiveStandingItem[];
    transferAlerts?: LiveNewsItem[];
    allFootballNews?: LiveNewsItem[];
    breakingBanner?: LiveNewsItem | null;
    footballSyncedAt?: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('mirex_football_cache_v1');
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  });
  const [liveMatches, setLiveMatches] = useState<LiveMatchItem[]>(
    () => (Array.isArray(cachedFootball?.liveMatches) ? cachedFootball.liveMatches : [])
  );
  const [upcomingMatches, setUpcomingMatches] = useState<LiveMatchItem[]>(
    () => (Array.isArray(cachedFootball?.upcomingMatches) ? cachedFootball.upcomingMatches : [])
  );
  const [finishedMatches, setFinishedMatches] = useState<LiveMatchItem[]>(
    () => (Array.isArray(cachedFootball?.finishedMatches) ? cachedFootball.finishedMatches : [])
  );
  const [standings, setStandings] = useState<LiveStandingItem[]>(
    () => (Array.isArray(cachedFootball?.standings) ? cachedFootball.standings : [])
  );
  const [standingsLeague, setStandingsLeague] = useState<string>('eng.1');
  const [transferAlerts, setTransferAlerts] = useState<LiveNewsItem[]>(
    () => (Array.isArray(cachedFootball?.transferAlerts) ? cachedFootball.transferAlerts : [])
  );
  const [allFootballNews, setAllFootballNews] = useState<LiveNewsItem[]>(
    () => (Array.isArray(cachedFootball?.allFootballNews) ? cachedFootball.allFootballNews : [])
  );
  const [breakingBanner, setBreakingBanner] = useState<LiveNewsItem | null>(
    () => cachedFootball?.breakingBanner || null
  );
  const [footballSyncedAt, setFootballSyncedAt] = useState<number>(
    () => Number(cachedFootball?.footballSyncedAt || 0)
  );
  const [footballApiError, setFootballApiError] = useState<string>('');
  const [standingsApiError, setStandingsApiError] = useState<string>('');
  const [unreadTransferAlertCount, setUnreadTransferAlertCount] = useState<number>(0);
  const [transferPushEnabled, setTransferPushEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mirex_transfer_push') === '1';
    } catch {
      return false;
    }
  });
  const seenBreakingIdRef = useRef<string>(
    (() => {
      try {
        return localStorage.getItem('mirex_last_breaking_id') || '';
      } catch {
        return '';
      }
    })()
  );

  // Daily Quiz State
  const [dailyQuiz, setDailyQuiz] = useState<DailyQuizQuestion | null>(null);
  const [quizLoading, setQuizLoading] = useState<boolean>(false);
  const [quizError, setQuizError] = useState<string>('');

  // Mirex World Room State
  const [activeWorldRoomId, setActiveWorldRoomId] = useState<string>(WORLD_ROOMS[0].id);
  const [worldProfiles, setWorldProfiles] = useState<WorldProfile[]>([]);
  const [worldMessages, setWorldMessages] = useState<WorldRoomMessage[]>([]);
  const [worldFriendRequests, setWorldFriendRequests] = useState<WorldFriendRequest[]>([]);
  const [worldFollowingIds, setWorldFollowingIds] = useState<Set<string>>(new Set());

  const isGoldActive = useMemo(() => {
    if (!rewardProfile) return false;
    return rewardProfile.isGold && (rewardProfile.goldExpiresAt === 0 || rewardProfile.goldExpiresAt > Date.now());
  }, [rewardProfile]);

  // 1. Live Transfer News + Live Football Matches Polling (every 20s)
  const refreshLiveFootball = useCallback(async (leagueOverride?: string) => {
    const targetLeague = leagueOverride || standingsLeague;
    try {
      const [liveResp, newsResp] = await Promise.all([
        fetch(`/api/football/live-data?league=${encodeURIComponent(targetLeague)}`),
        fetch('/api/football/transfers'),
      ]);
      let liveData: {
        liveMatches?: LiveMatchItem[];
        upcomingMatches?: LiveMatchItem[];
        finishedMatches?: LiveMatchItem[];
        standings?: LiveStandingItem[];
        standingsError?: string;
        apiError?: string;
        syncedAt?: number;
      } = {};
      try {
        liveData = (await liveResp.json()) as typeof liveData;
      } catch {
        liveData = {};
      }

      if (!liveResp.ok) {
        const isStaticMissing = liveResp.status === 404 && !liveData.apiError;
        setFootballApiError(
          liveData.apiError ||
            (isStaticMissing
              ? 'Live football API server is not connected on this static host.'
              : `API-Football request failed (HTTP ${liveResp.status})`)
        );
        setLiveMatches([]);
        setUpcomingMatches([]);
        setFinishedMatches([]);
        setStandings(liveData.standings || []);
        setStandingsApiError(liveData.standingsError || '');
      } else {
        setFootballApiError(liveData.apiError || '');
        setStandingsApiError(liveData.standingsError || '');
        const enrichMatch = (m: LiveMatchItem): LiveMatchItem => ({
          ...m,
          league: m.leagueName || m.league || 'Football',
          clock: m.minute || m.clock || '0\'',
          startTimeMs: m.kickoffIso ? new Date(m.kickoffIso).getTime() : Date.now(),
          events: m.events || [],
          homeShort: m.homeShort || m.homeTeam.slice(0, 3).toUpperCase(),
          awayShort: m.awayShort || m.awayTeam.slice(0, 3).toUpperCase(),
        });

        const nextLive = (liveData.liveMatches || []).filter((m) => m.status === 'LIVE').map(enrichMatch);
        const nextUpcoming = (liveData.upcomingMatches || []).map(enrichMatch);
        const nextFinished = (liveData.finishedMatches || []).map(enrichMatch);
        const nextStandings = liveData.standings || [];
        const nextSyncedAt = liveData.syncedAt || Date.now();
        setLiveMatches(nextLive);
        setUpcomingMatches(nextUpcoming);
        setFinishedMatches(nextFinished);
        setStandings(nextStandings);
        setFootballSyncedAt(nextSyncedAt);
        try {
          localStorage.setItem(
            'mirex_football_cache_v1',
            JSON.stringify({
              liveMatches: nextLive,
              upcomingMatches: nextUpcoming.slice(0, 20),
              finishedMatches: nextFinished.slice(0, 20),
              standings: nextStandings,
              footballSyncedAt: nextSyncedAt,
            })
          );
        } catch {
          // Ignore quota errors
        }
      }
      if (newsResp.ok) {
        const newsData = (await newsResp.json()) as {
          breakingAlert?: LiveNewsItem | null;
          alerts?: LiveNewsItem[];
          allNews?: LiveNewsItem[];
        };
        const alerts = newsData.alerts || [];
        setTransferAlerts(alerts);
        setAllFootballNews(newsData.allNews || []);
        const top = newsData.breakingAlert || null;
        setBreakingBanner(top);

        if (top && top.id && top.id !== seenBreakingIdRef.current) {
          seenBreakingIdRef.current = top.id;
          try {
            localStorage.setItem('mirex_last_breaking_id', top.id);
          } catch {
            // Ignore
          }
          setUnreadTransferAlertCount((prev) => Math.max(1, prev + 1));
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted' &&
            localStorage.getItem('mirex_transfer_push') === '1'
          ) {
            try {
              new Notification(
                top.category === 'injury' ? '🚨 Mirex Injury Alert' : '🚨 Mirex Transfer Breaking',
                {
                  body: top.headline,
                  tag: `mirex-transfer-${top.id}`,
                }
              );
            } catch {
              // Ignore browser restriction
            }
          }
        }
      }
    } catch (err: unknown) {
      setFootballApiError(
        err instanceof Error ? err.message : 'Unable to reach live football API server.'
      );
    }
  }, [standingsLeague]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void refreshLiveFootball();
    }, 2500);
    const timer = window.setInterval(() => {
      void refreshLiveFootball();
    }, 60_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [refreshLiveFootball]);

  const toggleTransferPush = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notify('Browser notifications are not supported on this device.');
      return;
    }
    if (!transferPushEnabled) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        notify('Enable notification permission in browser settings for real transfer alerts.');
        return;
      }
      localStorage.setItem('mirex_transfer_push', '1');
      setTransferPushEnabled(true);
      notify('Real Transfer & Injury Push Alerts enabled!');
    } else {
      localStorage.setItem('mirex_transfer_push', '0');
      setTransferPushEnabled(false);
      notify('Transfer push alerts paused.');
    }
  }, [transferPushEnabled, notify]);

  const clearUnreadTransferAlerts = useCallback(() => {
    setUnreadTransferAlertCount(0);
  }, []);

  // 2. Daily 9 AM Quiz Fetch (with deterministic static-host fallback for Netlify)
  const fetchDailyQuiz = useCallback(async () => {
    setQuizLoading(true);
    setQuizError('');
    try {
      const r = await fetch('/api/quiz/daily');
      const contentType = r.headers.get('content-type') || '';
      if (r.ok && contentType.includes('application/json')) {
        const d = (await r.json()) as DailyQuizQuestion & { error?: string };
        if (d.question) {
          setDailyQuiz(d);
          return;
        }
      }
      // Static hosting fallback (Netlify): deterministic daily question by UTC date
      const todayKey = new Date().toISOString().slice(0, 10);
      const pool: Array<Pick<DailyQuizQuestion, 'question' | 'options' | 'correctIndex' | 'category' | 'explanation'>> = [
        {
          question: 'Which Ugandan club won the most Uganda Premier League titles in history?',
          options: ['SC Villa', 'KCCA FC', 'Express FC', 'Vipers SC'],
          correctIndex: 0,
          category: 'Uganda Premier League',
          explanation: 'SC Villa (Jogoos) hold the all-time Uganda Premier League title record.',
        },
        {
          question: 'Who is the all-time top goalscorer in the UEFA Champions League?',
          options: ['Lionel Messi', 'Cristiano Ronaldo', 'Robert Lewandowski', 'Karim Benzema'],
          correctIndex: 1,
          category: 'UEFA Champions League',
          explanation: 'Cristiano Ronaldo leads the all-time UEFA Champions League scoring chart.',
        },
        {
          question: 'Which club completed an unbeaten Premier League season in 2003–04 ("The Invincibles")?',
          options: ['Manchester United', 'Chelsea', 'Arsenal', 'Liverpool'],
          correctIndex: 2,
          category: 'Premier League',
          explanation: 'Arsenal went all 38 Premier League matches unbeaten in 2003–04.',
        },
        {
          question: 'Which nation won the most FIFA World Cup tournaments?',
          options: ['Germany', 'Argentina', 'Italy', 'Brazil'],
          correctIndex: 3,
          category: 'FIFA World Cup',
          explanation: 'Brazil has lifted the FIFA World Cup trophy 5 times.',
        },
        {
          question: 'Which stadium is home to Vipers SC in Uganda?',
          options: ["St. Mary's Stadium-Kitende", 'Lugogo Stadium', 'Wankulukuku', 'Namboole'],
          correctIndex: 0,
          category: 'Uganda Premier League',
          explanation: "Vipers SC play their home matches at St. Mary's Stadium in Kitende.",
        },
      ];
      const daySeed = todayKey.split('-').reduce((sum, part) => sum + Number(part || 0), 0);
      const pick = pool[daySeed % pool.length];
      const nextMidnight = new Date();
      nextMidnight.setUTCHours(24, 9, 0, 0);
      setDailyQuiz({
        ...pick,
        dateKey: todayKey,
        sourceLabel: 'Mirex Daily Quiz',
        sourceUrl: '',
        unlockLabel: 'Daily 9:00 AM',
        nextUnlockMs: nextMidnight.getTime(),
      });
    } catch {
      setQuizError('Unable to load daily quiz right now.');
    } finally {
      setQuizLoading(false);
    }
  }, []);

  // 3. Firestore Listeners for Rewards, Referrals, Gold Badges & Fan Awards
  useEffect(() => {
    if (!firebaseUser) {
      setRewardProfile(null);
      setLedger([]);
      setTeamReferrals([]);
      return;
    }

    const uid = firebaseUser.uid;
    const profileRef = doc(db, 'rewards_profiles', uid);

    const ensureProfile = async () => {
      try {
        const snap = await getDoc(profileRef);
        if (!snap.exists()) {
          await setDoc(profileRef, {
            uid,
            displayName: (userPublic.displayName || firebaseUser.displayName || 'Mirex Fan').slice(0, 80),
            photoUrl: (userPublic.photoUrl || firebaseUser.photoURL || '').slice(0, 300000),
            balanceUgx: 0,
            totalEarnedUgx: 0,
            commissionEarnedUgx: 0,
            quizStreak: 0,
            lastQuizDate: '',
            referralCount: 0,
            isCaptain: false,
            referredBy: '',
            isGold: false,
            goldExpiresAt: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `rewards_profiles/${uid}`);
      }
    };
    void ensureProfile();

    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setRewardProfile({
          uid: d.uid,
          displayName: d.displayName || 'Mirex Fan',
          photoUrl: d.photoUrl || '',
          balanceUgx: Number(d.balanceUgx || 0),
          totalEarnedUgx: Number(d.totalEarnedUgx || 0),
          commissionEarnedUgx: Number(d.commissionEarnedUgx || 0),
          quizStreak: Number(d.quizStreak || 0),
          lastQuizDate: d.lastQuizDate || '',
          referralCount: Number(d.referralCount || 0),
          isCaptain: Boolean(d.isCaptain),
          referredBy: d.referredBy || '',
          isGold: Boolean(d.isGold),
          goldExpiresAt: Number(d.goldExpiresAt || 0),
          goldPaymentRef: d.goldPaymentRef || '',
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `rewards_profiles/${uid}`)
    );

    const unsubAllGold = onSnapshot(
      query(collection(db, 'rewards_profiles'), where('isGold', '==', true), limit(100)),
      (snap) => {
        const next: Record<string, boolean> = {};
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data();
          const exp = Number(d.goldExpiresAt || 0);
          if (d.isGold && (exp === 0 || exp > Date.now())) {
            next[d.uid] = true;
          }
        });
        setGoldMapByUid(next);
      },
      () => {}
    );

    const unsubLedger = onSnapshot(
      query(collection(db, 'rewards_ledger'), where('uid', '==', uid), limit(50)),
      (snap) => {
        const items = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              uid: d.uid,
              type: d.type,
              amountUgx: Number(d.amountUgx || 0),
              description: d.description || '',
              relatedUid: d.relatedUid || '',
              createdAt: toMillis(d.createdAt),
            } as RewardLedgerEntry;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setLedger(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rewards_ledger')
    );

    const unsubTeam = onSnapshot(
      query(collection(db, 'referrals'), where('captainUid', '==', uid), limit(100)),
      (snap) => {
        const items = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              captainUid: d.captainUid,
              referredUid: d.referredUid,
              referredName: d.referredName || 'Friend',
              referredPhotoUrl: d.referredPhotoUrl || '',
              signupBonusUgx: Number(d.signupBonusUgx || 500),
              teamMemberEarningsUgx: Number(d.teamMemberEarningsUgx || 0),
              captainCommissionUgx: Number(d.captainCommissionUgx || 0),
              createdAt: toMillis(d.createdAt),
              updatedAt: toMillis(d.updatedAt),
            } as ReferralRecord;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setTeamReferrals(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'referrals')
    );

    const unsubAwards = onSnapshot(
      query(collection(db, 'group_fan_awards'), limit(60)),
      (snap) => {
        const list = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            conversationId: d.conversationId,
            weekKey: d.weekKey,
            winnerUid: d.winnerUid,
            winnerName: d.winnerName || 'Fan',
            winnerPhotoUrl: d.winnerPhotoUrl || '',
            messageCount: Number(d.messageCount || 0),
            rewardUgx: Number(d.rewardUgx || 500),
            awardedByUid: d.awardedByUid || '',
            expiresAt: Number(d.expiresAt || 0),
            createdAt: toMillis(d.createdAt),
          } as GroupFanAward;
        });
        setGroupFanAwards(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'group_fan_awards')
    );

    return () => {
      unsubProfile();
      unsubAllGold();
      unsubLedger();
      unsubTeam();
      unsubAwards();
    };
  }, [firebaseUser, userPublic.displayName, userPublic.photoUrl]);

  // 4. Real 10% Captain Commission Helper
  const creditCaptainCommission = useCallback(
    async (memberEarnedUgx: number, reason: string) => {
      if (!firebaseUser || !rewardProfile?.referredBy) return;
      const captainUid = rewardProfile.referredBy;
      if (!captainUid || captainUid === firebaseUser.uid) return;
      const commission = Math.round(memberEarnedUgx * 0.1);
      if (commission <= 0) return;

      try {
        const [capSnap, refSnap] = await Promise.all([
          getDoc(doc(db, 'rewards_profiles', captainUid)),
          getDoc(doc(db, 'referrals', firebaseUser.uid)),
        ]);
        if (refSnap.exists()) {
          const rd = refSnap.data();
          await updateDoc(doc(db, 'referrals', firebaseUser.uid), {
            teamMemberEarningsUgx: Number(rd.teamMemberEarningsUgx || 0) + memberEarnedUgx,
            captainCommissionUgx: Number(rd.captainCommissionUgx || 0) + (capSnap.exists() && capSnap.data().isCaptain ? commission : 0),
            updatedAt: serverTimestamp(),
          });
        }
        if (capSnap.exists() && capSnap.data().isCaptain === true) {
          const cd = capSnap.data();
          await updateDoc(doc(db, 'rewards_profiles', captainUid), {
            balanceUgx: Number(cd.balanceUgx || 0) + commission,
            totalEarnedUgx: Number(cd.totalEarnedUgx || 0) + commission,
            commissionEarnedUgx: Number(cd.commissionEarnedUgx || 0) + commission,
            updatedAt: serverTimestamp(),
          });
          const txId = safeId('tx');
          await setDoc(doc(db, 'rewards_ledger', txId), {
            id: txId,
            uid: captainUid,
            type: 'captain_commission',
            amountUgx: commission,
            description: `10% Captain commission (${userPublic.displayName}): ${reason}`.slice(0, 200),
            relatedUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rewards_profiles/${captainUid}`);
      }
    },
    [firebaseUser, rewardProfile?.referredBy, userPublic.displayName]
  );

  // 5. Claim ?invite=CaptainUid Referral (+500 UGX real, 5 invites = Captain)
  const claimReferralInvite = useCallback(
    async (captainUid: string) => {
      if (!firebaseUser || !captainUid || captainUid === firebaseUser.uid) return;
      try {
        const existingRef = await getDoc(doc(db, 'referrals', firebaseUser.uid));
        if (existingRef.exists()) return;
        const capRef = doc(db, 'rewards_profiles', captainUid);
        const capSnap = await getDoc(capRef);
        if (!capSnap.exists()) return;
        const capData = capSnap.data();

        // Write referral doc first (so existsAfter passes in rules!)
        await setDoc(doc(db, 'referrals', firebaseUser.uid), {
          id: firebaseUser.uid,
          captainUid,
          referredUid: firebaseUser.uid,
          referredName: (userPublic.displayName || 'Mirex Friend').slice(0, 80),
          referredPhotoUrl: (userPublic.photoUrl || '').slice(0, 300000),
          signupBonusUgx: 500,
          teamMemberEarningsUgx: 0,
          captainCommissionUgx: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const nextCount = Number(capData.referralCount || 0) + 1;
        await updateDoc(capRef, {
          referralCount: nextCount,
          balanceUgx: Number(capData.balanceUgx || 0) + 500,
          totalEarnedUgx: Number(capData.totalEarnedUgx || 0) + 500,
          isCaptain: nextCount >= 5,
          updatedAt: serverTimestamp(),
        });

        // Mark referredBy on own profile
        const myRef = doc(db, 'rewards_profiles', firebaseUser.uid);
        await updateDoc(myRef, {
          referredBy: captainUid,
          updatedAt: serverTimestamp(),
        });

        const txId = safeId('tx');
        await setDoc(doc(db, 'rewards_ledger', txId), {
          id: txId,
          uid: captainUid,
          type: 'referral',
          amountUgx: 500,
          description: `Invite bonus: ${userPublic.displayName} joined Mirex!`.slice(0, 200),
          relatedUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });

        notify(`Joined via invite link! Your friend earned +500 UGX.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `referrals/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, userPublic.displayName, userPublic.photoUrl, notify]
  );

  // 6. Submit Daily Quiz Answer (+300 UGX real credit & streak)
  const submitDailyQuizAnswer = useCallback(
    async (dateKey: string, isCorrect: boolean) => {
      if (!firebaseUser || !rewardProfile) {
        notify('Sign in with Google or Email to claim real UGX quiz rewards!');
        return false;
      }
      if (rewardProfile.lastQuizDate === dateKey) {
        notify('You already played today’s 9 AM quiz!');
        return false;
      }

      const nextStreak = isCorrect ? rewardProfile.quizStreak + 1 : 0;
      const earned = isCorrect ? 300 : 0;

      try {
        await updateDoc(doc(db, 'rewards_profiles', firebaseUser.uid), {
          balanceUgx: rewardProfile.balanceUgx + earned,
          totalEarnedUgx: rewardProfile.totalEarnedUgx + earned,
          quizStreak: nextStreak,
          lastQuizDate: dateKey,
          updatedAt: serverTimestamp(),
        });

        if (isCorrect) {
          const txId = safeId('tx');
          await setDoc(doc(db, 'rewards_ledger', txId), {
            id: txId,
            uid: firebaseUser.uid,
            type: 'quiz',
            amountUgx: 300,
            description: `Daily Football Quiz (${dateKey}) — Streak ${nextStreak}`,
            relatedUid: '',
            createdAt: serverTimestamp(),
          });
          void creditCaptainCommission(300, 'Daily Quiz');
          notify('+300 UGX added to your real wallet!');
        }
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rewards_profiles/${firebaseUser.uid}`);
        return false;
      }
    },
    [firebaseUser, rewardProfile, creditCaptainCommission, notify]
  );

  // 7. Fan of the Week Award Recording (+500 UGX & 7-day Crown Banner)
  const claimOrRecordGroupFanWinner = useCallback(
    async (params: {
      conversationId: string;
      prevWeekKey: string;
      winner: WeeklyFanRank;
    }) => {
      if (!firebaseUser) return;
      const awardId = `${params.conversationId}_${params.prevWeekKey}`.replace(/[^a-zA-Z0-9_-]/g, '_');
      if (groupFanAwards.some((a) => a.id === awardId)) return;

      try {
        const existingSnap = await getDoc(doc(db, 'group_fan_awards', awardId));
        if (existingSnap.exists()) return;

        const expiresAt = Date.now() + 7 * 86400 * 1000;
        await setDoc(doc(db, 'group_fan_awards', awardId), {
          id: awardId,
          conversationId: params.conversationId,
          weekKey: params.prevWeekKey,
          winnerUid: params.winner.uid,
          winnerName: params.winner.displayName.slice(0, 80),
          winnerPhotoUrl: (params.winner.photoUrl || '').slice(0, 300000),
          messageCount: params.winner.messageCount,
          rewardUgx: 500,
          awardedByUid: firebaseUser.uid,
          expiresAt,
          createdAt: serverTimestamp(),
        });

        // Credit +500 UGX to the real winner if they have a rewardProfile
        const winProfileRef = doc(db, 'rewards_profiles', params.winner.uid);
        const winSnap = await getDoc(winProfileRef);
        if (winSnap.exists()) {
          const wd = winSnap.data();
          await updateDoc(winProfileRef, {
            balanceUgx: Number(wd.balanceUgx || 0) + 500,
            totalEarnedUgx: Number(wd.totalEarnedUgx || 0) + 500,
            updatedAt: serverTimestamp(),
          });
          const txId = safeId('tx');
          await setDoc(doc(db, 'rewards_ledger', txId), {
            id: txId,
            uid: params.winner.uid,
            type: 'fan_of_week',
            amountUgx: 500,
            description: `Fan of the Week winner (${params.winner.messageCount} msgs)`,
            relatedUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
          if (params.winner.uid === firebaseUser.uid) {
            void creditCaptainCommission(500, 'Fan of the Week');
          }
        }
      } catch {
        // Non-blocking if already claimed concurrently
      }
    },
    [firebaseUser, groupFanAwards, creditCaptainCommission]
  );

  // 8. Activate Mirex Gold ONLY after Verified Gateway Payment
  const activateGoldAfterPayment = useCallback(
    async (
      paymentRef: string,
      meta?: { transactionId?: string; gateway?: PaymentGatewayId; provider?: MoMoProvider }
    ) => {
      const cleanRef = paymentRef.trim().slice(0, 128);
      if (!firebaseUser || !rewardProfile || cleanRef.length < 6) return;
      const expiresAt = Date.now() + 30 * 86400 * 1000;
      try {
        const batch = writeBatch(db);
        const paymentTxRef = doc(db, 'payment_transactions', cleanRef);
        batch.set(paymentTxRef, {
          id: cleanRef,
          uid: firebaseUser.uid,
          referenceId: cleanRef,
          transactionId: (meta?.transactionId || cleanRef).slice(0, 128),
          gateway: meta?.gateway || 'flutterwave',
          provider: meta?.provider || 'mtn',
          amountUgx: 5000,
          currency: 'UGX',
          targetType: 'mirex_gold',
          targetId: firebaseUser.uid,
          status: 'verified',
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'rewards_profiles', firebaseUser.uid), {
          isGold: true,
          goldExpiresAt: expiresAt,
          goldPaymentRef: cleanRef,
          updatedAt: serverTimestamp(),
        });
        const txId = safeId('tx');
        batch.set(doc(db, 'rewards_ledger', txId), {
          id: txId,
          uid: firebaseUser.uid,
          type: 'gold_subscription',
          amountUgx: -5000,
          description: `Mirex Gold Monthly Activated (Ref: ${cleanRef})`.slice(0, 200),
          relatedUid: '',
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        notify('Welcome to Mirex Gold! Ad-free mode, Gold Badge & Gold Theme unlocked.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rewards_profiles/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, rewardProfile, notify]
  );

  // 9. Mirex World Room Firestore Listeners
  useEffect(() => {
    if (!firebaseUser) {
      setWorldProfiles([]);
      setWorldMessages([]);
      setWorldFriendRequests([]);
      setWorldFollowingIds(new Set());
      return;
    }

    const unsubProfiles = onSnapshot(
      query(collection(db, 'world_profiles'), orderBy('lastSeen', 'desc'), limit(80)),
      (snap) => {
        setWorldProfiles(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              uid: d.uid,
              username: d.username || d.displayName || 'Fan',
              displayName: d.displayName || 'Fan',
              photoUrl: d.photoUrl || '',
              countryCode: d.countryCode || 'UG',
              countryName: d.countryName || 'Uganda',
              countryFlag: d.countryFlag || '🌍',
              interests: Array.isArray(d.interests) ? d.interests : ['Football'],
              bio: d.bio || '',
              isOnline: Boolean(d.isOnline),
              isGold: Boolean(d.isGold),
              lastSeen: toMillis(d.lastSeen),
              updatedAt: toMillis(d.updatedAt),
            } as WorldProfile;
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'world_profiles')
    );

    const unsubReqsTo = onSnapshot(
      query(collection(db, 'world_friend_requests'), where('toUid', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        const incoming = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            fromUid: d.fromUid,
            fromName: d.fromName,
            fromPhotoUrl: d.fromPhotoUrl || '',
            fromFlag: d.fromFlag || '🌍',
            toUid: d.toUid,
            toName: d.toName,
            toPhotoUrl: d.toPhotoUrl || '',
            status: d.status,
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          } as WorldFriendRequest;
        });
        setWorldFriendRequests((prev) => {
          const sent = prev.filter((r) => r.fromUid === firebaseUser.uid);
          const map = new Map<string, WorldFriendRequest>();
          [...sent, ...incoming].forEach((r) => map.set(r.id, r));
          return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'world_friend_requests')
    );

    const unsubReqsFrom = onSnapshot(
      query(collection(db, 'world_friend_requests'), where('fromUid', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        const outgoing = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            fromUid: d.fromUid,
            fromName: d.fromName,
            fromPhotoUrl: d.fromPhotoUrl || '',
            fromFlag: d.fromFlag || '🌍',
            toUid: d.toUid,
            toName: d.toName,
            toPhotoUrl: d.toPhotoUrl || '',
            status: d.status,
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          } as WorldFriendRequest;
        });
        setWorldFriendRequests((prev) => {
          const rec = prev.filter((r) => r.toUid === firebaseUser.uid);
          const map = new Map<string, WorldFriendRequest>();
          [...rec, ...outgoing].forEach((r) => map.set(r.id, r));
          return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'world_friend_requests')
    );

    const unsubFollows = onSnapshot(
      query(collection(db, 'world_follows'), where('followerUid', '==', firebaseUser.uid), limit(100)),
      (snap) => {
        setWorldFollowingIds(new Set(snap.docs.map((d) => String(d.data().targetUid || ''))));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'world_follows')
    );

    return () => {
      unsubProfiles();
      unsubReqsTo();
      unsubReqsFrom();
      unsubFollows();
    };
  }, [firebaseUser]);

  // Listen to active World Room messages
  useEffect(() => {
    if (!firebaseUser || !activeWorldRoomId) {
      setWorldMessages([]);
      return;
    }

    const msgPath = `world_rooms/${activeWorldRoomId}/messages`;
    const unsub = onSnapshot(
      query(collection(db, msgPath), orderBy('createdAt', 'asc'), limit(120)),
      (snap) => {
        setWorldMessages(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: d.id,
              roomId: d.roomId,
              senderId: d.senderId,
              senderName: d.senderName || 'Fan',
              senderFlag: d.senderFlag || '🌍',
              senderCountry: d.senderCountry || 'World',
              senderPhotoUrl: d.senderPhotoUrl || '',
              senderIsGold: Boolean(d.senderIsGold),
              type: d.type,
              text: d.text || '',
              mediaUrl: d.mediaUrl || '',
              reactions: d.reactions || {},
              replyToId: d.replyToId || '',
              replyToSender: d.replyToSender || '',
              replyToText: d.replyToText || '',
              giftAmountUgx: d.giftAmountUgx ? Number(d.giftAmountUgx) : undefined,
              giftToUid: d.giftToUid || undefined,
              giftToName: d.giftToName || undefined,
              createdAt: toMillis(d.createdAt),
            } as WorldRoomMessage;
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
    );

    return () => unsub();
  }, [firebaseUser, activeWorldRoomId]);

  const myWorldProfile = useMemo(
    () => worldProfiles.find((p) => p.uid === currentUid) || null,
    [worldProfiles, currentUid]
  );

  const saveWorldProfile = useCallback(
    async (input: {
      username: string;
      countryCode: string;
      countryName: string;
      countryFlag: string;
      interests: WorldInterest[];
      bio: string;
    }) => {
      if (!firebaseUser) {
        notify('Sign in to join Mirex World Room!');
        return false;
      }
      const cleanName = input.username.trim().slice(0, 40) || userPublic.displayName.slice(0, 40);
      const interests = input.interests.length > 0 ? input.interests.slice(0, 6) : (['Football'] as WorldInterest[]);
      try {
        await setDoc(doc(db, 'world_profiles', firebaseUser.uid), {
          uid: firebaseUser.uid,
          username: cleanName,
          displayName: (userPublic.displayName || cleanName).slice(0, 80),
          photoUrl: (userPublic.photoUrl || '').slice(0, 300000),
          countryCode: input.countryCode.slice(0, 4),
          countryName: input.countryName.slice(0, 64),
          countryFlag: input.countryFlag.slice(0, 16),
          interests,
          bio: input.bio.trim().slice(0, 160),
          isOnline: true,
          isGold: isGoldActive,
          lastSeen: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify('Your Mirex World Room profile is live!');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `world_profiles/${firebaseUser.uid}`);
        return false;
      }
    },
    [firebaseUser, userPublic.displayName, userPublic.photoUrl, isGoldActive, notify]
  );

  const sendWorldMessage = useCallback(
    async (input: {
      roomId: string;
      type: WorldRoomMessage['type'];
      text?: string;
      mediaUrl?: string;
      replyTo?: { id: string; senderName: string; text: string } | null;
      giftAmountUgx?: number;
      giftToUid?: string;
      giftToName?: string;
    }) => {
      if (!firebaseUser) {
        notify('Sign in to chat in World Rooms!');
        return false;
      }
      const msgId = safeId('wm');
      const senderProf = myWorldProfile;
      try {
        await setDoc(doc(db, 'world_rooms', input.roomId, 'messages', msgId), {
          id: msgId,
          roomId: input.roomId,
          senderId: firebaseUser.uid,
          senderName: (senderProf?.username || userPublic.displayName || 'Fan').slice(0, 80),
          senderFlag: senderProf?.countryFlag || '🌍',
          senderCountry: senderProf?.countryName || 'Global',
          senderPhotoUrl: (userPublic.photoUrl || '').slice(0, 300000),
          senderIsGold: isGoldActive,
          type: input.type,
          text: (input.text || '').slice(0, 2000),
          mediaUrl: (input.mediaUrl || '').slice(0, 350000),
          ...(input.replyTo
            ? {
                replyToId: input.replyTo.id,
                replyToSender: input.replyTo.senderName.slice(0, 80),
                replyToText: input.replyTo.text.slice(0, 300),
              }
            : {}),
          ...(input.giftAmountUgx ? { giftAmountUgx: input.giftAmountUgx } : {}),
          ...(input.giftToUid ? { giftToUid: input.giftToUid } : {}),
          ...(input.giftToName ? { giftToName: input.giftToName.slice(0, 80) } : {}),
          createdAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `world_rooms/${input.roomId}/messages/${msgId}`);
        return false;
      }
    },
    [firebaseUser, myWorldProfile, userPublic.displayName, userPublic.photoUrl, isGoldActive, notify]
  );

  const toggleWorldReaction = useCallback(
    async (roomId: string, msg: WorldRoomMessage, emoji: string) => {
      if (!firebaseUser) return;
      const nextReactions = { ...(msg.reactions || {}) };
      if (nextReactions[firebaseUser.uid] === emoji) {
        delete nextReactions[firebaseUser.uid];
      } else {
        nextReactions[firebaseUser.uid] = emoji;
      }
      try {
        await updateDoc(doc(db, 'world_rooms', roomId, 'messages', msg.id), {
          reactions: nextReactions,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `world_rooms/${roomId}/messages/${msg.id}`);
      }
    },
    [firebaseUser]
  );

  const sendWorldGiftUgx = useCallback(
    async (input: {
      roomId: string;
      toUid: string;
      toName: string;
      amountUgx: number;
    }) => {
      if (!firebaseUser || !rewardProfile) {
        notify('Sign in to send UGX gifts!');
        return false;
      }
      const amt = Math.round(input.amountUgx);
      if (amt <= 0 || amt > 5000) {
        notify('Gift must be between 100 and 5,000 UGX.');
        return false;
      }
      if (rewardProfile.balanceUgx < amt) {
        notify(`You need ${amt.toLocaleString()} UGX in your wallet (play Daily Quiz or invite friends to earn!).`);
        return false;
      }
      try {
        const recRef = doc(db, 'rewards_profiles', input.toUid);
        const recSnap = await getDoc(recRef);
        if (!recSnap.exists()) {
          notify('Recipient has not set up a wallet yet.');
          return false;
        }
        const rd = recSnap.data();

        // Deduct from sender
        await updateDoc(doc(db, 'rewards_profiles', firebaseUser.uid), {
          balanceUgx: rewardProfile.balanceUgx - amt,
          updatedAt: serverTimestamp(),
        });
        // Credit recipient
        await updateDoc(recRef, {
          balanceUgx: Number(rd.balanceUgx || 0) + amt,
          totalEarnedUgx: Number(rd.totalEarnedUgx || 0) + amt,
          updatedAt: serverTimestamp(),
        });

        const txOut = safeId('tx');
        const txIn = safeId('tx');
        await Promise.all([
          setDoc(doc(db, 'rewards_ledger', txOut), {
            id: txOut,
            uid: firebaseUser.uid,
            type: 'gift_sent',
            amountUgx: -amt,
            description: `Sent ${amt.toLocaleString()} UGX gift to ${input.toName}`,
            relatedUid: input.toUid,
            createdAt: serverTimestamp(),
          }),
          setDoc(doc(db, 'rewards_ledger', txIn), {
            id: txIn,
            uid: input.toUid,
            type: 'gift_received',
            amountUgx: amt,
            description: `Received ${amt.toLocaleString()} UGX gift from ${userPublic.displayName}`,
            relatedUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          }),
        ]);

        await sendWorldMessage({
          roomId: input.roomId,
          type: 'gift',
          text: `🎁 Sent ${amt.toLocaleString()} UGX gift to ${input.toName}!`,
          giftAmountUgx: amt,
          giftToUid: input.toUid,
          giftToName: input.toName,
        });
        notify(`Sent ${amt.toLocaleString()} UGX gift to ${input.toName}!`);
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rewards_profiles/${input.toUid}`);
        return false;
      }
    },
    [firebaseUser, rewardProfile, userPublic.displayName, sendWorldMessage, notify]
  );

  const sendWorldFriendRequest = useCallback(
    async (target: WorldProfile) => {
      if (!firebaseUser) return;
      const reqId = `${firebaseUser.uid}_${target.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
      try {
        await setDoc(doc(db, 'world_friend_requests', reqId), {
          id: reqId,
          fromUid: firebaseUser.uid,
          fromName: (myWorldProfile?.username || userPublic.displayName || 'Friend').slice(0, 80),
          fromPhotoUrl: (userPublic.photoUrl || '').slice(0, 300000),
          fromFlag: myWorldProfile?.countryFlag || '🌍',
          toUid: target.uid,
          toName: target.username.slice(0, 80),
          toPhotoUrl: (target.photoUrl || '').slice(0, 300000),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(`Friend request sent to ${target.username}!`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `world_friend_requests/${reqId}`);
      }
    },
    [firebaseUser, myWorldProfile, userPublic.displayName, userPublic.photoUrl, notify]
  );

  const respondWorldFriendRequest = useCallback(
    async (req: WorldFriendRequest, status: 'accepted' | 'declined') => {
      if (!firebaseUser) return;
      try {
        await updateDoc(doc(db, 'world_friend_requests', req.id), {
          status,
          updatedAt: serverTimestamp(),
        });
        notify(
          status === 'accepted'
            ? `You and ${req.fromName} are now World Friends!`
            : 'Friend request declined.'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `world_friend_requests/${req.id}`);
      }
    },
    [firebaseUser, notify]
  );

  const toggleFollowWorldUser = useCallback(
    async (targetUid: string, targetName: string) => {
      if (!firebaseUser || targetUid === firebaseUser.uid) return;
      const followId = `${firebaseUser.uid}_${targetUid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
      const isFollowing = worldFollowingIds.has(targetUid);
      try {
        if (isFollowing) {
          await deleteDoc(doc(db, 'world_follows', followId));
          notify(`Unfollowed ${targetName}`);
        } else {
          await setDoc(doc(db, 'world_follows', followId), {
            id: followId,
            followerUid: firebaseUser.uid,
            targetUid,
            createdAt: serverTimestamp(),
          });
          notify(`Following ${targetName}`);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `world_follows/${followId}`);
      }
    },
    [firebaseUser, worldFollowingIds, notify]
  );

  const reportWorldUser = useCallback(
    async (targetUid: string, reason: string, roomId: string) => {
      if (!firebaseUser || targetUid === firebaseUser.uid) return;
      const reportId = safeId('rep');
      try {
        await setDoc(doc(db, 'world_reports', reportId), {
          id: reportId,
          reporterUid: firebaseUser.uid,
          reportedUid: targetUid,
          reason: (reason.trim() || 'Inappropriate behavior').slice(0, 300),
          roomId: roomId.slice(0, 64),
          createdAt: serverTimestamp(),
        });
        notify('User reported & safety notice logged.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `world_reports/${reportId}`);
      }
    },
    [firebaseUser, notify]
  );

  return {
    rewardProfile,
    isGoldActive,
    goldMapByUid,
    ledger,
    teamReferrals,
    groupFanAwards,
    liveMatches,
    upcomingMatches,
    finishedMatches,
    standings,
    standingsLeague,
    setStandingsLeague,
    transferAlerts,
    allFootballNews,
    breakingBanner,
    footballSyncedAt,
    footballApiError,
    standingsApiError,
    unreadTransferAlertCount,
    transferPushEnabled,
    refreshLiveFootball,
    toggleTransferPush,
    clearUnreadTransferAlerts,
    dailyQuiz,
    quizLoading,
    quizError,
    fetchDailyQuiz,
    submitDailyQuizAnswer,
    claimReferralInvite,
    claimOrRecordGroupFanWinner,
    activateGoldAfterPayment,
    // World Room
    activeWorldRoomId,
    setActiveWorldRoomId,
    worldProfiles,
    myWorldProfile,
    worldMessages,
    worldFriendRequests,
    worldFollowingIds,
    saveWorldProfile,
    sendWorldMessage,
    toggleWorldReaction,
    sendWorldGiftUgx,
    sendWorldFriendRequest,
    respondWorldFriendRequest,
    toggleFollowWorldUser,
    reportWorldUser,
  };
}
