import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Phone,
  Search,
  Send,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { Contact, Conversation, ScheduledCall } from '../types/mirex';
import { Avatar } from './Avatar';

interface ScheduleCallModalProps {
  isOpen: boolean;
  initialTab?: 'create' | 'upcoming';
  scheduledCalls: ScheduledCall[];
  contacts: Contact[];
  conversations: Conversation[];
  onClose: () => void;
  onScheduleCall: (input: {
    title: string;
    description?: string;
    contactId?: string;
    conversationId?: string;
    type: 'audio' | 'video';
    durationMin?: number;
    scheduledFor: number;
  }) => ScheduledCall;
  onDeleteScheduledCall?: (id: string) => void;
  onStartDirectCall: (contact: Contact, type: 'audio' | 'video') => void;
  onStartConversationCall: (conv: Conversation, type: 'audio' | 'video') => void;
  onShareInvite: (input: {
    scheduledCall: ScheduledCall;
    conversationIds: string[];
    contacts: Contact[];
    messageText: string;
  }) => Promise<string | undefined>;
  onOpenChat?: (convId: string) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const DURATION_OPTIONS = [15, 30, 45, 60];
const QUICK_TIMES = [
  { value: '09:00', label: '9:00 AM' },
  { value: '10:30', label: '10:30 AM' },
  { value: '12:00', label: '12:00 PM' },
  { value: '14:00', label: '2:00 PM' },
  { value: '16:30', label: '4:30 PM' },
  { value: '18:00', label: '6:00 PM' },
  { value: '20:00', label: '8:00 PM' },
];

function startOfDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function buildMeetingInviteMessage(call: ScheduledCall): string {
  const dt = new Date(call.scheduledFor);
  const dateStr = dt.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeStr = dt.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const kind = call.type === 'video' ? 'Video Meeting' : 'Voice Meeting';
  const duration = call.durationMin ? ` (${call.durationMin} min)` : '';
  const lines = [
    `📅 Mirex ${kind} Invite`,
    `📌 ${call.title}`,
    `🗓️ ${dateStr} at ${timeStr}${duration}`,
  ];
  if (call.description) {
    lines.push(`📝 ${call.description}`);
  }
  lines.push('Tap the Call button in Mirex when it is time to join!');
  return lines.join('\n');
}

export function ScheduleCallModal({
  isOpen,
  initialTab = 'create',
  scheduledCalls,
  contacts,
  conversations,
  onClose,
  onScheduleCall,
  onDeleteScheduledCall,
  onStartDirectCall,
  onStartConversationCall,
  onShareInvite,
  onOpenChat,
}: ScheduleCallModalProps) {
  const [tab, setTab] = useState<'create' | 'upcoming'>(initialTab);

  // Default to tomorrow at 10:00 AM if late, or +2h today if same day
  const defaultDate = useMemo(() => {
    const now = new Date();
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return candidate;
  }, []);

  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(defaultDate.getFullYear(), defaultDate.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState<Date>(defaultDate);
  const [selectedTime, setSelectedTime] = useState('10:30');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [callType, setCallType] = useState<'audio' | 'video'>('video');
  const [durationMin, setDurationMin] = useState(30);

  // Share to Mirex chat state
  const [sharingCall, setSharingCall] = useState<ScheduledCall | null>(null);
  const [shareSearch, setShareSearch] = useState('');
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [sendingShare, setSendingShare] = useState(false);

  const today = useMemo(() => new Date(), []);
  const todayStart = useMemo(() => startOfDayMs(today), [today]);

  const scheduledDaySet = useMemo(() => {
    const set = new Set<string>();
    scheduledCalls.forEach((sc) => {
      set.add(formatDayKey(new Date(sc.scheduledFor)));
    });
    return set;
  }, [scheduledCalls]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<Date | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(new Date(year, month, d));
    }
    return cells;
  }, [viewMonth]);

  const isPrevMonthDisabled =
    viewMonth.getFullYear() < today.getFullYear() ||
    (viewMonth.getFullYear() === today.getFullYear() &&
      viewMonth.getMonth() <= today.getMonth());

  const combinedScheduledMs = useMemo(() => {
    const [hh, mm] = selectedTime.split(':').map((n) => Number(n));
    const hours = Number.isFinite(hh) ? hh : 10;
    const mins = Number.isFinite(mm) ? mm : 0;
    return new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      hours,
      mins,
      0,
      0
    ).getTime();
  }, [selectedDate, selectedTime]);

  const isPastSelection = combinedScheduledMs <= Date.now();

  const filteredConversations = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, shareSearch]);

  const filteredContacts = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    const existingNames = new Set(
      conversations
        .filter((c) => c.type === 'direct')
        .map((c) => c.title.toLowerCase())
    );
    return contacts.filter((c) => {
      if (existingNames.has(c.name.toLowerCase())) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [contacts, conversations, shareSearch]);

  if (!isOpen) return null;

  const createMeeting = (): ScheduledCall | null => {
    if (isPastSelection) return null;
    const created = onScheduleCall({
      title: title.trim() || `${callType === 'video' ? 'Video' : 'Voice'} Meeting`,
      description: description.trim() || undefined,
      type: callType,
      durationMin,
      scheduledFor: combinedScheduledMs,
    });
    setTitle('');
    setDescription('');
    return created;
  };

  const handleSaveOnly = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createMeeting();
    if (!created) return;
    setTab('upcoming');
  };

  const handleSaveAndShare = () => {
    const created = createMeeting();
    if (!created) return;
    setSelectedConvIds([]);
    setSelectedContactIds([]);
    setShareSearch('');
    setSharingCall(created);
  };

  const toggleConv = (id: string) => {
    setSelectedConvIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleContact = (id: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmShare = async () => {
    if (!sharingCall) return;
    const targetContacts = contacts.filter((c) => selectedContactIds.includes(c.id));
    if (selectedConvIds.length === 0 && targetContacts.length === 0) return;

    setSendingShare(true);
    try {
      const openedConvId = await onShareInvite({
        scheduledCall: sharingCall,
        conversationIds: selectedConvIds,
        contacts: targetContacts,
        messageText: buildMeetingInviteMessage(sharingCall),
      });
      setSharingCall(null);
      if (openedConvId && onOpenChat) {
        onClose();
        onOpenChat(openedConvId);
      } else {
        setTab('upcoming');
      }
    } finally {
      setSendingShare(false);
    }
  };

  const handleCallScheduled = (sc: ScheduledCall) => {
    const conv = sc.conversationId
      ? conversations.find((c) => c.id === sc.conversationId)
      : undefined;
    if (conv) {
      onClose();
      onStartConversationCall(conv, sc.type);
      return;
    }
    const contact = sc.contactId
      ? contacts.find((c) => c.id === sc.contactId)
      : contacts.find((c) => c.name.toLowerCase() === sc.title.toLowerCase());
    if (contact) {
      onClose();
      onStartDirectCall(contact, sc.type);
      return;
    }
    // Fallback: open share sheet so user can invite someone to join immediately
    setSelectedConvIds([]);
    setSelectedContactIds([]);
    setSharingCall(sc);
  };

  const totalRecipients = selectedConvIds.length + selectedContactIds.length;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="max-w-md w-full bg-white dark:bg-[#111B21] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#182924] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            {sharingCall ? (
              <button
                type="button"
                onClick={() => setSharingCall(null)}
                aria-label="Back to schedule"
                className="p-1.5 -ml-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <Calendar className="w-5 h-5 shrink-0" />
            )}
            <div>
              <h3 className="font-bold text-base leading-tight">
                {sharingCall ? 'Share Invite via Mirex Chat' : 'Schedule Meeting'}
              </h3>
              <p className="text-[11px] text-white/85">
                {sharingCall
                  ? 'Select chats or contacts to receive this invite'
                  : 'Pick a date & time, then invite in chat'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close scheduler"
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs (hidden when sharing) */}
        {!sharingCall && (
          <div className="px-4 pt-2.5 pb-2 bg-[#F7F9F8] dark:bg-[#14201D] border-b border-black/5 dark:border-white/5 grid grid-cols-2 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'create'
                  ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#111B21] dark:text-[#D9FDD3]'
                  : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5'
              }`}
            >
              Pick Date &amp; Time
            </button>
            <button
              type="button"
              onClick={() => setTab('upcoming')}
              className={`py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'upcoming'
                  ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#111B21] dark:text-[#D9FDD3]'
                  : 'text-[#54656F] dark:text-[#8696A0] hover:bg-black/5'
              }`}
            >
              Upcoming ({scheduledCalls.length})
            </button>
          </div>
        )}

        {/* VIEW A: Share Invite via Mirex Chat */}
        {sharingCall ? (
          <div className="flex-1 overflow-hidden flex flex-col">
            <div className="p-3.5 bg-[#F7F9F8] dark:bg-[#182229] border-b border-black/5 dark:border-white/5 space-y-2.5 shrink-0">
              <div className="p-3 rounded-2xl bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] text-xs whitespace-pre-line leading-relaxed shadow-xs">
                {buildMeetingInviteMessage(sharingCall)}
              </div>

              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#667781] absolute left-3" />
                <input
                  type="text"
                  value={shareSearch}
                  onChange={(e) => setShareSearch(e.target.value)}
                  placeholder="Search chats, groups & contacts..."
                  className="w-full h-9 pl-9 pr-3 rounded-full bg-white dark:bg-[#202C33] text-xs text-[#111B21] dark:text-[#E9EDEF] border border-black/8 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
              {filteredConversations.length > 0 && (
                <div>
                  <p className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#1DAA61] bg-[#F7F9F8]/60 dark:bg-[#14201D]">
                    Chats &amp; Groups
                  </p>
                  {filteredConversations.map((conv) => {
                    const checked = selectedConvIds.includes(conv.id);
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => toggleConv(conv.id)}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={conv.title}
                            photoUrl={conv.photoUrl}
                            isGroup={conv.type === 'group'}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                              {conv.title}
                            </p>
                            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate flex items-center gap-1">
                              {conv.type === 'group' && <Users className="w-3 h-3" />}
                              {conv.type === 'group'
                                ? `${conv.participantIds.length} members`
                                : 'Direct chat'}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                            checked
                              ? 'bg-[#25D366] border-[#25D366] text-white'
                              : 'border-[#8696A0]/50'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredContacts.length > 0 && (
                <div>
                  <p className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0] bg-[#F7F9F8]/60 dark:bg-[#14201D]">
                    Contacts (Start Chat &amp; Invite)
                  </p>
                  {filteredContacts.map((contact) => {
                    const checked = selectedContactIds.includes(contact.id);
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        onClick={() => toggleContact(contact.id)}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={contact.name} photoUrl={contact.photoUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                              {contact.name}
                            </p>
                            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                              {contact.phone || contact.email || 'Mirex contact'}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                            checked
                              ? 'bg-[#25D366] border-[#25D366] text-white'
                              : 'border-[#8696A0]/50'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-3.5 border-t border-black/5 dark:border-white/5 bg-white dark:bg-[#111B21] shrink-0">
              <button
                type="button"
                disabled={sendingShare || totalRecipients === 0}
                onClick={() => void handleConfirmShare()}
                className="w-full h-11 rounded-full bg-[#25D366] hover:bg-[#1DAA61] disabled:opacity-45 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {sendingShare
                  ? 'Sending invite...'
                  : totalRecipients > 0
                    ? `Send Invite to ${totalRecipients} ${totalRecipients === 1 ? 'Chat' : 'Chats'}`
                    : 'Select a chat or contact'}
              </button>
            </div>
          </div>
        ) : tab === 'create' ? (
          /* VIEW B: Calendar + Time Picker + Meeting Form */
          <form onSubmit={handleSaveOnly} className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Monthly Calendar Widget */}
            <div className="rounded-2xl bg-[#F7F9F8] dark:bg-[#202C33] p-3.5 border border-black/5 dark:border-white/5">
              <div className="flex items-center justify-between mb-3">
                <button
                  type="button"
                  disabled={isPrevMonthDisabled}
                  onClick={() =>
                    setViewMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                    )
                  }
                  aria-label="Previous month"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF]">
                  {viewMonth.toLocaleDateString([], {
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                    )
                  }
                  aria-label="Next month"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <span
                    key={wd}
                    className="text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]"
                  >
                    {wd}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty_${idx}`} className="h-9" />;
                  }
                  const isPastDay = startOfDayMs(cell) < todayStart;
                  const isSelected = sameDay(cell, selectedDate);
                  const isToday = sameDay(cell, today);
                  const hasEvent = scheduledDaySet.has(formatDayKey(cell));

                  return (
                    <button
                      key={cell.getDate()}
                      type="button"
                      disabled={isPastDay}
                      onClick={() => setSelectedDate(cell)}
                      className={`relative h-9 rounded-full flex flex-col items-center justify-center text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#25D366] text-white font-bold shadow-xs'
                          : isPastDay
                            ? 'text-[#8696A0]/40 cursor-not-allowed'
                            : isToday
                              ? 'ring-1 ring-[#1DAA61] text-[#1DAA61] font-bold hover:bg-[#D8FDD2]/60'
                              : 'text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      <span>{cell.getDate()}</span>
                      {hasEvent && (
                        <span
                          className={`w-1 h-1 rounded-full absolute bottom-1 ${
                            isSelected ? 'bg-white' : 'bg-[#1DAA61]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#1DAA61]" />
                  Time on{' '}
                  {selectedDate.toLocaleDateString([], {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </label>
                <input
                  type="time"
                  value={selectedTime}
                  onChange={(e) => setSelectedTime(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {QUICK_TIMES.map((qt) => (
                  <button
                    key={qt.value}
                    type="button"
                    onClick={() => setSelectedTime(qt.value)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedTime === qt.value
                        ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3]'
                        : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#E4E8EB]'
                    }`}
                  >
                    {qt.label}
                  </button>
                ))}
              </div>

              {isPastSelection && (
                <p className="text-[11px] text-rose-500 font-medium">
                  Choose a future time today or select an upcoming date on the calendar.
                </p>
              )}
            </div>

            {/* Meeting Title, Type, Duration & Agenda */}
            <div className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Meeting title (e.g. Project Sync or Family Call)"
                maxLength={100}
                className="w-full h-10 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#202C33] rounded-xl h-10">
                  <button
                    type="button"
                    onClick={() => setCallType('audio')}
                    className={`rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                      callType === 'audio'
                        ? 'bg-white dark:bg-[#111B21] text-[#1DAA61] shadow-xs'
                        : 'text-[#667781]'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallType('video')}
                    className={`rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                      callType === 'video'
                        ? 'bg-white dark:bg-[#111B21] text-[#1DAA61] shadow-xs'
                        : 'text-[#667781]'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    Video
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#202C33] rounded-xl h-10">
                  {DURATION_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMin(mins)}
                      className={`rounded-lg text-[11px] font-semibold cursor-pointer ${
                        durationMin === mins
                          ? 'bg-white dark:bg-[#111B21] text-[#1DAA61] shadow-xs'
                          : 'text-[#667781]'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes or agenda (optional)"
                maxLength={240}
                className="w-full h-9 px-3.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
              />
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isPastSelection}
                className="h-11 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E8EB] disabled:opacity-45 text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold cursor-pointer"
              >
                Save to Calendar
              </button>
              <button
                type="button"
                disabled={isPastSelection}
                onClick={handleSaveAndShare}
                className="h-11 rounded-full bg-[#25D366] hover:bg-[#1DAA61] disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Save &amp; Share Invite
              </button>
            </div>
          </form>
        ) : (
          /* VIEW C: Upcoming Scheduled Meetings */
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {scheduledCalls.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-[#25D366]/12 text-[#1DAA61] flex items-center justify-center mx-auto">
                  <Calendar className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  No upcoming meetings
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                  Pick a date and time on the calendar to schedule a future call and invite friends in chat.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('create')}
                  className="px-5 py-2 rounded-full bg-[#25D366] text-white text-xs font-semibold hover:bg-[#1DAA61] cursor-pointer"
                >
                  Schedule a Meeting
                </button>
              </div>
            ) : (
              scheduledCalls.map((sc) => {
                const dt = new Date(sc.scheduledFor);
                const monthShort = dt
                  .toLocaleDateString([], { month: 'short' })
                  .toUpperCase();
                const dayNum = dt.getDate();
                const timeText = dt.toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={sc.id}
                    className="rounded-2xl bg-[#F7F9F8] dark:bg-[#202C33] border border-black/5 dark:border-white/5 p-3 space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-xl bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] flex flex-col items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold leading-none">
                          {monthShort}
                        </span>
                        <span className="text-lg font-bold leading-tight">
                          {dayNum}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-semibold text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {sc.title}
                          </h4>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-[#111B21] text-[10px] font-semibold text-[#1DAA61] shrink-0">
                            {sc.type === 'video' ? (
                              <Video className="w-3 h-3" />
                            ) : (
                              <Phone className="w-3 h-3" />
                            )}
                            {sc.durationMin || 30}m
                          </span>
                        </div>
                        <p className="text-xs text-[#667781] dark:text-[#8696A0] mt-0.5">
                          {dt.toLocaleDateString([], { weekday: 'short' })} · {timeText}
                        </p>
                        {sc.description && (
                          <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] mt-1 line-clamp-2">
                            {sc.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedConvIds([]);
                          setSelectedContactIds([]);
                          setShareSearch('');
                          setSharingCall(sc);
                        }}
                        className="flex-1 h-9 rounded-full bg-[#25D366] hover:bg-[#1DAA61] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Share Invite in Chat
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCallScheduled(sc)}
                        aria-label={`Start ${sc.title}`}
                        title="Start call now"
                        className="w-9 h-9 rounded-full bg-white dark:bg-[#111B21] text-[#1DAA61] border border-black/8 dark:border-white/10 flex items-center justify-center hover:bg-[#D8FDD2] cursor-pointer"
                      >
                        {sc.type === 'video' ? (
                          <Video className="w-4 h-4" />
                        ) : (
                          <Phone className="w-4 h-4" />
                        )}
                      </button>

                      {onDeleteScheduledCall && (
                        <button
                          type="button"
                          onClick={() => onDeleteScheduledCall(sc.id)}
                          aria-label={`Delete ${sc.title}`}
                          title="Cancel meeting"
                          className="w-9 h-9 rounded-full bg-white dark:bg-[#111B21] text-rose-500 border border-black/8 dark:border-white/10 flex items-center justify-center hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
