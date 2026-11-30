import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Delete,
  Grip,
  Heart,
  MoreVertical,
  Phone,
  Plus,
  Search,
  Users,
  Video,
  X,
} from 'lucide-react';
import { formatCallDate, formatCallDuration } from '../lib/mediaUtils';
import type {
  CallSession,
  Contact,
  Conversation,
  ScheduledCall,
  UserPublic,
} from '../types/mirex';
import { Avatar } from './Avatar';
import { ScheduleCallModal } from './ScheduleCallModal';

interface CallsViewProps {
  calls: CallSession[];
  scheduledCalls?: ScheduledCall[];
  favoriteContactIds?: string[];
  currentUid: string;
  contacts: Contact[];
  conversations: Conversation[];
  isCloudMode?: boolean;
  peerProfiles?: Record<string, UserPublic>;
  onStartDirectCall: (contact: Contact, type: 'audio' | 'video') => void;
  onStartConversationCall: (conv: Conversation, type: 'audio' | 'video') => void;
  onScheduleCall?: (input: {
    title: string;
    description?: string;
    contactId?: string;
    conversationId?: string;
    type: 'audio' | 'video';
    durationMin?: number;
    scheduledFor: number;
  }) => ScheduledCall;
  onDeleteScheduledCall?: (id: string) => void;
  onShareScheduleInvite?: (input: {
    scheduledCall: ScheduledCall;
    conversationIds: string[];
    contacts: Contact[];
    messageText: string;
  }) => Promise<string | undefined>;
  onOpenChat?: (convId: string) => void;
  onToggleFavoriteContact?: (contactId: string) => void;
  onClearCalls?: () => void;
  onOpenProfile?: () => void;
}

const DIAL_KEYS = [
  { d: '1', sub: '' },
  { d: '2', sub: 'ABC' },
  { d: '3', sub: 'DEF' },
  { d: '4', sub: 'GHI' },
  { d: '5', sub: 'JKL' },
  { d: '6', sub: 'MNO' },
  { d: '7', sub: 'PQRS' },
  { d: '8', sub: 'TUV' },
  { d: '9', sub: 'WXYZ' },
  { d: '*', sub: '' },
  { d: '0', sub: '+' },
  { d: '#', sub: '' },
];

export function CallsView({
  calls,
  scheduledCalls = [],
  favoriteContactIds = [],
  currentUid,
  contacts,
  conversations,
  isCloudMode = false,
  peerProfiles = {},
  onStartDirectCall,
  onStartConversationCall,
  onScheduleCall,
  onDeleteScheduledCall,
  onShareScheduleInvite,
  onOpenChat,
  onToggleFavoriteContact,
  onClearCalls,
  onOpenProfile,
}: CallsViewProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showMenu, setShowMenu] = useState(false);

  const [showNewCall, setShowNewCall] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleInitialTab, setScheduleInitialTab] = useState<'create' | 'upcoming'>('create');
  const [showKeypad, setShowKeypad] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);

  // Keypad state
  const [dialValue, setDialValue] = useState('');

  const favSet = useMemo(() => {
    const set = new Set<string>(favoriteContactIds);
    contacts.forEach((c) => {
      if (c.isFavorite) set.add(c.id);
    });
    return set;
  }, [contacts, favoriteContactIds]);

  const favoriteContacts = useMemo(
    () => contacts.filter((c) => favSet.has(c.id)),
    [contacts, favSet]
  );

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return calls;
    return calls.filter((c) => c.title.toLowerCase().includes(q));
  }, [calls, searchQuery]);

  const keypadMatches = useMemo(() => {
    const digits = dialValue.replace(/\D/g, '');
    if (!digits) return [];
    return contacts.filter(
      (c) =>
        c.phone.replace(/\D/g, '').includes(digits) ||
        c.name.toLowerCase().includes(dialValue.toLowerCase())
    );
  }, [contacts, dialValue]);

  const handleCallBack = (call: CallSession, type: 'audio' | 'video') => {
    const conv = conversations.find((c) => c.id === call.conversationId);
    if (conv) {
      onStartConversationCall(conv, type);
      return;
    }
    const contact = contacts.find(
      (c) => c.name.toLowerCase() === call.title.toLowerCase()
    );
    if (contact) {
      onStartDirectCall(contact, type);
      return;
    }
    onStartDirectCall(
      {
        id: `call_${call.id}`,
        ownerId: currentUid,
        name: call.title,
        phone: '',
        email: '',
        linkedUid: `offline_${call.id}`,
        photoUrl: '',
        source: 'manual',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      type
    );
  };

  const handleDialCall = (type: 'audio' | 'video') => {
    const clean = dialValue.trim();
    if (!clean) return;
    const matched = keypadMatches[0];
    if (matched) {
      setShowKeypad(false);
      onStartDirectCall(matched, type);
      return;
    }
    setShowKeypad(false);
    onStartDirectCall(
      {
        id: `dial_${clean.replace(/\D/g, '') || Date.now()}`,
        ownerId: currentUid,
        name: clean,
        phone: clean,
        email: '',
        linkedUid: '',
        photoUrl: '',
        source: 'manual',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      type
    );
  };

  return (
    <div className="relative flex flex-col h-full bg-white dark:bg-[#111B21]">
      {/* Screen 4: Clean White WhatsApp Android Header */}
      <header className="px-4 pt-3 pb-2 flex items-center justify-between gap-2 bg-white dark:bg-[#111B21] shrink-0">
        <h1 className="text-[22px] leading-tight font-bold text-[#111B21] dark:text-[#E9EDEF] tracking-tight">
          Calls
        </h1>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              if (searchOpen) setSearchQuery('');
            }}
            aria-label="Search calls"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <Search className="w-5 h-5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMenu((v) => !v)}
              aria-label="Calls menu"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {showMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowMenu(false)}
                />
                <div className="absolute right-0 top-11 z-40 w-48 py-1.5 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setScheduleInitialTab('upcoming');
                      setShowSchedule(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                  >
                    Scheduled calls ({scheduledCalls.length})
                  </button>
                  {onClearCalls && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        onClearCalls();
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                    >
                      Clear call log
                    </button>
                  )}
                  {onOpenProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        onOpenProfile();
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                    >
                      Settings
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Expandable Search Pill */}
      {searchOpen && (
        <div className="px-4 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5 h-10 px-3.5 rounded-full bg-[#F0F2F5] dark:bg-[#202C33]">
            <Search className="w-4 h-4 text-[#54656F] dark:text-[#8696A0] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recent calls..."
              className="flex-1 bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-[#54656F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto pb-24">
        {/* Top 4 Circular Quick Actions: Call, Schedule, Keypad, Favorites */}
        <div className="grid grid-cols-4 gap-2 px-4 pt-2 pb-4">
          {[
            {
              id: 'call',
              label: 'Call',
              icon: Phone,
              onClick: () => setShowNewCall(true),
            },
            {
              id: 'schedule',
              label: 'Schedule',
              icon: Calendar,
              onClick: () => {
                setScheduleInitialTab('create');
                setShowSchedule(true);
              },
            },
            {
              id: 'keypad',
              label: 'Keypad',
              icon: Grip,
              onClick: () => setShowKeypad(true),
            },
            {
              id: 'favorites',
              label: 'Favorites',
              icon: Heart,
              onClick: () => setShowFavorites(true),
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <div className="w-13 h-13 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] group-hover:bg-[#E4E8EB] dark:group-hover:bg-[#2A3942] flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] transition-colors">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[12.5px] font-medium text-[#111B21] dark:text-[#E9EDEF]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Upcoming Scheduled Calls Banner (if any) */}
        {scheduledCalls.length > 0 && (
          <div className="px-4 pb-3">
            <button
              type="button"
              onClick={() => {
                setScheduleInitialTab('upcoming');
                setShowSchedule(true);
              }}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F0F2F5] dark:bg-[#202C33] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#D8FDD2]/60 dark:hover:bg-[#005C4B]/40 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Calendar className="w-4 h-4 text-[#1DAA61] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                    Upcoming: {scheduledCalls[0].title}
                  </p>
                  <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                    {formatCallDate(scheduledCalls[0].scheduledFor)}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-[#1DAA61] shrink-0">
                {scheduledCalls.length} scheduled
              </span>
            </button>
          </div>
        )}

        {/* "Recent" Header */}
        <div className="px-4 pt-1 pb-2">
          <h2 className="text-[14px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
            Recent
          </h2>
        </div>

        {/* Call History Rows */}
        {filteredCalls.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#25D366]/12 text-[#1DAA61] flex items-center justify-center mx-auto">
              <Phone className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
              No recent calls
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              Tap the Call button below to start a 1-on-1 or group voice or video call.
            </p>
          </div>
        ) : (
          <div>
            {filteredCalls.map((call) => {
              const isOutgoing = call.hostId === currentUid;
              const isMissed =
                !isOutgoing && call.durationSec === 0 && call.status === 'ended';
              const displayTitle =
                call.missedCount && call.missedCount > 1
                  ? `${call.title} (${call.missedCount})`
                  : call.title;

              return (
                <div
                  key={call.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleCallBack(call, call.type)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Avatar
                      name={call.title}
                      isGroup={call.mode === 'group'}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p
                        className={`font-semibold text-[16px] truncate ${
                          isMissed
                            ? 'text-[#E53935] dark:text-[#FF6B6B]'
                            : 'text-[#111B21] dark:text-[#E9EDEF]'
                        }`}
                      >
                        {displayTitle}
                      </p>
                      <div className="flex items-center gap-1.5 text-[13px] text-[#667781] dark:text-[#8696A0] mt-0.5">
                        {isOutgoing ? (
                          <ArrowUpRight className="w-4 h-4 text-[#1DAA61] shrink-0" />
                        ) : (
                          <ArrowDownLeft
                            className={`w-4 h-4 shrink-0 ${
                              isMissed ? 'text-[#E53935]' : 'text-[#1DAA61]'
                            }`}
                          />
                        )}
                        <span className="truncate">
                          {formatCallDate(call.createdAt)}
                          {call.durationSec > 0
                            ? ` · ${formatCallDuration(call.durationSec)}`
                            : ''}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCallBack(call, 'audio')}
                    aria-label={`Call ${call.title}`}
                    className="w-11 h-11 rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                  >
                    {call.type === 'video' ? (
                      <Video className="w-5 h-5" />
                    ) : (
                      <Phone className="w-5 h-5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Green Call + Button bottom-right */}
      <button
        type="button"
        onClick={() => setShowNewCall(true)}
        aria-label="New call"
        title="New call"
        className="absolute bottom-5 right-4 z-20 w-14 h-14 rounded-2xl bg-[#25D366] hover:bg-[#1DAA61] text-white shadow-lg shadow-[#25D366]/30 flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
      >
        <div className="relative">
          <Phone className="w-6 h-6" />
          <Plus className="w-3.5 h-3.5 stroke-[3] absolute -top-1 -right-1.5 bg-[#25D366] rounded-full" />
        </div>
      </button>

      {/* Modal 1: Start New Call */}
      {showNewCall && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-white/10">
              <h3 className="font-semibold text-base">Select Contact to Call</h3>
              <button
                type="button"
                onClick={() => setShowNewCall(false)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-3 space-y-4">
              {conversations.filter((c) => c.type === 'group').length > 0 && (
                <div className="space-y-1">
                  <p className="px-2 text-xs font-semibold text-[#1DAA61] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Group Calls
                  </p>
                  {conversations
                    .filter((c) => c.type === 'group')
                    .map((grp) => (
                      <div
                        key={grp.id}
                        className="flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={grp.title} photoUrl={grp.photoUrl} isGroup size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                              {grp.title}
                            </p>
                            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                              {grp.participantIds.length} participants
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setShowNewCall(false);
                              onStartConversationCall(grp, 'audio');
                            }}
                            aria-label={`Audio call ${grp.title}`}
                            className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowNewCall(false);
                              onStartConversationCall(grp, 'video');
                            }}
                            aria-label={`Video call ${grp.title}`}
                            className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                          >
                            <Video className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {(() => {
                const isOnMirex = (c: Contact) =>
                  isCloudMode
                    ? Boolean(c.linkedUid && !c.linkedUid.startsWith('offline_'))
                    : Boolean(c.linkedUid);
                const mirexList = contacts
                  .filter(isOnMirex)
                  .sort((a, b) => a.name.localeCompare(b.name));
                const otherList = contacts
                  .filter((c) => !isOnMirex(c))
                  .sort((a, b) => a.name.localeCompare(b.name));

                const renderContactRow = (c: Contact, onMirex: boolean) => {
                  const prof = c.linkedUid ? peerProfiles[c.linkedUid] : undefined;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={c.name}
                          photoUrl={prof?.photoUrl || c.photoUrl}
                          isOnline={Boolean(prof?.isOnline || (onMirex && isCloudMode))}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                              {c.name}
                            </p>
                            {onMirex && (
                              <span className="px-1.5 py-0.5 rounded bg-[#D8FDD2] dark:bg-[#005C4B] text-[#053322] dark:text-[#D9FDD3] text-[10px] font-bold shrink-0">
                                On Mirex
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                            {prof?.about || c.phone || c.email || 'Saved contact'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCall(false);
                            onStartDirectCall(c, 'audio');
                          }}
                          aria-label={`Voice call ${c.name}`}
                          className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCall(false);
                            onStartDirectCall(c, 'video');
                          }}
                          aria-label={`Video call ${c.name}`}
                          className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                };

                return (
                  <div className="space-y-3">
                    {mirexList.length > 0 && (
                      <div className="space-y-1">
                        <p className="px-2 text-xs font-semibold text-[#1DAA61]">
                          Contacts on Mirex ({mirexList.length})
                        </p>
                        {mirexList.map((c) => renderContactRow(c, true))}
                      </div>
                    )}
                    {otherList.length > 0 && (
                      <div className="space-y-1">
                        <p className="px-2 text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                          Other Contacts ({otherList.length})
                        </p>
                        {otherList.map((c) => renderContactRow(c, false))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Calendar-Based Schedule Meeting + Share Invite */}
      {showSchedule && onScheduleCall && (
        <ScheduleCallModal
          isOpen={showSchedule}
          initialTab={scheduleInitialTab}
          scheduledCalls={scheduledCalls}
          contacts={contacts}
          conversations={conversations}
          onClose={() => setShowSchedule(false)}
          onScheduleCall={onScheduleCall}
          onDeleteScheduledCall={onDeleteScheduledCall}
          onStartDirectCall={onStartDirectCall}
          onStartConversationCall={onStartConversationCall}
          onShareInvite={async (payload) =>
            onShareScheduleInvite ? onShareScheduleInvite(payload) : undefined
          }
          onOpenChat={onOpenChat}
        />
      )}

      {/* Modal 3: Dial Keypad */}
      {showKeypad && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#111B21] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
            <div className="px-4 pt-4 pb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-[#667781] dark:text-[#8696A0]">
                Mirex Keypad
              </span>
              <button
                type="button"
                onClick={() => setShowKeypad(false)}
                aria-label="Close keypad"
                className="p-1.5 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 flex items-center justify-between gap-2 border-b border-black/5 dark:border-white/5">
              <input
                type="tel"
                value={dialValue}
                onChange={(e) => setDialValue(e.target.value)}
                placeholder="Enter number"
                className="flex-1 bg-transparent text-2xl font-semibold text-center text-[#111B21] dark:text-[#E9EDEF] focus:outline-none tracking-wide"
              />
              {dialValue && (
                <button
                  type="button"
                  onClick={() => setDialValue((v) => v.slice(0, -1))}
                  aria-label="Backspace"
                  className="p-2 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 cursor-pointer"
                >
                  <Delete className="w-5 h-5" />
                </button>
              )}
            </div>

            {keypadMatches.length > 0 && (
              <div className="px-4 py-2 bg-[#F5F6F6] dark:bg-[#202C33] flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                  Match: <strong>{keypadMatches[0].name}</strong> (
                  {keypadMatches[0].phone})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowKeypad(false);
                    onStartDirectCall(keypadMatches[0], 'audio');
                  }}
                  className="text-xs font-semibold text-[#1DAA61] shrink-0 cursor-pointer"
                >
                  Call
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 p-6">
              {DIAL_KEYS.map((k) => (
                <button
                  key={k.d}
                  type="button"
                  onClick={() => setDialValue((v) => v + k.d)}
                  className="h-14 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] dark:hover:bg-[#2A3942] flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-transform"
                >
                  <span className="text-xl font-semibold text-[#111B21] dark:text-[#E9EDEF] leading-none">
                    {k.d}
                  </span>
                  {k.sub && (
                    <span className="text-[9px] font-medium text-[#667781] dark:text-[#8696A0] mt-0.5 tracking-widest">
                      {k.sub}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="pb-6 px-6 flex items-center justify-center gap-4">
              <button
                type="button"
                disabled={!dialValue.trim()}
                onClick={() => handleDialCall('audio')}
                className="flex-1 h-12 rounded-full bg-[#25D366] hover:bg-[#1DAA61] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <Phone className="w-5 h-5" />
                Voice Call
              </button>
              <button
                type="button"
                disabled={!dialValue.trim()}
                onClick={() => handleDialCall('video')}
                aria-label="Video call dialed number"
                className="w-12 h-12 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] disabled:opacity-40 text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-center cursor-pointer"
              >
                <Video className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Favorites */}
      {showFavorites && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-white/10">
              <h3 className="font-semibold text-base">
                Favorite Contacts ({favoriteContacts.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowFavorites(false)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-3 space-y-3">
              {favoriteContacts.length > 0 && (
                <div className="space-y-1">
                  <p className="px-2 text-xs font-semibold text-[#1DAA61]">
                    Quick Dial Favorites
                  </p>
                  {favoriteContacts.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={c.name} photoUrl={c.photoUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                            {c.phone || c.email || 'Mirex contact'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onToggleFavoriteContact && (
                          <button
                            type="button"
                            onClick={() => onToggleFavoriteContact(c.id)}
                            aria-label={`Remove ${c.name} from favorites`}
                            className="p-2 rounded-full text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Heart className="w-4 h-4 fill-rose-500" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShowFavorites(false);
                            onStartDirectCall(c, 'audio');
                          }}
                          className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowFavorites(false);
                            onStartDirectCall(c, 'video');
                          }}
                          className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1 pt-2 border-t border-black/5 dark:border-white/5">
                <p className="px-2 text-xs font-semibold text-[#667781] dark:text-[#8696A0]">
                  Add or Remove Favorites
                </p>
                {contacts.map((c) => {
                  const isFav = favSet.has(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onToggleFavoriteContact?.(c.id)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={c.name} photoUrl={c.photoUrl} size="xs" />
                        <span className="text-sm text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {c.name}
                        </span>
                      </div>
                      <Heart
                        className={`w-4 h-4 shrink-0 ${
                          isFav
                            ? 'text-rose-500 fill-rose-500'
                            : 'text-[#8696A0]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
