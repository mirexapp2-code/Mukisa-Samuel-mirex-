import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import { PINNED_OFFICIAL_TEAM_IDS, TEAM_CHAT_GROUPS } from '../data/footballData';
import { db, toMillis } from '../lib/firebase';
import { safeId } from '../lib/mediaUtils';
import type { PaymentGatewayId } from '../lib/paymentApi';
import type {
  DiscoverableGroup,
  PromCrown,
  PromHistoryEntry,
  UserPublic,
} from '../types/mirex';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const LOCAL_GROUPS_KEY = 'mirex_local_discoverable_groups_v1';
const LOCAL_CROWNS_KEY = 'mirex_local_prom_crowns_v1';
const LOCAL_HISTORY_KEY = 'mirex_local_prom_history_v1';

export const PINNED_OFFICIAL_GROUP_IDS: string[] = PINNED_OFFICIAL_TEAM_IDS.map(
  (tid) => `official_${tid}`
);

export const OFFICIAL_GROUP_TEMPLATES: DiscoverableGroup[] = TEAM_CHAT_GROUPS.map((team) => ({
  id: `official_${team.id}`,
  conversationId: `official_${team.id}`,
  title: team.name,
  description: team.description,
  photoUrl: '',
  category: 'official',
  groupKind: team.kind === 'empire' ? 'empire' : 'football',
  teamId: team.id,
  creatorId: 'mirex_official',
  creatorName: 'Mirex Founder',
  memberIds: [],
  createdAt: 0,
  updatedAt: 0,
}));

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal(key: string, val: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

interface UseGroupsAndPromProps {
  currentUid: string;
  userPublic: UserPublic;
  isCloudMode: boolean;
  onAfterJoinConversation?: (convId: string) => void;
}

export function useGroupsAndProm({
  currentUid,
  userPublic,
  isCloudMode,
  onAfterJoinConversation,
}: UseGroupsAndPromProps) {
  const [cloudGroups, setCloudGroups] = useState<Record<string, DiscoverableGroup>>({});
  const [localGroups, setLocalGroups] = useState<Record<string, DiscoverableGroup>>(() =>
    loadLocal<Record<string, DiscoverableGroup>>(LOCAL_GROUPS_KEY, {})
  );
  const [crowns, setCrowns] = useState<PromCrown[]>(() =>
    loadLocal<PromCrown[]>(LOCAL_CROWNS_KEY, [])
  );
  const [myPromHistory, setMyPromHistory] = useState<PromHistoryEntry[]>(() =>
    loadLocal<PromHistoryEntry[]>(LOCAL_HISTORY_KEY, [])
  );
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Keep clock fresh so expired 7-day crowns automatically fall off in real time
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Real-time Firestore listener for discoverable Official & Community groups
  useEffect(() => {
    if (!isCloudMode) return;
    const unsub = onSnapshot(
      collection(db, 'discoverable_groups'),
      (snap) => {
        const next: Record<string, DiscoverableGroup> = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          const gid = String(data.id || d.id);
          next[gid] = {
            id: gid,
            conversationId: String(data.conversationId || gid),
            title: String(data.title || 'Group'),
            description: String(data.description || ''),
            photoUrl: String(data.photoUrl || ''),
            category: data.category === 'community' ? 'community' : 'official',
            groupKind:
              data.groupKind === 'empire'
                ? 'empire'
                : data.groupKind === 'community'
                  ? 'community'
                  : 'football',
            teamId: typeof data.teamId === 'string' ? data.teamId : '',
            creatorId: String(data.creatorId || 'mirex_official'),
            creatorName: typeof data.creatorName === 'string' ? data.creatorName : '',
            memberIds: Array.isArray(data.memberIds) ? data.memberIds : [],
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        setCloudGroups(next);
      },
      () => {
        // Ignore read error when rules aren't yet deployed
      }
    );
    return () => unsub();
  }, [isCloudMode]);

  // Real-time Firestore listener for active Prom King / Queen crowns
  useEffect(() => {
    if (!isCloudMode) return;
    const unsub = onSnapshot(
      collection(db, 'prom_crowns'),
      (snap) => {
        const next: PromCrown[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              conversationId: String(data.conversationId || ''),
              conversationTitle: String(data.conversationTitle || 'Chat'),
              chatType: data.chatType === 'group' ? 'group' : 'direct',
              role: data.role === 'queen' ? 'queen' : 'king',
              gender: data.gender === 'female' ? 'female' : 'male',
              winnerUid: String(data.winnerUid || ''),
              winnerName: String(data.winnerName || 'Winner'),
              winnerPhotoUrl: String(data.winnerPhotoUrl || ''),
              amountUgx: Number(data.amountUgx || 5000),
              provider: data.provider === 'airtel' ? 'airtel' : 'mtn',
              paymentRef: String(data.paymentRef || ''),
              paidAt: toMillis(data.paidAt),
              expiresAt: toMillis(data.expiresAt),
            } satisfies PromCrown;
          })
          .sort((a, b) => b.paidAt - a.paidAt);
        setCrowns(next);
      },
      () => {}
    );
    return () => unsub();
  }, [isCloudMode]);

  // Real-time Firestore listener for current user's Prom History
  useEffect(() => {
    if (!isCloudMode || !currentUid) return;
    const q = query(
      collection(db, 'prom_history'),
      where('winnerUid', '==', currentUid),
      orderBy('paidAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: PromHistoryEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            conversationId: String(data.conversationId || ''),
            conversationTitle: String(data.conversationTitle || 'Chat'),
            chatType: data.chatType === 'group' ? 'group' : 'direct',
            role: data.role === 'queen' ? 'queen' : 'king',
            gender: data.gender === 'female' ? 'female' : 'male',
            winnerUid: String(data.winnerUid || ''),
            winnerName: String(data.winnerName || 'You'),
            winnerPhotoUrl: String(data.winnerPhotoUrl || ''),
            amountUgx: Number(data.amountUgx || 5000),
            provider: data.provider === 'airtel' ? 'airtel' : 'mtn',
            paymentRef: String(data.paymentRef || ''),
            paidAt: toMillis(data.paidAt),
            expiresAt: toMillis(data.expiresAt),
          };
        });
        setMyPromHistory(next);
      },
      () => {
        // Fallback unordered listener if composite index isn't built yet
        const fallbackQ = query(
          collection(db, 'prom_history'),
          where('winnerUid', '==', currentUid)
        );
        onSnapshot(
          fallbackQ,
          (snap2) => {
            const next = snap2.docs
              .map((d) => {
                const data = d.data();
                return {
                  id: String(data.id || d.id),
                  conversationId: String(data.conversationId || ''),
                  conversationTitle: String(data.conversationTitle || 'Chat'),
                  chatType: data.chatType === 'group' ? 'group' : 'direct',
                  role: data.role === 'queen' ? 'queen' : 'king',
                  gender: data.gender === 'female' ? 'female' : 'male',
                  winnerUid: String(data.winnerUid || ''),
                  winnerName: String(data.winnerName || 'You'),
                  winnerPhotoUrl: String(data.winnerPhotoUrl || ''),
                  amountUgx: Number(data.amountUgx || 5000),
                  provider: data.provider === 'airtel' ? 'airtel' : 'mtn',
                  paymentRef: String(data.paymentRef || ''),
                  paidAt: toMillis(data.paidAt),
                  expiresAt: toMillis(data.expiresAt),
                } satisfies PromHistoryEntry;
              })
              .sort((a, b) => b.paidAt - a.paidAt);
            setMyPromHistory(next);
          },
          () => {}
        );
      }
    );
    return () => unsub();
  }, [currentUid, isCloudMode]);

  // Combined Official + Community discoverable groups with 100% real memberIds starting from 0
  const discoverableGroups = useMemo(() => {
    const sourceMap = isCloudMode ? cloudGroups : localGroups;
    const byId = new Map<string, DiscoverableGroup>();

    OFFICIAL_GROUP_TEMPLATES.forEach((tpl) => {
      const live = sourceMap[tpl.id];
      byId.set(
        tpl.id,
        live
          ? {
              ...tpl,
              ...live,
              // Lock exact founder-legalized identity so stale cloud records never rename or demote Official Groups
              id: tpl.id,
              conversationId: tpl.conversationId,
              title: tpl.title,
              category: 'official',
              groupKind: tpl.groupKind,
              teamId: tpl.teamId,
              creatorId: 'mirex_official',
            }
          : tpl
      );
    });

    Object.values(sourceMap).forEach((grp) => {
      if (!byId.has(grp.id)) {
        byId.set(grp.id, grp);
      }
    });

    return Array.from(byId.values());
  }, [cloudGroups, isCloudMode, localGroups]);

  const officialGroups = useMemo(() => {
    const rank = new Map<string, number>();
    PINNED_OFFICIAL_GROUP_IDS.forEach((gid, idx) => rank.set(gid, idx));
    return discoverableGroups
      .filter((g) => g.category === 'official')
      .sort((a, b) => {
        const ra = rank.has(a.id) ? rank.get(a.id)! : 999;
        const rb = rank.has(b.id) ? rank.get(b.id)! : 999;
        return ra - rb;
      });
  }, [discoverableGroups]);

  const communityGroups = useMemo(
    () =>
      discoverableGroups
        .filter((g) => g.category === 'community')
        .sort((a, b) => b.createdAt - a.createdAt),
    [discoverableGroups]
  );

  const joinDiscoverableGroup = useCallback(
    async (
      group: DiscoverableGroup,
      onLocalEnsureConversation?: (group: DiscoverableGroup) => string
    ): Promise<string> => {
      if (!isCloudMode) {
        const nextMap = { ...localGroups };
        const existing = nextMap[group.id] || group;
        const memberSet = new Set(existing.memberIds || []);
        memberSet.add(currentUid);
        nextMap[group.id] = {
          ...existing,
          memberIds: Array.from(memberSet),
          updatedAt: Date.now(),
        };
        setLocalGroups(nextMap);
        saveLocal(LOCAL_GROUPS_KEY, nextMap);

        const convId = onLocalEnsureConversation ? onLocalEnsureConversation(group) : group.conversationId;
        onAfterJoinConversation?.(convId);
        return convId;
      }

      const convId = group.conversationId || group.id;
      const groupRef = doc(db, 'discoverable_groups', group.id);
      const convRef = doc(db, 'conversations', convId);
      const memberRef = doc(db, 'conversations', convId, 'members', currentUid);

      try {
        await runTransaction(db, async (tx) => {
          const groupSnap = await tx.get(groupRef);
          const convSnap = await tx.get(convRef);
          const memberSnap = await tx.get(memberRef);

          if (!groupSnap.exists()) {
            tx.set(groupRef, {
              id: group.id,
              conversationId: convId,
              title: group.title.slice(0, 100),
              description: (group.description || '').slice(0, 300),
              photoUrl: (group.photoUrl || '').slice(0, 300000),
              category: group.category,
              groupKind: group.groupKind,
              teamId: group.teamId || '',
              creatorId: group.category === 'official' ? 'mirex_official' : currentUid,
              creatorName: group.creatorName || userPublic.displayName.slice(0, 80),
              memberIds: [currentUid],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingMembers: string[] = Array.isArray(groupSnap.data().memberIds)
              ? groupSnap.data().memberIds
              : [];
            if (!existingMembers.includes(currentUid)) {
              tx.update(groupRef, {
                memberIds: [...existingMembers, currentUid],
                updatedAt: serverTimestamp(),
              });
            }
          }

          if (!convSnap.exists()) {
            tx.set(convRef, {
              id: convId,
              type: 'group',
              title: group.title.slice(0, 100),
              description: (group.description || '').slice(0, 300),
              photoUrl: (group.photoUrl || '').slice(0, 300000),
              creatorId: group.category === 'official' ? 'mirex_official' : currentUid,
              participantIds: [currentUid],
              adminIds: group.category === 'official' ? ['mirex_official', currentUid] : [currentUid],
              lastMessageText: `Joined ${group.title}`,
              lastMessageSenderId: currentUid,
              lastMessageAt: serverTimestamp(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingPids: string[] = Array.isArray(convSnap.data().participantIds)
              ? convSnap.data().participantIds
              : [];
            if (!existingPids.includes(currentUid)) {
              tx.update(convRef, {
                participantIds: [...existingPids, currentUid],
                updatedAt: serverTimestamp(),
              });
            }
          }

          if (!memberSnap.exists()) {
            tx.set(memberRef, {
              uid: currentUid,
              displayName: userPublic.displayName.slice(0, 80),
              photoUrl: userPublic.photoUrl.slice(0, 300000),
              role: group.creatorId === currentUid ? 'admin' : 'member',
              isTyping: false,
              joinedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch {
        // Fallback to local state on any permission or network error so group always opens
        const nextMap = { ...localGroups };
        const existing = nextMap[group.id] || group;
        const memberSet = new Set(existing.memberIds || []);
        memberSet.add(currentUid);
        nextMap[group.id] = {
          ...existing,
          memberIds: Array.from(memberSet),
          updatedAt: Date.now(),
        };
        setLocalGroups(nextMap);
        saveLocal(LOCAL_GROUPS_KEY, nextMap);
      }

      onAfterJoinConversation?.(convId);
      return convId;
    },
    [
      currentUid,
      isCloudMode,
      localGroups,
      onAfterJoinConversation,
      userPublic.displayName,
      userPublic.photoUrl,
    ]
  );

  const createCommunityGroup = useCallback(
    async (
      input: { title: string; description: string; photoUrl: string },
      onLocalEnsureConversation?: (group: DiscoverableGroup) => string
    ): Promise<string> => {
      const gid = safeId('comm_grp');
      const newGroup: DiscoverableGroup = {
        id: gid,
        conversationId: gid,
        title: input.title.trim().slice(0, 100),
        description: input.description.trim().slice(0, 300),
        photoUrl: (input.photoUrl || '').slice(0, 300000),
        category: 'community',
        groupKind: 'community',
        teamId: '',
        creatorId: currentUid,
        creatorName: userPublic.displayName.slice(0, 80),
        memberIds: [currentUid],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      if (!isCloudMode) {
        const nextMap = { ...localGroups, [gid]: newGroup };
        setLocalGroups(nextMap);
        saveLocal(LOCAL_GROUPS_KEY, nextMap);
        const convId = onLocalEnsureConversation ? onLocalEnsureConversation(newGroup) : gid;
        onAfterJoinConversation?.(convId);
        return convId;
      }

      const groupRef = doc(db, 'discoverable_groups', gid);
      const convRef = doc(db, 'conversations', gid);
      const memberRef = doc(db, 'conversations', gid, 'members', currentUid);

      await runTransaction(db, async (tx) => {
        tx.set(groupRef, {
          id: gid,
          conversationId: gid,
          title: newGroup.title,
          description: newGroup.description,
          photoUrl: newGroup.photoUrl,
          category: 'community',
          groupKind: 'community',
          teamId: '',
          creatorId: currentUid,
          creatorName: userPublic.displayName.slice(0, 80),
          memberIds: [currentUid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(convRef, {
          id: gid,
          type: 'group',
          title: newGroup.title,
          description: newGroup.description,
          photoUrl: newGroup.photoUrl,
          creatorId: currentUid,
          participantIds: [currentUid],
          adminIds: [currentUid],
          lastMessageText: `${userPublic.displayName} created ${newGroup.title}`,
          lastMessageSenderId: currentUid,
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(memberRef, {
          uid: currentUid,
          displayName: userPublic.displayName.slice(0, 80),
          photoUrl: userPublic.photoUrl.slice(0, 300000),
          role: 'admin',
          isTyping: false,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      onAfterJoinConversation?.(gid);
      return gid;
    },
    [
      currentUid,
      isCloudMode,
      localGroups,
      onAfterJoinConversation,
      userPublic.displayName,
      userPublic.photoUrl,
    ]
  );

  // Active (non-expired 7-day) Prom Kings & Queens
  const activePromCrowns = useMemo(
    () => crowns.filter((c) => c.expiresAt > nowTick),
    [crowns, nowTick]
  );

  const getActiveCrownsForConversation = useCallback(
    (conversationId: string): { king: PromCrown | null; queen: PromCrown | null; monarch: PromCrown | null } => {
      const list = activePromCrowns.filter((c) => c.conversationId === conversationId);
      const king = list.find((c) => c.role === 'king') || null;
      const queen = list.find((c) => c.role === 'queen') || null;
      const monarch = king || queen || null;
      return { king, queen, monarch };
    },
    [activePromCrowns]
  );

  const isUidCrownedInConversation = useCallback(
    (uid: string, conversationId?: string): PromCrown | null => {
      if (!uid) return null;
      if (conversationId) {
        return (
          activePromCrowns.find(
            (c) => c.conversationId === conversationId && c.winnerUid === uid
          ) || null
        );
      }
      return activePromCrowns.find((c) => c.winnerUid === uid) || null;
    },
    [activePromCrowns]
  );

  const claimPromCrownAfterPayment = useCallback(
    async (params: {
      conversationId: string;
      conversationTitle: string;
      chatType: 'direct' | 'group';
      gender: 'male' | 'female';
      provider: 'mtn' | 'airtel';
      paymentRef: string;
      transactionId?: string;
      gateway?: PaymentGatewayId;
    }): Promise<PromCrown> => {
      if (!params.paymentRef || params.paymentRef.trim().length < 6) {
        throw new Error('Verified Mobile Money payment reference is required before claiming the crown.');
      }
      const cleanRef = params.paymentRef.trim().slice(0, 128);
      const role: 'king' | 'queen' = params.gender === 'female' ? 'queen' : 'king';
      const slotId =
        params.chatType === 'direct'
          ? `${params.conversationId}__monarch`
          : `${params.conversationId}__${role}`;

      const paidAtMs = Date.now();
      const expiresAtMs = paidAtMs + SEVEN_DAYS_MS;

      const entry: PromCrown = {
        id: slotId,
        conversationId: params.conversationId,
        conversationTitle: params.conversationTitle.slice(0, 100),
        chatType: params.chatType,
        role,
        gender: params.gender,
        winnerUid: currentUid,
        winnerName: userPublic.displayName.slice(0, 80),
        winnerPhotoUrl: userPublic.photoUrl.slice(0, 300000),
        amountUgx: 5000,
        provider: params.provider,
        paymentRef: cleanRef,
        paidAt: paidAtMs,
        expiresAt: expiresAtMs,
      };

      if (!isCloudMode) {
        throw new Error('Please sign in to verify Mobile Money payment and claim your crown.');
      }

      const crownRef = doc(db, 'prom_crowns', slotId);
      const historyId = safeId('prom_hist');
      const historyRef = doc(db, 'prom_history', historyId);
      const paymentTxRef = doc(db, 'payment_transactions', cleanRef);

      await runTransaction(db, async (tx) => {
        const [existingSnap, existingTxSnap] = await Promise.all([
          tx.get(crownRef),
          tx.get(paymentTxRef),
        ]);
        if (existingTxSnap.exists()) {
          throw new Error('This Mobile Money payment reference has already been used.');
        }
        if (existingSnap.exists()) {
          const existingExp = toMillis(existingSnap.data().expiresAt);
          if (existingExp > Date.now()) {
            const holderName = String(existingSnap.data().winnerName || 'Another user');
            throw new Error(
              `${holderName} already holds this crown for the current 7-day cycle.`
            );
          }
        }

        const expiresTimestamp = Timestamp.fromMillis(expiresAtMs);
        tx.set(paymentTxRef, {
          id: cleanRef,
          uid: currentUid,
          referenceId: cleanRef,
          transactionId: (params.transactionId || cleanRef).slice(0, 128),
          gateway: params.gateway || 'flutterwave',
          provider: params.provider,
          amountUgx: 5000,
          currency: 'UGX',
          targetType: 'prom_crown',
          targetId: slotId,
          status: 'verified',
          createdAt: serverTimestamp(),
        });

        tx.set(crownRef, {
          id: slotId,
          conversationId: entry.conversationId,
          conversationTitle: entry.conversationTitle,
          chatType: entry.chatType,
          role: entry.role,
          gender: entry.gender,
          winnerUid: currentUid,
          winnerName: entry.winnerName,
          winnerPhotoUrl: entry.winnerPhotoUrl,
          amountUgx: 5000,
          provider: entry.provider,
          paymentRef: cleanRef,
          paidAt: serverTimestamp(),
          expiresAt: expiresTimestamp,
        });

        tx.set(historyRef, {
          id: historyId,
          conversationId: entry.conversationId,
          conversationTitle: entry.conversationTitle,
          chatType: entry.chatType,
          role: entry.role,
          gender: entry.gender,
          winnerUid: currentUid,
          winnerName: entry.winnerName,
          winnerPhotoUrl: entry.winnerPhotoUrl,
          amountUgx: 5000,
          provider: entry.provider,
          paymentRef: cleanRef,
          paidAt: serverTimestamp(),
          expiresAt: expiresTimestamp,
        });
      });

      return entry;
    },
    [
      crowns,
      currentUid,
      isCloudMode,
      myPromHistory,
      userPublic.displayName,
      userPublic.photoUrl,
    ]
  );

  return {
    discoverableGroups,
    officialGroups,
    communityGroups,
    joinDiscoverableGroup,
    createCommunityGroup,
    activePromCrowns,
    myPromHistory,
    getActiveCrownsForConversation,
    isUidCrownedInConversation,
    claimPromCrownAfterPayment,
  };
}
