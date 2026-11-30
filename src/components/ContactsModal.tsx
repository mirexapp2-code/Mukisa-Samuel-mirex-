import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  FileUp,
  Image as ImageIcon,
  Link2,
  ListPlus,
  MessageCircle,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { Contact, Conversation, Message, UserPublic } from '../types/mirex';
import { isProfileOnline } from '../lib/mediaUtils';
import { Avatar } from './Avatar';

const CONTACTS_PERMISSION_KEY = 'mirex_contacts_permission_v1';

interface ContactsModalProps {
  isOpen: boolean;
  initialTab?: 'contacts' | 'invite';
  contacts: Contact[];
  conversations?: Conversation[];
  messagesByConv?: Record<string, Message[]>;
  peerProfiles?: Record<string, UserPublic>;
  directoryUsers?: UserPublic[];
  currentUid: string;
  userPublic: UserPublic;
  isCloudMode: boolean;
  onClose: () => void;
  onStartChat: (contact: Contact) => Promise<void>;
  onStartCall: (contact: Contact, type: 'audio' | 'video') => void;
  onSyncPhoneContacts: () => Promise<{
    supported: boolean;
    blockedByFrame?: boolean;
    importedCount: number;
    onlineMatchedCount?: number;
  }>;
  onImportVCard: (file: File) => Promise<number>;
  onImportPhoneLines: (
    rawText: string
  ) => Promise<{ importedCount: number; onlineMatchedCount: number }>;
  onAddContact: (input: {
    name: string;
    phone?: string;
    email?: string;
    linkedUid?: string;
    photoUrl?: string;
    source?: 'manual' | 'directory';
  }) => Promise<Contact>;
  onLookupFriend: (
    identifier: string
  ) => Promise<{ uid: string; displayName: string; photoUrl: string; about: string } | null>;
  onRefreshDirectory: () => Promise<number>;
  onNotify: (msg: string) => void;
  onNewGroup?: () => void;
}

export function ContactsModal({
  isOpen,
  initialTab = 'contacts',
  contacts,
  conversations = [],
  messagesByConv = {},
  peerProfiles = {},
  directoryUsers = [],
  currentUid,
  userPublic,
  isCloudMode,
  onClose,
  onStartChat,
  onStartCall,
  onSyncPhoneContacts,
  onImportVCard,
  onImportPhoneLines,
  onAddContact,
  onLookupFriend,
  onRefreshDirectory,
  onNotify,
  onNewGroup,
}: ContactsModalProps) {
  const [tab, setTab] = useState<'contacts' | 'add' | 'invite'>(initialTab);
  const [permissionGranted, setPermissionGranted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CONTACTS_PERMISSION_KEY) === 'granted';
    } catch {
      return false;
    }
  });
  const [contactFilter, setContactFilter] = useState<'all' | 'mirex' | 'invite'>('all');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [copied, setCopied] = useState(false);
  const [phoneFallbackHint, setPhoneFallbackHint] = useState<'unsupported' | 'frame' | null>(null);
  const [showLineDrawer, setShowLineDrawer] = useState(false);
  const [lineNumbersText, setLineNumbersText] = useState('');
  const [importingLines, setImportingLines] = useState(false);
  const [inviteChoiceContact, setInviteChoiceContact] = useState<Contact | null>(null);
  const [selectedContactInfo, setSelectedContactInfo] = useState<Contact | null>(null);
  const [activeMediaTab, setActiveMediaTab] = useState<'media' | 'links' | 'docs' | null>(null);
  const [lookupResult, setLookupResult] = useState<{
    checked: boolean;
    found: { uid: string; displayName: string; photoUrl: string; about: string } | null;
  }>({ checked: false, found: null });
  const vcfRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setPhoneFallbackHint(null);
      setInviteChoiceContact(null);
      setSelectedContactInfo(null);
      setActiveMediaTab(null);
      if (
        permissionGranted &&
        isCloudMode &&
        contacts.some((c) => !c.linkedUid && (c.phone || c.email))
      ) {
        void onRefreshDirectory();
      }
    }
  }, [isOpen, initialTab, permissionGranted, isCloudMode, contacts, onRefreshDirectory]);

  const inviteUrl = useMemo(() => {
    const base = window.location.origin;
    if (!isCloudMode || currentUid === 'local_me') {
      return base;
    }
    return `${base}/?invite=${encodeURIComponent(currentUid)}&name=${encodeURIComponent(
      userPublic.displayName
    )}`;
  }, [currentUid, isCloudMode, userPublic.displayName]);

  const inviteMessageText = useMemo(
    () =>
      `Hey! Join me on Mirex, it's like WhatsApp but for football and AI! Download Mirex here: ${inviteUrl}`,
    [inviteUrl]
  );

  const whatsappShareUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(inviteMessageText)}`,
    [inviteMessageText]
  );

  const isOnMirex = useMemo(
    () => (c: Contact) =>
      isCloudMode
        ? Boolean(c.linkedUid && !c.linkedUid.startsWith('offline_'))
        : Boolean(c.linkedUid),
    [isCloudMode]
  );

  const onlineCount = useMemo(
    () => contacts.filter((c) => isOnMirex(c)).length,
    [contacts, isOnMirex]
  );

  const filteredContacts = useMemo(() => {
    if (!search.trim()) return contacts;
    const q = search.toLowerCase();
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [contacts, search]);

  const { mirexContacts, inviteContacts } = useMemo(() => {
    const onMirex: Contact[] = [];
    const toInvite: Contact[] = [];
    for (const c of filteredContacts) {
      if (isOnMirex(c)) {
        onMirex.push(c);
      } else {
        toInvite.push(c);
      }
    }
    onMirex.sort((a, b) => a.name.localeCompare(b.name));
    toInvite.sort((a, b) => a.name.localeCompare(b.name));
    return { mirexContacts: onMirex, inviteContacts: toInvite };
  }, [filteredContacts, isOnMirex]);

  const discoverableDirectoryUsers = useMemo(() => {
    if (!isCloudMode || directoryUsers.length === 0) return [];
    const savedUids = new Set(contacts.map((c) => c.linkedUid).filter(Boolean));
    const q = search.trim().toLowerCase();
    return directoryUsers
      .filter((u) => u.uid !== currentUid && !savedUids.has(u.uid))
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          (u.about || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aOn = isProfileOnline(a) ? 1 : 0;
        const bOn = isProfileOnline(b) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [contacts, currentUid, directoryUsers, isCloudMode, search]);

  // Real shared Media, Links & Docs for the currently inspected contact
  const contactSharedStats = useMemo(() => {
    if (!selectedContactInfo) {
      return { media: [] as Message[], links: [] as string[], docs: [] as Message[] };
    }
    const candidateUid =
      selectedContactInfo.linkedUid || `contact_${selectedContactInfo.id}`;
    const matchedConv = conversations.find(
      (conv) =>
        conv.type === 'direct' &&
        (conv.participantIds.includes(candidateUid) ||
          conv.title.toLowerCase() === selectedContactInfo.name.toLowerCase())
    );
    if (!matchedConv) {
      return { media: [] as Message[], links: [] as string[], docs: [] as Message[] };
    }
    const msgs = messagesByConv[matchedConv.id] || [];
    const media = msgs.filter(
      (m) =>
        !m.deletedForEveryone &&
        m.type === 'image' &&
        Boolean(m.mediaUrl)
    );
    const docs = msgs.filter(
      (m) =>
        !m.deletedForEveryone &&
        (m.type === 'audio' ||
          /\.(pdf|docx?|xlsx?|pptx?|txt|vcf|csv)\b/i.test(m.text || '') ||
          /^data:application\//i.test(m.mediaUrl || ''))
    );
    const links: string[] = [];
    const urlRegex = /https?:\/\/[^\s]+/gi;
    for (const m of msgs) {
      if (m.deletedForEveryone || !m.text) continue;
      const found = m.text.match(urlRegex);
      if (found) {
        for (const u of found) {
          if (!links.includes(u)) links.push(u);
        }
      }
    }
    return { media, links, docs };
  }, [conversations, messagesByConv, selectedContactInfo]);

  if (!isOpen) return null;

  const handleSyncContacts = async (silentOnUnsupported = false) => {
    if (syncingContacts) return;
    setSyncingContacts(true);
    try {
      const res = await onSyncPhoneContacts();
      let matched = 0;
      if (isCloudMode) {
        matched = await onRefreshDirectory();
      }
      if (!res.supported && !silentOnUnsupported) {
        if (contacts.length === 0) {
          setPhoneFallbackHint(res.blockedByFrame ? 'frame' : 'unsupported');
          setShowLineDrawer(true);
        }
        onNotify(
          contacts.length > 0
            ? `Contacts synced (${onlineCount + matched} on Mirex).`
            : res.blockedByFrame
            ? 'Direct phone picker requires a standalone browser tab — paste numbers or upload .VCF below.'
            : 'Paste phone numbers below or import a .VCF / .CSV file.'
        );
      } else if (res.supported && res.importedCount === 0 && matched === 0 && !silentOnUnsupported) {
        onNotify(`Contacts synced (${onlineCount} on Mirex).`);
      }
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleAllowPermission = async () => {
    try {
      localStorage.setItem(CONTACTS_PERMISSION_KEY, 'granted');
    } catch {
      // Ignore storage errors
    }
    setPermissionGranted(true);
    await handleSyncContacts(true);
  };

  const handlePhonePicker = async () => {
    const res = await onSyncPhoneContacts();
    if (!res.supported) {
      setPhoneFallbackHint(res.blockedByFrame ? 'frame' : 'unsupported');
      setShowLineDrawer(true);
      onNotify(
        res.blockedByFrame
          ? 'Browser preview blocks the native picker — paste numbers or pick a .VCF/.CSV file below.'
          : 'Paste phone numbers below or import a .VCF / .CSV file.'
      );
    }
  };

  const handleVcfPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportVCard(file);
    setPhoneFallbackHint(null);
  };

  const handleBulkLineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lineNumbersText.trim()) return;
    setImportingLines(true);
    try {
      const res = await onImportPhoneLines(lineNumbersText);
      if (res.importedCount > 0) {
        setLineNumbersText('');
        setShowLineDrawer(false);
        setPhoneFallbackHint(null);
      }
    } finally {
      setImportingLines(false);
    }
  };

  const handleCheckFriend = async () => {
    const query = email.trim() || phone.trim();
    if (!query || !isCloudMode) return;
    const found = await onLookupFriend(query);
    setLookupResult({ checked: true, found });
    if (found && !name.trim()) {
      setName(found.displayName);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const created = await onAddContact({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        source: email.trim() ? 'directory' : 'manual',
      });
      try {
        localStorage.setItem(CONTACTS_PERMISSION_KEY, 'granted');
      } catch {
        // Ignore storage errors
      }
      setPermissionGranted(true);
      setName('');
      setPhone('');
      setEmail('');
      setLookupResult({ checked: false, found: null });
      setTab('contacts');
      await onStartChat(created);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInvite = async (customText?: string) => {
    try {
      await navigator.clipboard.writeText(customText || inviteMessageText);
      setCopied(true);
      onNotify('Mirex invite message copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Copy the link manually from the box');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on Mirex',
          text: inviteMessageText,
          url: inviteUrl,
        });
      } catch {
        // User cancelled share
      }
    } else {
      await handleCopyInvite();
    }
  };

  const buildWhatsAppInviteForContact = (contact: Contact) => {
    const cleanDigits = contact.phone.replace(/\D/g, '');
    return cleanDigits.length >= 7
      ? `https://wa.me/${cleanDigits}?text=${encodeURIComponent(inviteMessageText)}`
      : `https://wa.me/?text=${encodeURIComponent(inviteMessageText)}`;
  };

  const buildSmsInviteForContact = (contact: Contact) => {
    const cleanTel = contact.phone.replace(/[^\d+]/g, '');
    return `sms:${cleanTel}?body=${encodeURIComponent(inviteMessageText)}`;
  };

  const selectedProfile = selectedContactInfo?.linkedUid
    ? peerProfiles[selectedContactInfo.linkedUid]
    : undefined;
  const selectedIsOnMirex = selectedContactInfo ? isOnMirex(selectedContactInfo) : false;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="relative max-w-lg w-full bg-white dark:bg-[#111B21] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] border border-black/10 dark:border-white/10">
        <input
          ref={vcfRef}
          type="file"
          accept=".vcf,text/vcard,.csv,text/csv"
          onChange={handleVcfPick}
          className="hidden"
        />

        {/* WhatsApp Green Header */}
        <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#182924] text-white flex items-center justify-between border-b border-black/10 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedContactInfo && (
              <button
                type="button"
                onClick={() => {
                  setSelectedContactInfo(null);
                  setActiveMediaTab(null);
                }}
                aria-label="Back to contacts"
                className="p-1.5 -ml-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h3 className="font-bold text-[18px] leading-tight truncate">
                {selectedContactInfo ? 'Contact info' : 'Contacts'}
              </h3>
              {!selectedContactInfo && (
                <p className="text-[12px] text-white/90 truncate">
                  {contacts.length} contacts · Private on this phone
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!selectedContactInfo && permissionGranted && tab === 'contacts' && (
              <button
                type="button"
                onClick={() => void handleSyncContacts(false)}
                disabled={syncingContacts}
                className="px-3 py-1.5 rounded-full bg-white/18 hover:bg-white/28 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingContacts ? 'animate-spin' : ''}`} />
                <span>{syncingContacts ? 'Syncing...' : 'Sync Contacts'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close contacts"
              className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ==================== WHATSAPP-STYLE CONTACT INFO PAGE ==================== */}
        {selectedContactInfo ? (
          <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111B21]">
            {/* Top Profile Hero */}
            <div className="px-5 pt-7 pb-5 flex flex-col items-center text-center border-b border-black/[0.06] dark:border-white/[0.08]">
              <Avatar
                name={selectedContactInfo.name}
                photoUrl={selectedProfile?.photoUrl || selectedContactInfo.photoUrl}
                isOnline={selectedIsOnMirex}
                size="xl"
              />
              <h2 className="mt-4 text-[22px] font-bold text-[#111B21] dark:text-[#E9EDEF] leading-tight">
                {selectedContactInfo.name}
              </h2>
              <p className="mt-1 text-sm font-medium text-[#667781] dark:text-[#8696A0]">
                {selectedContactInfo.phone || selectedContactInfo.email || 'Phone contact'}
              </p>

              {/* Message, Voice Call, Video Call Buttons */}
              <div className="grid grid-cols-3 gap-3 w-full max-w-sm mt-5">
                <button
                  type="button"
                  onClick={async () => {
                    await onStartChat(selectedContactInfo);
                    onClose();
                  }}
                  className="py-3 px-2 rounded-2xl border border-black/10 dark:border-white/12 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <MessageCircle className="w-5 h-5 text-[#25D366]" />
                  <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    Message
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartCall(selectedContactInfo, 'audio');
                  }}
                  className="py-3 px-2 rounded-2xl border border-black/10 dark:border-white/12 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Phone className="w-5 h-5 text-[#25D366]" />
                  <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    Voice Call
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartCall(selectedContactInfo, 'video');
                  }}
                  className="py-3 px-2 rounded-2xl border border-black/10 dark:border-white/12 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Video className="w-5 h-5 text-[#25D366]" />
                  <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    Video Call
                  </span>
                </button>
              </div>
            </div>

            {/* About Section */}
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] space-y-1">
              <p className="text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                About
              </p>
              <p className="text-[15px] text-[#111B21] dark:text-[#E9EDEF]">
                {selectedProfile?.about || 'Hey there! I am using Mirex'}
              </p>
            </div>

            {/* Media, Links, Docs */}
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                  Media, links, and docs
                </p>
                <span className="text-xs font-semibold text-[#667781] dark:text-[#8696A0] tabular-nums">
                  {contactSharedStats.media.length +
                    contactSharedStats.links.length +
                    contactSharedStats.docs.length}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveMediaTab((v) => (v === 'media' ? null : 'media'))}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    activeMediaTab === 'media'
                      ? 'border-[#25D366] bg-[#E7FCE3]/50 dark:bg-[#005C4B]/30'
                      : 'border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <ImageIcon className="w-4 h-4 text-[#25D366]" />
                    <span className="text-xs font-bold tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                      {contactSharedStats.media.length}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] mt-1">
                    Media
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMediaTab((v) => (v === 'links' ? null : 'links'))}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    activeMediaTab === 'links'
                      ? 'border-[#25D366] bg-[#E7FCE3]/50 dark:bg-[#005C4B]/30'
                      : 'border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Link2 className="w-4 h-4 text-[#25D366]" />
                    <span className="text-xs font-bold tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                      {contactSharedStats.links.length}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] mt-1">
                    Links
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMediaTab((v) => (v === 'docs' ? null : 'docs'))}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    activeMediaTab === 'docs'
                      ? 'border-[#25D366] bg-[#E7FCE3]/50 dark:bg-[#005C4B]/30'
                      : 'border-black/8 dark:border-white/10 hover:bg-[#F5F6F6] dark:hover:bg-[#182229]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <FileText className="w-4 h-4 text-[#25D366]" />
                    <span className="text-xs font-bold tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                      {contactSharedStats.docs.length}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] mt-1">
                    Docs
                  </p>
                </button>
              </div>

              {activeMediaTab === 'media' && (
                <div className="pt-1">
                  {contactSharedStats.media.length === 0 ? (
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                      No shared photos or videos yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5">
                      {contactSharedStats.media.slice(0, 8).map((m) => (
                        <img
                          key={m.id}
                          src={m.mediaUrl}
                          alt={m.text || 'Shared media'}
                          className="w-full h-14 object-cover rounded-lg"
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeMediaTab === 'links' && (
                <div className="pt-1 space-y-1">
                  {contactSharedStats.links.length === 0 ? (
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                      No shared links yet.
                    </p>
                  ) : (
                    contactSharedStats.links.slice(0, 5).map((url) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-xs text-[#008069] dark:text-[#25D366] hover:underline truncate"
                      >
                        {url}
                      </a>
                    ))
                  )}
                </div>
              )}

              {activeMediaTab === 'docs' && (
                <div className="pt-1 space-y-1">
                  {contactSharedStats.docs.length === 0 ? (
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                      No shared documents yet.
                    </p>
                  ) : (
                    contactSharedStats.docs.slice(0, 5).map((d) => (
                      <p
                        key={d.id}
                        className="text-xs text-[#111B21] dark:text-[#E9EDEF] truncate"
                      >
                        📄 {d.text || 'Document'}
                      </p>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Invite Actions: Invite to Mirex via SMS & Invite via WhatsApp */}
            <div className="px-5 py-4 space-y-2.5">
              <a
                href={buildSmsInviteForContact(selectedContactInfo)}
                onClick={() =>
                  onNotify(`Opening SMS invite for ${selectedContactInfo.name}`)
                }
                className="w-full h-11 px-4 rounded-xl bg-[#008069] hover:bg-[#075E54] text-white text-sm font-bold flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Invite to Mirex via SMS</span>
                </span>
                <ChevronRight className="w-4 h-4 opacity-80" />
              </a>

              <a
                href={buildWhatsAppInviteForContact(selectedContactInfo)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  onNotify(`Opening WhatsApp invite for ${selectedContactInfo.name}`)
                }
                className="w-full h-11 px-4 rounded-xl bg-[#25D366] hover:bg-[#1DAA61] text-white text-sm font-bold flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Invite via WhatsApp</span>
                </span>
                <ChevronRight className="w-4 h-4 opacity-90" />
              </a>
            </div>
          </div>
        ) : (
          <>
            {/* Permission Prompt Gate */}
            {tab === 'contacts' && !permissionGranted && (
              <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center space-y-5 bg-white dark:bg-[#111B21]">
                <div className="w-16 h-16 rounded-full bg-[#E7FCE3] dark:bg-[#005C4B]/60 text-[#25D366] flex items-center justify-center">
                  <Users className="w-8 h-8" />
                </div>

                <div className="space-y-2 max-w-sm">
                  <h4 className="text-lg font-bold text-[#111B21] dark:text-[#E9EDEF]">
                    Allow Mirex to access your contacts?
                  </h4>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                    See which of your phone contacts are already on Mirex with a green dot so you can chat right away, and easily invite others via SMS or WhatsApp.
                  </p>
                </div>

                <div className="w-full max-w-sm p-3.5 rounded-2xl bg-[#F6FAF7] dark:bg-[#14201D] border border-[#008069]/15 flex items-start gap-3 text-left">
                  <ShieldCheck className="w-5 h-5 text-[#25D366] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#54656F] dark:text-[#AEBAC1] leading-relaxed">
                    <strong className="text-[#111B21] dark:text-[#E9EDEF]">Private &amp; Safe:</strong>{' '}
                    Only contacts on this phone are shown. Mirex never shares your phone contacts with other people.
                  </div>
                </div>

                <div className="w-full max-w-sm flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 h-11 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1] text-sm font-semibold hover:bg-[#E4E6E9] dark:hover:bg-[#2A3942] cursor-pointer"
                  >
                    Don&apos;t Allow
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAllowPermission()}
                    className="flex-1 h-11 rounded-xl bg-[#25D366] hover:bg-[#1DAA61] text-white text-sm font-bold shadow-sm cursor-pointer"
                  >
                    Allow
                  </button>
                </div>
              </div>
            )}

            {/* Main WhatsApp Contacts List */}
            {tab === 'contacts' && permissionGranted && (
              <div className="flex-1 overflow-y-auto flex flex-col bg-white dark:bg-[#111B21]">
                {/* Search + Tabs: All (N) | On Mirex (M) | Invite (K) */}
                <div className="px-4 pt-3 pb-2.5 bg-white dark:bg-[#111B21] border-b border-black/[0.06] dark:border-white/[0.08] space-y-2.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'all' as const, label: `All (${contacts.length})` },
                      { id: 'mirex' as const, label: `On Mirex (${onlineCount})` },
                      {
                        id: 'invite' as const,
                        label: `Invite (${Math.max(0, contacts.length - onlineCount)})`,
                      },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setContactFilter(f.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          contactFilter === f.id
                            ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#053322] dark:text-[#D9FDD3]'
                            : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-[#667781] dark:text-[#8696A0] absolute left-3.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search contacts by name or phone number."
                      className="w-full h-10 pl-10 pr-8 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-xs text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label="Clear search"
                        className="absolute right-3 p-1 rounded-full text-[#667781] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Quiet unboxed import & add contact utility strip */}
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#008069] dark:text-[#25D366] px-1">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handlePhonePicker()}
                        className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Phone Book</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLineDrawer((v) => !v)}
                        className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                        <span>Paste</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => vcfRef.current?.click()}
                        className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        <span>.VCF</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('add')}
                      className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>New contact</span>
                    </button>
                  </div>

                  {showLineDrawer && (
                    <form
                      onSubmit={handleBulkLineSubmit}
                      className="p-3 rounded-xl bg-[#F6FAF7] dark:bg-[#14201D] border border-[#008069]/20 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#075E54] dark:text-[#D9FDD3]">
                          Add phone numbers from your phone
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowLineDrawer(false)}
                          className="text-[11px] text-[#54656F] dark:text-[#8696A0] hover:underline cursor-pointer"
                        >
                          Hide
                        </button>
                      </div>
                      {phoneFallbackHint && (
                        <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                          {phoneFallbackHint === 'frame'
                            ? 'Direct phone picker requires a standalone browser tab on Android Chrome. Paste your phone numbers below or import a .VCF / .CSV file.'
                            : 'Paste phone numbers from your dialer or SIM (one per line), or import a .VCF / .CSV export.'}
                        </p>
                      )}
                      <textarea
                        rows={3}
                        value={lineNumbersText}
                        onChange={(e) => setLineNumbersText(e.target.value)}
                        placeholder={`Grace: +256 771 053688\nIvan: +256 702 441209\nKato: 0782 119045`}
                        className="w-full p-2.5 rounded-lg bg-white dark:bg-[#111B21] border border-[#008069]/15 dark:border-white/10 text-xs text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45 resize-none"
                      />
                      <button
                        type="submit"
                        disabled={importingLines || !lineNumbersText.trim()}
                        className="w-full h-9 rounded-lg bg-[#25D366] text-white text-xs font-bold hover:bg-[#1DAA61] disabled:opacity-50 cursor-pointer"
                      >
                        {importingLines ? 'Syncing contacts...' : 'Add Phone Numbers to Contacts'}
                      </button>
                    </form>
                  )}
                </div>

                {/* Scrollable Clean White WhatsApp Contact List */}
                <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111B21]">
                  {/* "New group" at top with green icon */}
                  {onNewGroup && !search.trim() && contactFilter === 'all' && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNewGroup();
                      }}
                      className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left transition-colors cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
                        <Users className="w-6 h-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[16px] font-bold text-[#111B21] dark:text-[#E9EDEF]">
                          New group
                        </p>
                        <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                          Start a group chat with your phone contacts
                        </p>
                      </div>
                    </button>
                  )}

                  {mirexContacts.length === 0 &&
                  inviteContacts.length === 0 &&
                  discoverableDirectoryUsers.length === 0 ? (
                    <div className="p-8 text-center space-y-2.5">
                      <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                        {search.trim() ? `No contacts matching "${search}"` : 'No phone contacts saved yet'}
                      </p>
                      <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                        Tap Sync Contacts above, import a .VCF file, or add a contact manually.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('add')}
                        className="px-4 py-2 rounded-full bg-[#25D366] text-white text-xs font-bold hover:bg-[#1DAA61] cursor-pointer"
                      >
                        Add Contact
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Section 1: ON MIREX */}
                      {contactFilter !== 'invite' && mirexContacts.length > 0 && (
                        <div>
                          <div className="px-4 pt-3 pb-1.5 flex items-center justify-between">
                            <p className="text-[12px] font-bold uppercase tracking-wide text-[#008069] dark:text-[#25D366]">
                              ON MIREX ({mirexContacts.length})
                            </p>
                          </div>
                          <div>
                            {mirexContacts.map((c) => {
                              const profile = c.linkedUid ? peerProfiles[c.linkedUid] : undefined;
                              const displayPhoto = profile?.photoUrl || c.photoUrl;
                              const liveOnline = isProfileOnline(profile);
                              const numberLabel =
                                liveOnline
                                  ? 'Online now'
                                  : c.phone || c.email || profile?.about || 'On Mirex';
                              return (
                                <div
                                  key={c.id}
                                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSelectedContactInfo(c)}
                                    className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                                  >
                                    <Avatar
                                      name={c.name}
                                      photoUrl={displayPhoto}
                                      isOnline={liveOnline}
                                      size="md"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[16px] font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                                        {c.name}
                                      </p>
                                      <p
                                        className={`text-[13px] truncate ${
                                          liveOnline
                                            ? 'text-[#008069] dark:text-[#25D366] font-medium'
                                            : 'text-[#667781] dark:text-[#8696A0]'
                                        }`}
                                      >
                                        {numberLabel}
                                      </p>
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onStartChat(c);
                                      onClose();
                                    }}
                                    className="px-4 py-1.5 rounded-full bg-[#25D366] hover:bg-[#1DAA61] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                                  >
                                    Chat
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Section 1B: LIVE MIREX DIRECTORY (Discover users across devices) */}
                      {contactFilter !== 'invite' && discoverableDirectoryUsers.length > 0 && (
                        <div>
                          <div className="px-4 pt-3 pb-1.5 flex items-center justify-between">
                            <p className="text-[12px] font-bold uppercase tracking-wide text-[#008069] dark:text-[#25D366]">
                              PEOPLE ON MIREX ({discoverableDirectoryUsers.length})
                            </p>
                          </div>
                          <div>
                            {discoverableDirectoryUsers.map((person) => {
                              const liveOnline = isProfileOnline(person);
                              return (
                                <div
                                  key={person.uid}
                                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                                >
                                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                                    <Avatar
                                      name={person.displayName}
                                      photoUrl={person.photoUrl}
                                      isOnline={liveOnline}
                                      size="md"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[16px] font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                                        {person.displayName}
                                      </p>
                                      <p
                                        className={`text-[13px] truncate ${
                                          liveOnline
                                            ? 'text-[#008069] dark:text-[#25D366] font-medium'
                                            : 'text-[#667781] dark:text-[#8696A0]'
                                        }`}
                                      >
                                        {liveOnline ? 'Online now' : person.about || 'On Mirex'}
                                      </p>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const created = await onAddContact({
                                        name: person.displayName,
                                        linkedUid: person.uid,
                                        photoUrl: person.photoUrl,
                                        source: 'directory',
                                      });
                                      await onStartChat(created);
                                      onClose();
                                    }}
                                    className="px-4 py-1.5 rounded-full bg-[#25D366] hover:bg-[#1DAA61] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                                  >
                                    Chat
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Section 2: INVITE TO MIREX */}
                      {contactFilter !== 'mirex' && inviteContacts.length > 0 && (
                        <div>
                          <div className="px-4 pt-3 pb-1.5 flex items-center justify-between">
                            <p className="text-[12px] font-bold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                              INVITE TO MIREX ({inviteContacts.length})
                            </p>
                          </div>
                          <div>
                            {inviteContacts.map((c) => (
                              <div
                                key={c.id}
                                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => setSelectedContactInfo(c)}
                                  className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <Avatar
                                    name={c.name}
                                    photoUrl={c.photoUrl}
                                    isOnline={false}
                                    size="md"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[16px] font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                                      {c.name}
                                    </p>
                                    <p className="text-[13px] text-[#667781] dark:text-[#8696A0] truncate">
                                      {c.phone || c.email || 'Phone contact'}
                                    </p>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setInviteChoiceContact(c)}
                                  className="px-4 py-1.5 rounded-full bg-[#25D366] hover:bg-[#1DAA61] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                                >
                                  Invite
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {contactFilter === 'mirex' && mirexContacts.length === 0 && (
                        <div className="p-8 text-center space-y-2">
                          <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                            No contacts on Mirex yet
                          </p>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                            Tap Sync Contacts to refresh or invite friends to Mirex.
                          </p>
                        </div>
                      )}

                      {contactFilter === 'invite' && inviteContacts.length === 0 && (
                        <div className="p-8 text-center space-y-2">
                          <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                            All your phone contacts are on Mirex!
                          </p>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                            Switch to On Mirex to start chatting.
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Add Contact Sub-View */}
            {tab === 'add' && permissionGranted && (
              <form onSubmit={handleAddSubmit} className="p-4 space-y-3.5 overflow-y-auto bg-white dark:bg-[#111B21]">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setTab('contacts')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to contacts</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Phone number (supports local or +country format)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setLookupResult({ checked: false, found: null });
                      }}
                      placeholder="+256 771 053688"
                      className="flex-1 h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                    />
                    {isCloudMode && (
                      <button
                        type="button"
                        onClick={() => void handleCheckFriend()}
                        className="px-3 h-10 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B]/60 text-xs font-semibold text-[#075E54] dark:text-[#D9FDD3] hover:bg-[#D9FDD3] cursor-pointer shrink-0"
                      >
                        Find
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Email address (optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setLookupResult({ checked: false, found: null });
                      }}
                      placeholder="friend@example.com"
                      className="flex-1 h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                    />
                    {isCloudMode && Boolean(email.trim()) && (
                      <button
                        type="button"
                        onClick={() => void handleCheckFriend()}
                        className="px-3 h-10 rounded-xl bg-[#E7FCE3] dark:bg-[#005C4B]/60 text-xs font-semibold text-[#075E54] dark:text-[#D9FDD3] hover:bg-[#D9FDD3] cursor-pointer shrink-0"
                      >
                        Find
                      </button>
                    )}
                  </div>
                </div>

                {lookupResult.checked && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-center gap-2.5 ${
                      lookupResult.found
                        ? 'bg-[#D9FDD3]/80 dark:bg-[#005C4B]/40 text-[#053322] dark:text-[#D9FDD3]'
                        : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0]'
                    }`}
                  >
                    {lookupResult.found ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          Found <strong>{lookupResult.found.displayName}</strong> on Mirex Online!
                        </span>
                      </>
                    ) : (
                      <span>
                        Not on Mirex yet — save them now and invite them via SMS or WhatsApp!
                      </span>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Contact name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Grace Namukasa"
                    className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !name.trim()}
                  className="w-full h-11 rounded-xl bg-[#25D366] text-white text-sm font-bold hover:bg-[#1DAA61] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {submitting ? 'Connecting...' : 'Save & Start Conversation'}
                </button>
              </form>
            )}

            {/* Invite Link Share Tab */}
            {tab === 'invite' && permissionGranted && (
              <div className="p-4 space-y-4 overflow-y-auto bg-white dark:bg-[#111B21]">
                <button
                  type="button"
                  onClick={() => setTab('contacts')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#008069] dark:text-[#25D366] hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to contacts</span>
                </button>

                <div className="p-4 rounded-2xl bg-[#EEF8F2] dark:bg-[#14201D] border border-[#008069]/15 space-y-2 text-center">
                  <div className="w-12 h-12 rounded-full bg-[#25D366]/20 text-[#25D366] flex items-center justify-center mx-auto">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                  <h4 className="font-display font-bold text-base text-[#111B21] dark:text-[#E9EDEF]">
                    Invite Friends to Mirex
                  </h4>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                    {inviteMessageText}
                  </p>
                </div>

                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-xl bg-[#25D366] hover:bg-[#1DAA61] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Invite via WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                </a>

                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] border border-black/5 dark:border-white/5">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    className="flex-1 bg-transparent text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none truncate"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#008069] text-white text-xs font-semibold hover:bg-[#075E54] cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="w-full h-11 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold hover:bg-[#E4E6E9] dark:hover:bg-[#2A3942] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[#25D366]" />
                  More Share Options
                </button>
              </div>
            )}
          </>
        )}

        {/* 2-Choice Invite Modal Sheet: SMS / Messages OR WhatsApp */}
        {inviteChoiceContact && (
          <div className="absolute inset-0 z-20 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-sm bg-white dark:bg-[#1F2C34] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden">
              <div className="px-4 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    name={inviteChoiceContact.name}
                    photoUrl={inviteChoiceContact.photoUrl}
                    isOnline={false}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF] truncate">
                      Invite {inviteChoiceContact.name}
                    </h4>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                      {inviteChoiceContact.phone || inviteChoiceContact.email || 'Choose how to send invite'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInviteChoiceContact(null)}
                  aria-label="Close invite options"
                  className="p-1.5 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-2.5">
                <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] bg-[#F6FAF7] dark:bg-[#14201D] p-3 rounded-xl border border-[#008069]/12 leading-relaxed">
                  &ldquo;{inviteMessageText}&rdquo;
                </p>

                <a
                  href={buildSmsInviteForContact(inviteChoiceContact)}
                  onClick={() => {
                    onNotify(`Opening SMS invite for ${inviteChoiceContact.name}`);
                    setInviteChoiceContact(null);
                  }}
                  className="w-full h-12 px-4 rounded-xl bg-[#008069] hover:bg-[#075E54] text-white text-sm font-bold flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>Invite via SMS / Messages</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
                </a>

                <a
                  href={buildWhatsAppInviteForContact(inviteChoiceContact)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    onNotify(`Opening WhatsApp invite for ${inviteChoiceContact.name}`);
                    setInviteChoiceContact(null);
                  }}
                  className="w-full h-12 px-4 rounded-xl bg-[#25D366] hover:bg-[#1DAA61] text-white text-sm font-bold flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Invite via WhatsApp</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
                </a>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite(inviteMessageText)}
                    className="flex-1 h-10 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#E4E6E9] dark:hover:bg-[#32434E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Invite Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteChoiceContact(null)}
                    className="px-4 h-10 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#E4E6E9] dark:hover:bg-[#32434E] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
