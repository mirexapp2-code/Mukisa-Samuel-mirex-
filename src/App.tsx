import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CircleDot,
  Film,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  MessageSquare,
  MoreVertical,
  Music,
  Phone,
  Play,
  Send,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { LiveChatView } from './components/LiveChatView';
import { MusicCatalogView } from './components/MusicCatalogView';
import { FootballHubView } from './components/FootballHubView';
import { WorldRoomView } from './components/WorldRoomView';
import {
  TransferAlertsModal,
  DailyQuizModal,
  ReferAndEarnModal,
  MirexGoldModal,
} from './components/RewardsGoldModals';
import { AuthModal } from './components/AuthModal';
import { Avatar } from './components/Avatar';
import { CallOverlay } from './components/CallOverlay';
import { CallsView } from './components/CallsView';
import { ChatListPane } from './components/ChatListPane';
import { ChatWindow } from './components/ChatWindow';
import { ContactsModal } from './components/ContactsModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GroupsView } from './components/GroupsView';
import { MirexAIModal } from './components/MirexAIModal';
import { MusicPlayerOverlay } from './components/MusicPlayerOverlay';
import { PhotosView } from './components/PhotosView';
import { ProfileView } from './components/ProfileView';
import { PromPaymentModal, type PromTargetOption } from './components/PromPaymentModal';
import { MirexTVView } from './components/MirexTVView';
import { ShareToMirexModal } from './components/ShareToMirexModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SplashScreen } from './components/SplashScreen';
import { StatusView } from './components/StatusView';
import {
  WhatsAppSignInFlow,
  type OnboardingStep,
} from './components/WhatsAppSignInFlow';
import { MusicProvider } from './contexts/MusicContext';
import { useMirexStore } from './hooks/useMirexStore';
import { useWebRTCCall } from './hooks/useWebRTCCall';
import { useRewardsAndWorld } from './hooks/useRewardsAndWorld';
import { useGroupsAndProm } from './hooks/useGroupsAndProm';
import { useMirexTV } from './hooks/useMirexTV';
import { getStoredGuestUser } from './lib/guestUser';
import { compressImageFile } from './lib/mediaUtils';
import type {
  ActiveTab,
  Contact,
  Conversation,
  DiscoverableGroup,
  IncomingSharePayload,
} from './types/mirex';

const OFFLINE_PREVIEW_KEY = 'mirex_offline_preview_v1';

function MirexApp() {
  const [showSplash, setShowSplash] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('vibes');
  const [overlayView, setOverlayView] = useState<'profile' | 'photos' | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [contactsModalTab, setContactsModalTab] = useState<'contacts' | 'invite'>('contacts');
  const [autoOpenNewGroup, setAutoOpenNewGroup] = useState(false);
  const [mirexAiOpen, setMirexAiOpen] = useState(false);
  const [mirexAiPrompt, setMirexAiPrompt] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [pendingInvite, setPendingInvite] = useState<{
    uid: string;
    name: string;
  } | null>(null);
  const [offlinePreviewAccepted, setOfflinePreviewAccepted] = useState<boolean>(() => {
    try {
      return (
        sessionStorage.getItem(OFFLINE_PREVIEW_KEY) === '1' ||
        Boolean(getStoredGuestUser())
      );
    } catch {
      return Boolean(getStoredGuestUser());
    }
  });
  const [onboardingActive, setOnboardingActive] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>('welcome');

  const store = useMirexStore();
  const rewards = useRewardsAndWorld({
    firebaseUser: store.firebaseUser,
    currentUid: store.currentUid,
    userPublic: store.userPublic,
    notify: store.notify,
  });

  const handleOpenJoinedGroup = useCallback(
    (convId: string) => {
      store.setActiveConvId(convId);
      setOverlayView(null);
      setActiveTab('chats');
    },
    [store]
  );

  const groupsAndProm = useGroupsAndProm({
    currentUid: store.currentUid,
    userPublic: store.userPublic,
    isCloudMode: store.isCloudMode,
    onAfterJoinConversation: handleOpenJoinedGroup,
  });

  const handleJoinDiscoverableGroup = useCallback(
    async (group: DiscoverableGroup) => {
      try {
        await groupsAndProm.joinDiscoverableGroup(
          group,
          store.ensureLocalGroupConversation
        );
        store.notify(`Opened ${group.title}`);
      } catch (err) {
        store.notify(
          err instanceof Error ? err.message : `Could not join ${group.title}`
        );
      }
    },
    [groupsAndProm, store]
  );

  const handleCreateCommunityGroup = useCallback(
    async (input: { title: string; description: string; photoUrl: string }) => {
      try {
        await groupsAndProm.createCommunityGroup(
          input,
          store.ensureLocalGroupConversation
        );
        store.notify(`Created "${input.title}"`);
      } catch (err) {
        store.notify(
          err instanceof Error ? err.message : 'Could not create group'
        );
      }
    },
    [groupsAndProm, store]
  );

  const [transferAlertsOpen, setTransferAlertsOpen] = useState(false);
  const [dailyQuizOpen, setDailyQuizOpen] = useState(false);
  const [referEarnOpen, setReferEarnOpen] = useState(false);
  const [goldModalOpen, setGoldModalOpen] = useState(false);
  const [promModalOpen, setPromModalOpen] = useState(false);
  const [mirexTVOpen, setMirexTVOpen] = useState(true);
  const [mirexTVMounted, setMirexTVMounted] = useState(true);
  const [deepLinkVideoId, setDeepLinkVideoId] = useState<string | null>(null);
  const [incomingSharePayload, setIncomingSharePayload] =
    useState<IncomingSharePayload | null>(null);
  const [pendingTVUpload, setPendingTVUpload] = useState<{
    file: File | null;
    caption: string;
  } | null>(null);

  useEffect(() => {
    if (mirexTVOpen) {
      setMirexTVMounted(true);
    }
  }, [mirexTVOpen]);

  const mirexTV = useMirexTV({
    firebaseUser: store.firebaseUser,
    currentUid: store.currentUid,
    userPublic: store.userPublic,
    isCloudMode: store.isCloudMode,
    rewardProfile: rewards.rewardProfile,
    activePromCrowns: groupsAndProm.activePromCrowns,
    promHistory: groupsAndProm.myPromHistory,
    blockedUids: store.userPrivate.blockedUids || [],
    notify: store.notify,
  });

  // Handle ?tv=<videoId> deep-links & incoming Android/OS Web Share Target (?share-target=1)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tvId = params.get('tv');
    const isShareTarget = params.get('share-target') === '1';
    const qTitle = params.get('title') || '';
    const qText = params.get('text') || '';
    const qUrl = params.get('url') || '';

    if (tvId) {
      setDeepLinkVideoId(tvId);
      setActiveTab('vibes');
      setMirexTVOpen(true);
    }

    if (isShareTarget || qTitle || qText || qUrl) {
      void (async () => {
        let title = qTitle;
        let text = qText;
        let url = qUrl;
        let file: File | null = null;
        let previewUrl = '';
        let mimeType = '';

        try {
          if ('caches' in window) {
            const cache = await caches.open('mirex-share-target-v1');
            const metaResp = await cache.match('/_shared-meta.json');
            if (metaResp) {
              const meta = (await metaResp.json()) as {
                title?: string;
                text?: string;
                url?: string;
                hasMedia?: boolean;
                fileName?: string;
                mimeType?: string;
              };
              title = title || meta.title || '';
              text = text || meta.text || '';
              url = url || meta.url || '';
              if (meta.hasMedia) {
                const mediaResp = await cache.match('/_shared-media');
                if (mediaResp) {
                  const blob = await mediaResp.blob();
                  mimeType = meta.mimeType || blob.type || 'video/mp4';
                  file = new File([blob], meta.fileName || 'shared-media', {
                    type: mimeType,
                  });
                  previewUrl = URL.createObjectURL(file);
                }
              }
              await cache.delete('/_shared-meta.json');
              await cache.delete('/_shared-media');
            }
          }
        } catch {
          // Ignore cache unavailable errors
        }

        if (file || title || text || url) {
          setIncomingSharePayload({
            title,
            text,
            url,
            file,
            previewUrl,
            mimeType,
          });
        }
      })();
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const handleShareToMirexGroup = useCallback(
    async (groupOrConvId: string, text: string, mediaUrl?: string) => {
      let targetConvId = groupOrConvId;
      const already = store.conversations.some((c) => c.id === groupOrConvId);
      if (!already) {
        const grp = groupsAndProm.discoverableGroups.find(
          (g) => (g.conversationId || g.id) === groupOrConvId || g.id === groupOrConvId
        );
        if (grp) {
          targetConvId = await groupsAndProm.joinDiscoverableGroup(
            grp,
            store.ensureLocalGroupConversation
          );
        }
      }
      await store.sendMessage(targetConvId, {
        type: mediaUrl ? 'image' : 'text',
        text,
        mediaUrl,
      });
      store.setActiveConvId(targetConvId);
      setActiveTab('chats');
      setMirexTVOpen(false);
      store.notify('Shared to group chat!');
    },
    [groupsAndProm, store]
  );

  const handleShareToDirectChat = useCallback(
    async (convId: string, text: string, mediaUrl?: string) => {
      await store.sendMessage(convId, {
        type: mediaUrl ? 'image' : 'text',
        text,
        mediaUrl,
      });
      store.setActiveConvId(convId);
      setActiveTab('chats');
      setMirexTVOpen(false);
      store.notify('Shared to chat!');
    },
    [store]
  );

  const promSelectableTargets = useMemo<PromTargetOption[]>(() => {
    const byId = new Map<string, PromTargetOption>();
    store.conversations.forEach((c) => {
      if (c.id.startsWith('sys_') || (c.type === 'direct' && c.creatorId === 'mirex_official')) {
        return;
      }
      byId.set(c.id, {
        id: c.id,
        title: c.title || 'Chat',
        chatType: c.type === 'group' ? 'group' : 'direct',
      });
    });
    groupsAndProm.officialGroups.forEach((g) => {
      const cid = g.conversationId || g.id;
      if (!byId.has(cid)) {
        byId.set(cid, { id: cid, title: g.title, chatType: 'group' });
      }
    });
    groupsAndProm.communityGroups.forEach((g) => {
      const cid = g.conversationId || g.id;
      if (!byId.has(cid)) {
        byId.set(cid, { id: cid, title: g.title, chatType: 'group' });
      }
    });
    return Array.from(byId.values());
  }, [groupsAndProm.communityGroups, groupsAndProm.officialGroups, store.conversations]);

  useEffect(() => {
    if (!store.authReady) return;
    if (!store.isCloudMode && !offlinePreviewAccepted && !store.isGuest) {
      setOnboardingActive(true);
    }
  }, [store.authReady, store.isCloudMode, store.isGuest, offlinePreviewAccepted]);

  const handleLogCallMessage = useCallback(
    async (convId: string, callType: 'audio' | 'video', durationSec: number) => {
      if (!convId) return;
      await store.sendMessage(convId, {
        type: 'call',
        text: `${callType === 'video' ? 'Video' : 'Voice'} call`,
        callType,
        callDurationSec: durationSec,
      });
    },
    [store]
  );

  const rtc = useWebRTCCall({
    currentUid: store.currentUid,
    userPublic: store.userPublic,
    isCloudMode: store.isCloudMode,
    mediaQuality: store.userPrivate.mediaQuality,
    noiseSuppression: store.userPrivate.noiseSuppression,
    onLogLocalCall: store.addLocalCallRecord,
    onLogCallMessage: handleLogCallMessage,
  });

  // Parse ?invite=uid&name=... link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invUid = params.get('invite');
    const invName = params.get('name') || 'Mirex Friend';
    if (invUid && invUid !== 'local_me') {
      setPendingInvite({ uid: invUid, name: invName });
    }
  }, []);

  // Automatically connect with invited friend once authenticated
  useEffect(() => {
    if (!pendingInvite || !store.isCloudMode) return;
    if (pendingInvite.uid === store.currentUid) {
      setPendingInvite(null);
      return;
    }

    const connectInvite = async () => {
      await rewards.claimReferralInvite(pendingInvite.uid);
      const friendContact: Contact = {
        id: `inv_${pendingInvite.uid}`,
        ownerId: store.currentUid,
        name: pendingInvite.name,
        phone: '',
        email: '',
        linkedUid: pendingInvite.uid,
        photoUrl: '',
        source: 'directory',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await store.startDirectChat(friendContact);
      setActiveTab('chats');
      setPendingInvite(null);
      window.history.replaceState({}, '', window.location.pathname);
    };
    void connectInvite();
  }, [pendingInvite, store, rewards]);

  const activeConversation = useMemo(
    () => store.conversations.find((c) => c.id === store.activeConvId) || null,
    [store.activeConvId, store.conversations]
  );
  const isChatScreen = Boolean(activeConversation) || activeTab === 'livechat';
  const isMirexTVVisible =
    !onboardingActive &&
    overlayView === null &&
    !activeConversation &&
    (activeTab === 'vibes' || (mirexTVOpen && activeTab === 'updates'));

  // Clean browser/device Back navigation across open overlays & active chat
  useEffect(() => {
    const handlePopState = () => {
      if (lightboxPhoto) {
        setLightboxPhoto(null);
        return;
      }
      if (mirexAiOpen) {
        setMirexAiOpen(false);
        return;
      }
      if (contactsModalOpen) {
        setContactsModalOpen(false);
        return;
      }
      if (overlayView) {
        setOverlayView(null);
        return;
      }
      if (store.activeConvId) {
        store.setActiveConvId('');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [lightboxPhoto, mirexAiOpen, contactsModalOpen, overlayView, store]);

  const totalUnreadChats = useMemo(
    () =>
      store.conversations.reduce(
        (acc, c) =>
          acc + (!store.archivedConvIdSet.has(c.id) ? c.unreadCount || 0 : 0),
        0
      ),
    [store.archivedConvIdSet, store.conversations]
  );

  const handleStartConversationCall = useCallback(
    (conv: Conversation, type: 'audio' | 'video') => {
      const peerNamesByUid: Record<string, { displayName: string; photoUrl: string }> = {};
      conv.participantIds.forEach((uid) => {
        if (uid === store.currentUid) return;
        const prof = store.peerProfiles[uid];
        const mem = (store.membersByConv[conv.id] || []).find((m) => m.uid === uid);
        peerNamesByUid[uid] = {
          displayName: prof?.displayName || mem?.displayName || conv.title,
          photoUrl: prof?.photoUrl || mem?.photoUrl || conv.photoUrl || '',
        };
      });

      void rtc.startCall({
        conversationId: conv.id,
        title: conv.title,
        type,
        mode: conv.type,
        participantIds: conv.participantIds,
        peerNamesByUid,
      });
    },
    [rtc, store.currentUid, store.membersByConv, store.peerProfiles]
  );

  const handleStartDirectContactCall = useCallback(
    async (contact: Contact, type: 'audio' | 'video') => {
      const convId = await store.startDirectChat(contact);
      const targetUid = contact.linkedUid || `offline_${contact.id}`;
      void rtc.startCall({
        conversationId: convId,
        title: contact.name,
        type,
        mode: 'direct',
        participantIds: [store.currentUid, targetUid],
        peerNamesByUid: {
          [targetUid]: { displayName: contact.name, photoUrl: contact.photoUrl },
        },
      });
    },
    [rtc, store]
  );

  const openContacts = (tab: 'contacts' | 'invite') => {
    setContactsModalTab(tab);
    setContactsModalOpen(true);
  };

  const openMirexAI = (initialPrompt = '') => {
    setMirexAiPrompt(initialPrompt);
    setMirexAiOpen(true);
    try {
      window.history.pushState({ mirexAi: true }, '');
    } catch {
      // Ignore history errors in restricted frames
    }
  };

  const handleContinueAsGuest = () => {
    store.continueAsGuest();
    setOfflinePreviewAccepted(true);
    setOnboardingActive(false);
    setAuthModalOpen(false);
    setOverlayView(null);
    setActiveTab('chats');
  };

  const handleQuickCameraPhoto = async (file: File) => {
    const compressed = await compressImageFile(file, 1200, 260000);
    const caption = file.name.replace(/\.[^.]+$/, '') || 'Photo';
    store.addStandalonePhoto(compressed, caption);
    setCapturedPhoto({ url: compressed, caption });
  };

  const handleCreateGroupTeam = async (
    teamName: string,
    _color: string,
    selectedContacts: Contact[] = []
  ) => {
    const convId = await store.createGroup({
      title: teamName,
      description: `Official ${teamName} Fan Club Chat on Mirex`,
      selectedContacts,
    });
    if (convId) {
      await store.sendMessage(convId, {
        type: 'text',
        text: `You joined ${teamName} Group`,
      });
    }
    return convId;
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    { id: 'vibes', label: 'Vibes', icon: Film },
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnreadChats },
    { id: 'music', label: 'Music', icon: Music },
    { id: 'livechat', label: 'Chat', icon: MessageCircle },
    { id: 'updates', label: 'Updates', icon: CircleDot },
    { id: 'communities', label: 'Communities', icon: Users },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'football', label: 'Football', icon: Trophy },
    { id: 'worldroom', label: 'World Room', icon: Sparkles },
  ];

  const renderLeftPane = () => {
    if (overlayView === 'profile') {
      return (
        <ProfileView
          userPublic={store.userPublic}
          userPrivate={store.userPrivate}
          isCloudMode={store.isCloudMode}
          isGuest={store.isGuest}
          authLoading={store.authLoading}
          emailVerified={store.firebaseUser?.emailVerified}
          contacts={store.contacts}
          peerProfiles={store.peerProfiles}
          onBack={() => setOverlayView(null)}
          onSignIn={() => setAuthModalOpen(true)}
          onSignOut={async () => {
            await store.signOutUser();
            try {
              sessionStorage.removeItem(OFFLINE_PREVIEW_KEY);
            } catch {
              // Ignore storage error
            }
            setOfflinePreviewAccepted(false);
            setOverlayView(null);
            setOnboardingStep('method');
            setOnboardingActive(true);
          }}
          onResendVerification={() => void store.resendVerificationEmail()}
          onRefreshVerification={() => void store.refreshEmailVerificationStatus()}
          onOpenInvite={() => openContacts('invite')}
          onUnblockUser={store.unblockUser}
          promHistory={groupsAndProm.myPromHistory}
          onOpenPromModal={() => setPromModalOpen(true)}
          onUpdateProfile={store.updateProfile}
        />
      );
    }

    if (overlayView === 'photos') {
      return (
        <PhotosView
          photos={store.photos}
          conversations={store.conversations}
          onBack={() => setOverlayView(null)}
          onUploadPhoto={store.addStandalonePhoto}
          onShareToStatus={async (mediaUrl, caption) => {
            await store.createStatus({ type: 'image', mediaUrl, caption });
            setOverlayView(null);
            setActiveTab('updates');
          }}
          onSendToConversation={async (convId, mediaUrl, caption) => {
            await store.sendMessage(convId, { type: 'image', mediaUrl, text: caption });
            store.setActiveConvId(convId);
            setOverlayView(null);
            setActiveTab('chats');
          }}
          onOpenLightbox={(url, caption) => setLightboxPhoto({ url, caption })}
        />
      );
    }

    switch (activeTab) {
      case 'vibes':
        return <div className="h-full w-full bg-[#090B0E]" />;
      case 'chats':
        return (
          <ChatListPane
            conversations={store.conversations}
            activeConvId={store.activeConvId}
            currentUid={store.currentUid}
            contacts={store.contacts}
            peerProfiles={store.peerProfiles}
            messagesByConv={store.messagesByConv}
            membersByConv={store.membersByConv}
            starredMessages={store.starredMessages}
            archivedConvIdSet={store.archivedConvIdSet}
            pinnedConvIdSet={store.pinnedConvIdSet}
            mutedConvIdSet={store.mutedConvIdSet}
            blockedUidSet={store.blockedUidSet}
            typingUsersByConv={store.typingUsersByConv}
            draftsByConv={store.draftsByConv}
            isCloudMode={store.isCloudMode}
            isGuest={store.isGuest}
            userDisplayName={store.userPublic.displayName}
            theme={store.userPrivate.theme || 'light'}
            readReceipts={store.userPrivate.readReceipts}
            onSelectConv={(id) => {
              store.setActiveConvId(id);
              try {
                if (window.history.state?.mirexView !== 'chat') {
                  window.history.pushState({ mirexView: 'chat' }, '');
                }
              } catch {
                // Ignore history errors
              }
            }}
            onMarkUnread={store.markConversationUnread}
            onToggleArchive={(id) => void store.toggleArchiveConversation(id)}
            onTogglePin={store.togglePinConversation}
            onToggleMute={store.toggleMuteConversation}
            onBulkPin={store.setConversationsPinned}
            onBulkMute={store.setConversationsMuted}
            onBlockUser={store.blockUser}
            onDeleteConversations={(ids) => void store.deleteConversations(ids)}
            onOpenNewChat={() => openContacts('contacts')}
            onOpenNewGroup={() => {
              setActiveTab('communities');
              setAutoOpenNewGroup(true);
            }}
            onOpenInvite={() => openContacts('invite')}
            onOpenMirexAI={(prompt) => openMirexAI(prompt)}
            onOpenProfile={() => setOverlayView('profile')}
            onOpenPhotos={() => setOverlayView('photos')}
            onQuickCameraPhoto={(file) => void handleQuickCameraPhoto(file)}
            onToggleTheme={() =>
              void store.updateProfile({
                theme: store.userPrivate.theme === 'dark' ? 'light' : 'dark',
              })
            }
            onSignIn={() => setAuthModalOpen(true)}
            activePromCrowns={groupsAndProm.activePromCrowns}
            onOpenPromModal={() => setPromModalOpen(true)}
          />
        );
      case 'livechat':
        return (
          <LiveChatView
            firebaseUser={store.firebaseUser}
            currentUid={store.currentUid}
            userPublic={store.userPublic}
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onUpdateGuestName={(name) => void store.updateProfile({ displayName: name })}
            onNotify={store.notify}
            onOpenMusic={() => setActiveTab('music')}
          />
        );
      case 'updates':
        return (
          <StatusView
            statuses={store.statuses}
            channels={store.channels}
            channelPostsById={store.channelPostsById}
            activeChannelId={store.activeChannelId}
            onSelectChannel={store.setActiveChannelId}
            currentUid={store.currentUid}
            userPublic={store.userPublic}
            contacts={store.contacts}
            photos={store.photos}
            officialGroups={groupsAndProm.officialGroups}
            communityGroups={groupsAndProm.communityGroups}
            conversations={store.conversations}
            messagesByConv={store.messagesByConv}
            onJoinDiscoverableGroup={handleJoinDiscoverableGroup}
            onCreateCommunityGroup={handleCreateCommunityGroup}
            onCreateStatus={store.createStatus}
            onDeleteStatus={store.deleteStatus}
            onMarkViewed={store.markStatusViewed}
            onCreateChannel={store.createChannel}
            onToggleFollowChannel={store.toggleFollowChannel}
            onPostToChannel={store.postToChannel}
            onOpenProfile={() => setOverlayView('profile')}
            onReplyStatus={async (authorId, authorName, text) => {
              const contact: Contact = {
                id: `c_${authorId}`,
                ownerId: store.currentUid,
                name: authorName,
                phone: '',
                email: '',
                linkedUid: authorId,
                photoUrl: '',
                source: 'directory',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              const convId = await store.startDirectChat(contact);
              await store.sendMessage(convId, {
                type: 'text',
                text: `Replying to your status: "${text}"`,
              });
              store.setActiveConvId(convId);
              setActiveTab('chats');
              store.notify(`Reply sent to ${authorName}`);
            }}
            mirexTVOpen={mirexTVOpen}
            onOpenMirexTV={setMirexTVOpen}
            mirexTVVideoCount={mirexTV.videos.length}
          />
        );
      case 'communities':
        return (
          <GroupsView
            conversations={store.conversations}
            communities={store.communities}
            contacts={store.contacts}
            onSelectGroup={(id) => {
              store.setActiveConvId(id);
              setActiveTab('chats');
            }}
            onStartGroupCall={handleStartConversationCall}
            onCreateGroup={store.createGroup}
            onCreateCommunity={store.createCommunity}
            autoOpenModal={autoOpenNewGroup}
            onCloseAutoModal={() => setAutoOpenNewGroup(false)}
            onOpenProfile={() => setOverlayView('profile')}
          />
        );
      case 'calls':
        return (
          <CallsView
            calls={store.calls}
            scheduledCalls={store.scheduledCalls}
            favoriteContactIds={store.userPrivate.favoriteContactIds}
            currentUid={store.currentUid}
            contacts={store.contacts}
            conversations={store.conversations}
            isCloudMode={store.isCloudMode}
            peerProfiles={store.peerProfiles}
            onStartDirectCall={(c, t) => void handleStartDirectContactCall(c, t)}
            onStartConversationCall={handleStartConversationCall}
            onScheduleCall={store.scheduleCall}
            onDeleteScheduledCall={store.deleteScheduledCall}
            onShareScheduleInvite={async ({
              conversationIds,
              contacts: targetContacts,
              messageText,
            }) => {
              const allConvIds = new Set<string>(conversationIds);
              for (const contact of targetContacts) {
                const cid = await store.startDirectChat(contact);
                if (cid) allConvIds.add(cid);
              }
              const ids = Array.from(allConvIds);
              await Promise.all(
                ids.map((convId) =>
                  store.sendMessage(convId, {
                    type: 'text',
                    text: messageText,
                  })
                )
              );
              store.notify(
                `Meeting invite sent to ${ids.length} ${ids.length === 1 ? 'chat' : 'chats'}`
              );
              return ids[0];
            }}
            onOpenChat={(convId) => {
              store.setActiveConvId(convId);
              setActiveTab('chats');
            }}
            onToggleFavoriteContact={store.toggleFavoriteContact}
            onClearCalls={store.clearLocalCalls}
            onOpenProfile={() => setOverlayView('profile')}
          />
        );
      case 'music':
        return <MusicCatalogView onOpenProfile={() => setOverlayView('profile')} />;
      case 'worldroom':
        return (
          <WorldRoomView
            currentUid={store.currentUid}
            isSignedIn={store.isCloudMode && Boolean(store.firebaseUser)}
            userPublic={store.userPublic}
            myWorldProfile={rewards.myWorldProfile}
            worldProfiles={rewards.worldProfiles}
            worldMessages={rewards.worldMessages}
            activeRoomId={rewards.activeWorldRoomId}
            setActiveRoomId={rewards.setActiveWorldRoomId}
            worldFriendRequests={rewards.worldFriendRequests}
            worldFollowingIds={rewards.worldFollowingIds}
            blockedUidSet={store.blockedUidSet}
            balanceUgx={rewards.rewardProfile?.balanceUgx || 0}
            onSaveProfile={rewards.saveWorldProfile}
            onSendMessage={rewards.sendWorldMessage}
            onToggleReaction={rewards.toggleWorldReaction}
            onSendGiftUgx={rewards.sendWorldGiftUgx}
            onSendFriendRequest={rewards.sendWorldFriendRequest}
            onRespondFriendRequest={rewards.respondWorldFriendRequest}
            onToggleFollow={rewards.toggleFollowWorldUser}
            onBlockUser={async (uid, name) => {
              store.blockUser(uid, name);
            }}
            onReportUser={rewards.reportWorldUser}
            onOpenPrivateChat={async (peerUid, peerName, peerPhoto) => {
              const contact: Contact = {
                id: `wr_${peerUid}`,
                ownerId: store.currentUid,
                name: peerName,
                phone: '',
                email: '',
                linkedUid: peerUid.startsWith('offline_') ? '' : peerUid,
                photoUrl: peerPhoto,
                source: 'directory',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              const convId = await store.startDirectChat(contact);
              if (convId) {
                store.setActiveConvId(convId);
                setActiveTab('chats');
              }
            }}
            onStartDirectCall={async (peerUid, peerName, peerPhoto, callType) => {
              const contact: Contact = {
                id: `wr_call_${peerUid}`,
                ownerId: store.currentUid,
                name: peerName,
                phone: '',
                email: '',
                linkedUid: peerUid.startsWith('offline_') ? '' : peerUid,
                photoUrl: peerPhoto,
                source: 'directory',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              await handleStartDirectContactCall(contact, callType);
            }}
            onAddFriendToContacts={async (peerUid, peerName, peerPhoto) => {
              await store.addContact({
                name: peerName,
                phone: '',
                email: '',
                linkedUid: peerUid,
                photoUrl: peerPhoto,
                source: 'directory',
              });
            }}
            onOpenAuthPrompt={() => setAuthModalOpen(true)}
            onNotify={store.notify}
          />
        );
      case 'football':
        return (
          <FootballHubView
            currentUid={store.currentUid}
            conversations={store.conversations}
            contacts={store.contacts}
            peerProfiles={store.peerProfiles}
            directoryUsers={store.directoryUsers}
            worldProfiles={rewards.worldProfiles}
            liveMatches={rewards.liveMatches}
            upcomingMatches={rewards.upcomingMatches}
            finishedMatches={rewards.finishedMatches}
            liveStandings={rewards.standings}
            standingsLeague={rewards.standingsLeague}
            onChangeStandingsLeague={rewards.setStandingsLeague}
            allFootballNews={rewards.allFootballNews}
            breakingBanner={rewards.breakingBanner}
            footballSyncedAt={rewards.footballSyncedAt}
            footballApiError={rewards.footballApiError}
            standingsApiError={rewards.standingsApiError}
            unreadTransferAlertCount={rewards.unreadTransferAlertCount}
            isGoldActive={rewards.isGoldActive}
            rewardProfile={rewards.rewardProfile}
            onOpenTransferAlerts={() => {
              rewards.clearUnreadTransferAlerts();
              setTransferAlertsOpen(true);
            }}
            onOpenDailyQuiz={() => setDailyQuizOpen(true)}
            onOpenReferEarn={() => setReferEarnOpen(true)}
            onOpenGoldModal={() => setGoldModalOpen(true)}
            onRefreshLiveFootball={rewards.refreshLiveFootball}
            onStartPrivateChat={async (person) => {
              const existingContact = store.contacts.find(
                (c) =>
                  (c.linkedUid && c.linkedUid === person.uid) ||
                  c.name.toLowerCase() === person.displayName.toLowerCase()
              );
              const contactToChat: Contact = existingContact || {
                id: `fan_${person.uid}`,
                ownerId: store.currentUid,
                name: person.displayName,
                phone: '',
                email: '',
                linkedUid:
                  person.uid.startsWith('offline_') || person.uid.startsWith('fan_')
                    ? ''
                    : person.uid,
                photoUrl: person.photoUrl || '',
                source: 'directory',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              const convId = await store.startDirectChat(contactToChat);
              if (convId) {
                store.setActiveConvId(convId);
                setOverlayView(null);
                setActiveTab('chats');
              }
            }}
            onOpenChat={(convId) => {
              store.setActiveConvId(convId);
              setActiveTab('chats');
            }}
            onCreateGroupTeam={handleCreateGroupTeam}
            onAddGroupMember={store.addGroupMember}
            onSyncPhoneContacts={store.syncDevicePhoneContacts}
            onOpenProfile={() => setOverlayView('profile')}
            onOpenMirexAI={(prompt) => openMirexAI(prompt)}
            onOpenContacts={() => openContacts('contacts')}
            onShareToChat={async (convId, text) => {
              await store.sendMessage(convId, { type: 'text', text });
              store.notify('Shared to chat');
            }}
            officialGroups={groupsAndProm.officialGroups}
            communityGroups={groupsAndProm.communityGroups}
            onJoinDiscoverableGroup={handleJoinDiscoverableGroup}
            onNotify={store.notify}
          />
        );
    }
  };

  return (
    <MusicProvider
      musicWhileChattingEnabled={store.userPrivate.musicWhileChatting !== false}
      onToggleMusicSetting={(enabled) =>
        void store.updateProfile({ musicWhileChatting: enabled })
      }
    >
    <div className="h-dvh w-screen overflow-hidden flex flex-col lg:flex-row bg-white dark:bg-[#111B21]">
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}

      {store.authReady && onboardingActive && (
        <WhatsAppSignInFlow
          initialStep={onboardingStep}
          isCloudMode={store.isCloudMode}
          authLoading={store.authLoading}
          emailVerified={store.firebaseUser?.emailVerified}
          userPublic={store.userPublic}
          userPrivate={store.userPrivate}
          onGoogleSignIn={store.signInWithGoogle}
          onEmailSignUp={store.signUpWithEmail}
          onEmailSignIn={store.signInWithEmail}
          onResetPassword={store.resetPassword}
          onStartPhoneAuth={store.startPhoneAuth}
          onConfirmPhoneOtp={store.confirmPhoneOtp}
          onResendVerificationEmail={store.resendVerificationEmail}
          onRefreshEmailVerification={store.refreshEmailVerificationStatus}
          onUpdateProfile={store.updateProfile}
          onFinishOnboarding={() => {
            setOnboardingActive(false);
            setOnboardingStep('welcome');
            setOverlayView(null);
            setActiveTab('chats');
            store.setActiveConvId('');
          }}
          onSkipOffline={() => {
            try {
              sessionStorage.setItem(OFFLINE_PREVIEW_KEY, '1');
            } catch {
              // Ignore storage error
            }
            setOfflinePreviewAccepted(true);
            setOnboardingActive(false);
          }}
          onContinueAsGuest={handleContinueAsGuest}
        />
      )}

      {/* Pending Invite Banner when opened via invite link */}
      {pendingInvite && !store.isCloudMode && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 max-w-md w-[92%] bg-[#1DAA61] text-white px-4 py-2.5 rounded-2xl shadow-lg border border-white/15 flex items-center justify-between gap-3">
          <span className="text-xs font-medium truncate">
            Sign up or sign in to chat live with {pendingInvite.name}
          </span>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-white text-[#075E54] text-xs font-bold shrink-0 hover:bg-[#D8FDD2] transition-colors cursor-pointer"
          >
            Connect
          </button>
        </div>
      )}

      {/* Desktop Left Icon Navigation Rail */}
      <aside className="hidden lg:flex flex-col items-center justify-between w-[68px] py-4 bg-[#F7F8FA] dark:bg-[#202C33] border-r border-black/8 dark:border-white/10 shrink-0">
        <div className="flex flex-col items-center gap-2.5 w-full">
          <button
            type="button"
            onClick={() => {
              setOverlayView(null);
              setActiveTab('chats');
              store.setActiveConvId('');
            }}
            title="Mirex"
            className="w-10 h-10 rounded-2xl bg-[#25D366] text-white flex items-center justify-center shadow-sm mb-2 cursor-pointer hover:scale-[1.03] transition-transform"
          >
            <span className="font-bold text-lg">M</span>
          </button>

          {navItems.map((item) => {
            const Icon = item.icon;
            const active = overlayView === null && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setOverlayView(null);
                  setActiveTab(item.id);
                  if (item.id === 'vibes') {
                    setMirexTVOpen(true);
                    store.setActiveConvId('');
                  } else {
                    setMirexTVOpen(false);
                    if (
                      item.id === 'football' ||
                      item.id === 'worldroom' ||
                      item.id === 'livechat' ||
                      item.id === 'music'
                    ) {
                      store.setActiveConvId('');
                    }
                  }
                }}
                title={item.label}
                aria-label={item.label}
                className={`relative w-12 h-11 rounded-2xl flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#111B21] dark:text-[#D9FDD3]'
                    : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.badge && item.badge > 0 ? (
                  <span className="absolute top-1 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => openMirexAI()}
            title="Ask Mirex AI"
            aria-label="Ask Mirex AI"
            className="w-12 h-11 rounded-2xl flex items-center justify-center hover:bg-[#0064E0]/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#7C3AED] p-[2.5px] flex items-center justify-center">
              <span className="w-full h-full rounded-full bg-[#F7F8FA] dark:bg-[#202C33]" />
            </span>
          </button>
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOverlayView((v) => (v === 'photos' ? null : 'photos'))}
            title="Photos & Media"
            aria-label="Photos & Media"
            className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-colors cursor-pointer ${
              overlayView === 'photos'
                ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#111B21] dark:text-[#D9FDD3]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => openContacts('contacts')}
            title="Contacts"
            aria-label="Contacts"
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <UserPlus className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setOverlayView((v) => (v === 'profile' ? null : 'profile'))}
            title="Profile & Settings"
            aria-label="Profile & Settings"
            className={`p-1 rounded-full transition-all cursor-pointer ${
              overlayView === 'profile'
                ? 'ring-2 ring-[#25D366]'
                : 'hover:ring-2 hover:ring-[#25D366]/40'
            }`}
          >
            <Avatar
              name={store.userPublic.displayName}
              photoUrl={store.userPublic.photoUrl}
              size="sm"
            />
          </button>
        </div>
      </aside>

      {/* Left Column (Mobile Full-Screen Main Screens, Wide Hub for Football / World Room, or Desktop Sidebar List) */}
      <section
        className={`flex flex-col h-full ${
          overlayView === null &&
          (activeTab === 'football' ||
            activeTab === 'worldroom' ||
            activeTab === 'livechat' ||
            activeTab === 'music') &&
          !activeConversation
            ? 'flex-1 min-w-0'
            : 'w-full lg:w-[390px] xl:w-[420px] lg:border-r border-black/8 dark:border-white/10 shrink-0'
        } bg-white dark:bg-[#111B21] ${
          activeConversation ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Active Screen Content */}
        <div className="flex-1 min-h-0 overflow-hidden pb-[95px] lg:pb-0">{renderLeftPane()}</div>

        {/* Mobile Bottom Navigation Bar */}
        {overlayView === null && !onboardingActive && (
          <nav
            aria-label="Primary navigation"
            className="fixed bottom-0 inset-x-0 lg:hidden h-[85px] bg-black dark:bg-black border-t border-white/20 flex items-center overflow-x-auto no-scrollbar px-3 gap-3 z-[9999] shadow-2xl"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id === 'vibes') {
                      setMirexTVOpen(true);
                      store.setActiveConvId('');
                    } else {
                      setMirexTVOpen(false);
                      if (
                        item.id === 'football' ||
                        item.id === 'worldroom' ||
                        item.id === 'livechat' ||
                        item.id === 'music'
                      ) {
                        store.setActiveConvId('');
                      }
                    }
                  }}
                  className="relative flex flex-col items-center justify-center h-full gap-1 cursor-pointer shrink-0 min-w-[56px] px-1"
                >
                  <div
                    className={`relative px-2 py-1.5 rounded-full transition-colors flex items-center justify-center ${
                      active
                        ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#111B21] dark:text-[#D9FDD3]'
                        : 'text-[#54656F] dark:text-[#8696A0]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'stroke-[2.25]' : ''}`} />
                    {item.badge && item.badge > 0 ? (
                      <span className="absolute -top-1 right-0.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-[#25D366] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </div>
                  <span
                    className={`text-[10px] leading-none truncate max-w-full ${
                      active
                        ? 'text-[#111B21] dark:text-[#E9EDEF] font-bold'
                        : 'text-[#54656F] dark:text-[#8696A0] font-medium'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </section>

      {/* Right Main Pane: Active ChatWindow or Desktop Welcome Workspace */}
      <main
        className={`flex-1 h-full min-w-0 ${
          activeConversation
            ? 'flex'
            : overlayView === null &&
                (activeTab === 'football' ||
                  activeTab === 'worldroom' ||
                  activeTab === 'livechat' ||
                  activeTab === 'music')
            ? 'hidden'
            : 'hidden lg:flex'
        }`}
      >
        {activeConversation ? (() => {
          const activePeerUid =
            activeConversation.type === 'direct'
              ? activeConversation.participantIds.find((id) => id !== store.currentUid) || ''
              : '';
          return (
          <ChatWindow
            conversation={activeConversation}
            conversations={store.conversations}
            messages={store.messagesByConv[activeConversation.id] || []}
            members={store.membersByConv[activeConversation.id] || []}
            currentUid={store.currentUid}
            contacts={store.contacts}
            peerProfiles={store.peerProfiles}
            readReceipts={store.userPrivate.readReceipts}
            starredIdSet={store.starredIdSet}
            typingUsers={store.typingUsersByConv[activeConversation.id] || []}
            draftText={store.draftsByConv[activeConversation.id] || ''}
            isArchived={store.archivedConvIdSet.has(activeConversation.id)}
            isPinned={store.pinnedConvIdSet.has(activeConversation.id)}
            isMuted={store.mutedConvIdSet.has(activeConversation.id)}
            isBlocked={Boolean(activePeerUid && store.blockedUidSet.has(activePeerUid))}
            isGuest={store.isGuest}
            isCloudMode={store.isCloudMode}
            userDisplayName={store.userPublic.displayName}
            wallpaper={store.userPrivate.chatWallpaper || 'doodle'}
            unreadBanner={
              store.activeUnreadBanner?.convId === activeConversation.id
                ? store.activeUnreadBanner
                : null
            }
            onSignIn={() => setAuthModalOpen(true)}
            onChangeWallpaper={(wallpaper) =>
              void store.updateProfile({ chatWallpaper: wallpaper })
            }
            onDraftChange={store.setDraftForConv}
            onToggleArchive={(id) => void store.toggleArchiveConversation(id)}
            onTogglePin={store.togglePinConversation}
            onToggleMute={store.toggleMuteConversation}
            onClearChat={store.clearConversationMessages}
            onBlockUser={store.blockUser}
            onUnblockUser={store.unblockUser}
            onReportSpam={store.reportSpamUser}
            onQuickAddContact={store.addContact}
            onDeleteMultipleMessages={store.deleteMultipleMessages}
            onMarkUnread={store.markConversationUnread}
            onBack={() => store.setActiveConvId('')}
            onSendMessage={store.sendMessage}
            onForwardMessage={store.forwardMessage}
            onSetTyping={store.setTypingState}
            onDeleteForMe={store.deleteMessageForMe}
            onDeleteForEveryone={store.deleteMessageForEveryone}
            onToggleStar={store.toggleStarMessage}
            onToggleReaction={store.toggleMessageReaction}
            onStartCall={(type) =>
              handleStartConversationCall(activeConversation, type)
            }
            onAddGroupMember={store.addGroupMember}
            onRemoveGroupMember={store.removeGroupMember}
            onSyncPhoneContacts={store.syncDevicePhoneContacts}
            onOpenPhoto={(url, caption) => setLightboxPhoto({ url, caption })}
            onOpenMirexAI={(prompt) => openMirexAI(prompt)}
            onUpdateGroupInfo={store.updateGroupInfo}
            onOpenFootballLive={() => {
              store.setActiveConvId('');
              setOverlayView(null);
              setActiveTab('football');
            }}
            onStartPrivateChat={async (person) => {
              const existingContact = store.contacts.find(
                (c) =>
                  (c.linkedUid && c.linkedUid === person.uid) ||
                  c.name.toLowerCase() === person.displayName.toLowerCase()
              );
              const contactToChat: Contact = existingContact || {
                id: `fan_${person.uid}`,
                ownerId: store.currentUid,
                name: person.displayName,
                phone: '',
                email: '',
                linkedUid:
                  person.uid.startsWith('offline_') || person.uid.startsWith('fan_')
                    ? ''
                    : person.uid,
                photoUrl: person.photoUrl || '',
                source: 'directory',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              const convId = await store.startDirectChat(contactToChat);
              if (convId) {
                store.setActiveConvId(convId);
                setOverlayView(null);
                setActiveTab('chats');
              }
            }}
            goldMapByUid={rewards.goldMapByUid}
            isGoldActive={rewards.isGoldActive}
            groupFanAwards={rewards.groupFanAwards}
            onClaimFanAward={rewards.claimOrRecordGroupFanWinner}
            onOpenGoldModal={() => setGoldModalOpen(true)}
            activePromCrowns={groupsAndProm.activePromCrowns}
            onClaimPromCrownAfterPayment={groupsAndProm.claimPromCrownAfterPayment}
            onOpenMusic={() => {
              store.setActiveConvId('');
              setActiveTab('music');
            }}
            onNotify={store.notify}
          />
          );
        })() : (
          <div className="flex-1 flex flex-col items-center justify-center mirex-wallpaper p-8 text-center">
            <div className="max-w-md w-full bg-white/95 dark:bg-[#172329]/95 backdrop-blur-md rounded-3xl p-8 shadow-sm border border-black/8 dark:border-white/10 border-b-[5px] border-b-[#25D366] space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-[#25D366] text-white flex items-center justify-center mx-auto shadow-lg shadow-[#25D366]/25">
                <MessageSquare className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  Mirex Messenger
                </h1>
                <p className="text-sm text-[#667781] dark:text-[#8696A0]">
                  Select a chat to start messaging, ask Mirex AI anything, sync phone contacts, or start HD voice &amp; video calls.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openContacts('contacts')}
                  className="flex items-center justify-center gap-2 h-11 rounded-xl bg-[#25D366] text-white text-xs font-semibold hover:bg-[#1DAA61] transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Contacts
                </button>
                <button
                  type="button"
                  onClick={() => openMirexAI()}
                  className="flex items-center justify-center gap-2 h-11 rounded-xl bg-[#EEF6FF] dark:bg-[#132538] text-[#0064E0] dark:text-[#38BDF8] text-xs font-semibold hover:bg-[#DCEEFF] dark:hover:bg-[#1A3550] transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-[#0064E0] dark:text-[#38BDF8]" />
                  Ask Mirex AI
                </button>
                <button
                  type="button"
                  onClick={() => openContacts('invite')}
                  className="flex items-center justify-center gap-2 h-11 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] transition-colors cursor-pointer"
                >
                  <Video className="w-4 h-4 text-[#1DAA61] dark:text-[#25D366]" />
                  Invite Friends
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOverlayView(null);
                    setActiveTab('calls');
                  }}
                  className="flex items-center justify-center gap-2 h-11 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] transition-colors cursor-pointer"
                >
                  <Phone className="w-4 h-4 text-[#1DAA61] dark:text-[#25D366]" />
                  Voice &amp; Video Calls
                </button>
              </div>

              <div className="pt-2 flex flex-col items-center gap-2.5">
                <PWAInstallButton compact />
                <div className="flex items-center justify-center gap-1.5 text-xs text-[#667781] dark:text-[#8696A0]">
                  <Lock className="w-3.5 h-3.5 text-[#1DAA61]" />
                  <span>End-to-end private chats &amp; real-time sync</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mirex AI Assistant Modal */}
      <MirexAIModal
        isOpen={mirexAiOpen}
        initialPrompt={mirexAiPrompt}
        conversations={store.conversations}
        onSendToChat={async (convId, text) => {
          await store.sendMessage(convId, { type: 'text', text });
          store.setActiveConvId(convId);
          setOverlayView(null);
          setActiveTab('chats');
          store.notify('Sent to chat');
        }}
        onClose={() => setMirexAiOpen(false)}
      />

      {/* Quick Camera Photo Share Sheet */}
      {capturedPhoto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-4 py-3 border-b border-black/5 dark:border-white/5 flex items-center justify-between">
              <h3 className="font-semibold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Share Captured Photo
              </h3>
              <button
                type="button"
                onClick={() => setCapturedPhoto(null)}
                className="p-1 rounded-full text-[#54656F] dark:text-[#8696A0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-3 overflow-y-auto">
              <img
                src={capturedPhoto.url}
                alt={capturedPhoto.caption}
                className="w-full max-h-48 object-cover rounded-xl bg-black/5"
              />
              <button
                type="button"
                onClick={async () => {
                  await store.createStatus({
                    type: 'image',
                    mediaUrl: capturedPhoto.url,
                    caption: capturedPhoto.caption,
                  });
                  setCapturedPhoto(null);
                  setActiveTab('updates');
                }}
                className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-[#25D366] text-white text-xs font-semibold hover:bg-[#1DAA61] cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Post to My Status (24h)
              </button>

              <p className="text-xs font-semibold text-[#667781] dark:text-[#8696A0] pt-1">
                Or send to a chat
              </p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {store.conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={async () => {
                      await store.sendMessage(conv.id, {
                        type: 'image',
                        mediaUrl: capturedPhoto.url,
                        text: capturedPhoto.caption,
                      });
                      setCapturedPhoto(null);
                      store.setActiveConvId(conv.id);
                      setActiveTab('chats');
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-left cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {conv.title}
                    </span>
                    <Send className="w-3.5 h-3.5 text-[#1DAA61] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Contacts, Phonebook Sync & Invite Modal (Screen 5) */}
      <ContactsModal
        isOpen={contactsModalOpen}
        initialTab={contactsModalTab}
        contacts={store.contacts}
        conversations={store.conversations}
        messagesByConv={store.messagesByConv}
        peerProfiles={store.peerProfiles}
        directoryUsers={store.directoryUsers}
        currentUid={store.currentUid}
        userPublic={store.userPublic}
        isCloudMode={store.isCloudMode}
        onClose={() => setContactsModalOpen(false)}
        onStartChat={async (contact) => {
          await store.startDirectChat(contact);
          setOverlayView(null);
          setActiveTab('chats');
        }}
        onStartCall={(c, t) => void handleStartDirectContactCall(c, t)}
        onSyncPhoneContacts={store.syncDevicePhoneContacts}
        onImportVCard={store.importVCardContacts}
        onImportPhoneLines={store.importBulkPhoneNumbers}
        onAddContact={store.addContact}
        onLookupFriend={store.lookupDirectoryFriend}
        onRefreshDirectory={store.refreshContactsDirectory}
        onNewGroup={() => {
          setOverlayView(null);
          setActiveTab('communities');
          setAutoOpenNewGroup(true);
        }}
        onNotify={store.notify}
      />

      {/* Email, Phone & Google Authentication Modal */}
      <AuthModal
        isOpen={authModalOpen}
        authLoading={store.authLoading}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={store.signInWithGoogle}
        onEmailSignUp={store.signUpWithEmail}
        onEmailSignIn={store.signInWithEmail}
        onResetPassword={store.resetPassword}
        onStartPhoneAuth={store.startPhoneAuth}
        onConfirmPhoneOtp={store.confirmPhoneOtp}
        onContinueAsGuest={!store.isCloudMode ? handleContinueAsGuest : undefined}
      />

      {/* Full-Screen 1-on-1 & Group Voice/Video Call Overlay */}
      <CallOverlay
        activeCall={rtc.activeCall}
        incomingCall={rtc.incomingCall}
        callPhase={rtc.callPhase}
        localStream={rtc.localStream}
        remotePeers={rtc.remotePeers}
        userPublic={store.userPublic}
        contacts={store.contacts}
        micEnabled={rtc.micEnabled}
        camEnabled={rtc.camEnabled}
        speakerEnabled={rtc.speakerEnabled}
        durationSec={rtc.durationSec}
        mediaNotice={rtc.mediaNotice}
        localAudioLevel={rtc.localAudioLevel}
        remoteAudioReceiving={rtc.remoteAudioReceiving}
        remoteAudioLevel={rtc.remoteAudioLevel}
        onAcceptIncoming={rtc.acceptIncomingCall}
        onDeclineIncoming={rtc.declineIncomingCall}
        onToggleMic={rtc.toggleMic}
        onToggleCamera={rtc.toggleCamera}
        onSwitchCamera={rtc.switchCamera}
        onToggleSpeaker={() => rtc.setSpeakerEnabled((v) => !v)}
        onInvitePeer={rtc.invitePeerToCall}
        onEndCall={rtc.endCall}
      />

      {/* Persistent Mirex Vibes Video Feed (Keep-alive across tab switches so playback resumes seamlessly) */}
      {mirexTVMounted && (
        <div
          aria-hidden={!isMirexTVVisible}
          className={
            isMirexTVVisible
              ? 'fixed inset-0 lg:left-[68px] z-50'
              : 'fixed inset-0 lg:left-[68px] -z-10 opacity-0 pointer-events-none invisible'
          }
        >
          <MirexTVView
            currentUid={store.currentUid}
            userPublic={store.userPublic}
            isCloudMode={store.isCloudMode}
            isVisible={isMirexTVVisible}
            isLoadingFeed={mirexTV.videosLoading}
            videos={mirexTV.videos}
            followingUidSet={mirexTV.followingUidSet}
            activeAds={mirexTV.activeAds}
            allAds={mirexTV.ads}
            reports={mirexTV.reports}
            ownerLedger={mirexTV.ownerLedger}
            ownerRevenueSummary={mirexTV.ownerRevenueSummary}
            isOwnerAdmin={mirexTV.isOwnerAdmin}
            promCreatorUidSet={mirexTV.promCreatorUidSet}
            rewardProfile={rewards.rewardProfile}
            officialGroups={groupsAndProm.officialGroups}
            communityGroups={groupsAndProm.communityGroups}
            conversations={store.conversations}
            initialVideoId={deepLinkVideoId}
            pendingUploadFile={pendingTVUpload?.file || null}
            pendingUploadCaption={pendingTVUpload?.caption || ''}
            onClearPendingUpload={() => setPendingTVUpload(null)}
            onLoadMoreVideos={mirexTV.loadMoreVideos}
            getCreatorStats={mirexTV.getCreatorStats}
            onExitMirexTV={() => {
              setMirexTVOpen(false);
              if (activeTab === 'vibes') {
                setActiveTab('chats');
              }
            }}
            onPublishVideo={mirexTV.publishVideo}
            onAlsoPostStatus={async (st) => {
              await store.createStatus(st);
            }}
            onIncrementView={mirexTV.incrementView}
            onToggleLike={mirexTV.toggleLike}
            onSubscribeComments={mirexTV.subscribeComments}
            onAddComment={mirexTV.addComment}
            onToggleFollow={mirexTV.toggleFollow}
            onSendGift={mirexTV.sendCreatorGift}
            onBoostVideo={mirexTV.boostVideo}
            onReportVideo={mirexTV.reportVideo}
            onDeleteVideo={mirexTV.deleteVideo}
            onBlockUser={store.blockUser}
            onCreateAd={mirexTV.createSponsoredAd}
            onToggleAdActive={mirexTV.toggleAdActive}
            onDeleteAd={mirexTV.deleteAd}
            onSendToGroup={handleShareToMirexGroup}
            onSendToDirectChat={handleShareToDirectChat}
            onRequireSignIn={() => setAuthModalOpen(true)}
            onNotify={store.notify}
          />
        </div>
      )}

      {/* Global Music Mini Bar & Full Music Player Modal (Hidden completely on chat screen, Mirex Vibes & onboarding) */}
      <MusicPlayerOverlay isChatScreen={isChatScreen || isMirexTVVisible || onboardingActive} />

      {/* Photo Lightbox */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label="Close photo"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxPhoto.url}
            alt={lightboxPhoto.caption || 'Photo'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-xl object-contain"
          />
          {lightboxPhoto.caption && (
            <p className="mt-3 text-sm text-white/90 text-center max-w-lg">
              {lightboxPhoto.caption}
            </p>
          )}
        </div>
      )}

      {/* Transfer Alerts Modal */}
      <TransferAlertsModal
        isOpen={transferAlertsOpen}
        onClose={() => setTransferAlertsOpen(false)}
        alerts={rewards.transferAlerts}
        allNews={rewards.allFootballNews}
        pushEnabled={rewards.transferPushEnabled}
        onTogglePush={() => void rewards.toggleTransferPush()}
        onRefresh={() => void rewards.refreshLiveFootball()}
      />

      {/* Daily Quiz Modal */}
      <DailyQuizModal
        isOpen={dailyQuizOpen}
        onClose={() => setDailyQuizOpen(false)}
        quiz={rewards.dailyQuiz}
        loading={rewards.quizLoading}
        error={rewards.quizError}
        rewardProfile={rewards.rewardProfile}
        isSignedIn={store.isCloudMode && Boolean(store.firebaseUser)}
        onFetchQuiz={rewards.fetchDailyQuiz}
        onSubmitAnswer={rewards.submitDailyQuizAnswer}
      />

      {/* Refer & Earn Modal */}
      <ReferAndEarnModal
        isOpen={referEarnOpen}
        onClose={() => setReferEarnOpen(false)}
        currentUid={store.currentUid}
        displayName={store.userPublic.displayName}
        rewardProfile={rewards.rewardProfile}
        teamReferrals={rewards.teamReferrals}
        ledger={rewards.ledger}
        isSignedIn={store.isCloudMode && Boolean(store.firebaseUser)}
        onNotify={store.notify}
      />

      {/* Mirex Gold Modal */}
      <MirexGoldModal
        isOpen={goldModalOpen}
        onClose={() => setGoldModalOpen(false)}
        currentUid={store.currentUid}
        displayName={store.userPublic.displayName}
        isGoldActive={rewards.isGoldActive}
        rewardProfile={rewards.rewardProfile}
        isSignedIn={store.isCloudMode && Boolean(store.firebaseUser)}
        onActivateGold={rewards.activateGoldAfterPayment}
        onSelectGoldWallpaper={() =>
          void store.updateProfile({ chatWallpaper: 'gold_premium' })
        }
        onNotify={store.notify}
      />

      {/* Global Prom King / Queen Payment Modal (from Chats List or Profile) */}
      <PromPaymentModal
        open={promModalOpen}
        onClose={() => setPromModalOpen(false)}
        conversationId={promSelectableTargets[0]?.id || ''}
        conversationTitle={promSelectableTargets[0]?.title || 'Select Group or Chat'}
        chatType={promSelectableTargets[0]?.chatType || 'group'}
        currentUid={store.currentUid}
        userDisplayName={store.userPublic.displayName || 'Mirex User'}
        isCloudMode={store.isCloudMode}
        activeKing={null}
        activeQueen={null}
        activeMonarch={null}
        selectableTargets={promSelectableTargets}
        activePromCrowns={groupsAndProm.activePromCrowns}
        onEnsureTargetJoined={async (targetId) => {
          const alreadyConv = store.conversations.some((c) => c.id === targetId);
          if (alreadyConv) return;
          const matchedGroup = groupsAndProm.discoverableGroups.find(
            (g) => (g.conversationId || g.id) === targetId || g.id === targetId
          );
          if (matchedGroup) {
            await groupsAndProm.joinDiscoverableGroup(
              matchedGroup,
              store.ensureLocalGroupConversation
            );
          }
        }}
        onClaimCrownAfterPayment={groupsAndProm.claimPromCrownAfterPayment}
        onRequireSignIn={() => setAuthModalOpen(true)}
      />

      {/* Incoming Share Target Picker ("Share to:" from TikTok/YouTube/Gallery) */}
      <ShareToMirexModal
        open={Boolean(incomingSharePayload)}
        onClose={() => {
          if (incomingSharePayload?.previewUrl) {
            URL.revokeObjectURL(incomingSharePayload.previewUrl);
          }
          setIncomingSharePayload(null);
        }}
        mode="incoming"
        incomingPayload={incomingSharePayload}
        conversations={store.conversations}
        officialGroups={groupsAndProm.officialGroups}
        communityGroups={groupsAndProm.communityGroups}
        onSendToGroup={handleShareToMirexGroup}
        onSendToDirectChat={handleShareToDirectChat}
        onPostToStatus={async (st) => {
          await store.createStatus(st);
        }}
        onOpenMirexTVUpload={(file, caption) => {
          setPendingTVUpload({ file, caption });
          setActiveTab('vibes');
          setMirexTVOpen(true);
        }}
        onNotify={store.notify}
      />

      {/* Offline Status Banner */}
      <OfflineIndicator />

      {/* Toast Feedback */}
      {store.toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[10010] px-4 py-2 rounded-xl bg-[#111B21] dark:bg-white text-white dark:text-[#111B21] text-xs font-medium shadow-lg"
        >
          {store.toast}
        </div>
      )}
    </div>
    </MusicProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MirexApp />
    </ErrorBoundary>
  );
}
