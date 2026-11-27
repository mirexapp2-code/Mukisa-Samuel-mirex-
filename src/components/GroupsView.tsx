import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronRight,
  MessageCircle,
  MoreVertical,
  Phone,
  Plus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { compressImageFile, formatChatTime } from '../lib/mediaUtils';
import type { Community, Contact, Conversation } from '../types/mirex';
import { Avatar } from './Avatar';

interface GroupsViewProps {
  conversations: Conversation[];
  communities: Community[];
  contacts: Contact[];
  onSelectGroup: (convId: string) => void;
  onStartGroupCall: (conv: Conversation, type: 'audio' | 'video') => void;
  onCreateGroup: (input: {
    title: string;
    description?: string;
    photoUrl?: string;
    selectedContacts: Contact[];
  }) => Promise<string>;
  onCreateCommunity: (input: {
    title: string;
    description: string;
    groupIds: string[];
    photoUrl?: string;
  }) => Promise<string>;
  autoOpenModal?: boolean;
  onCloseAutoModal?: () => void;
  onOpenProfile?: () => void;
}

export function GroupsView({
  conversations,
  communities,
  contacts,
  onSelectGroup,
  onStartGroupCall,
  onCreateGroup,
  onCreateCommunity,
  autoOpenModal = false,
  onCloseAutoModal,
  onOpenProfile,
}: GroupsViewProps) {
  const [showMenu, setShowMenu] = useState(false);
  const [showGroupsModal, setShowGroupsModal] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(autoOpenModal);
  const [showCreateComm, setShowCreateComm] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const [commTitle, setCommTitle] = useState('');
  const [commDesc, setCommDesc] = useState('');
  const [commGroupIds, setCommGroupIds] = useState<string[]>([]);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const isGroupModalOpen = showCreateGroup || autoOpenModal;

  const groups = useMemo(
    () => conversations.filter((c) => c.type === 'group'),
    [conversations]
  );

  const toggleContact = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleCommGroup = (id: string) => {
    setCommGroupIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 640, 180000);
    setPhotoUrl(compressed);
  };

  const closeGroupModal = () => {
    setShowCreateGroup(false);
    onCloseAutoModal?.();
  };

  const handleSubmitGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const selectedContacts = contacts.filter((c) => selectedIds.includes(c.id));
      await onCreateGroup({
        title: title.trim(),
        description: description.trim(),
        photoUrl,
        selectedContacts,
      });
      setTitle('');
      setDescription('');
      setPhotoUrl('');
      setSelectedIds([]);
      closeGroupModal();
    } finally {
      setCreating(false);
    }
  };

  const handleSubmitCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commTitle.trim()) return;
    await onCreateCommunity({
      title: commTitle.trim(),
      description: commDesc.trim(),
      groupIds: commGroupIds,
    });
    setCommTitle('');
    setCommDesc('');
    setCommGroupIds([]);
    setShowCreateComm(false);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      {/* Screen 3: Clean White WhatsApp Android Header */}
      <header className="px-4 pt-3 pb-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#111B21] shrink-0">
        <h1 className="text-[22px] leading-tight font-bold text-[#111B21] dark:text-[#E9EDEF] tracking-tight">
          Communities
        </h1>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMenu((v) => !v)}
            aria-label="Communities menu"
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
              <div className="absolute right-0 top-11 z-40 w-52 py-1.5 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowCreateComm(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                >
                  New community
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowCreateGroup(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                >
                  New group
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowGroupsModal(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-[#182229] cursor-pointer"
                >
                  Groups ({groups.length})
                </button>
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
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111B21]">
        {/* Exact "New community" Row */}
        <button
          type="button"
          onClick={() => setShowCreateComm(true)}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left transition-colors cursor-pointer"
        >
          <div className="relative w-12 h-12 rounded-xl bg-[#D9DEE2] dark:bg-[#2A3942] flex items-center justify-center text-white dark:text-[#AEBAC1] shrink-0">
            <Users className="w-6 h-6" />
            <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#25D366] text-white border-2 border-white dark:border-[#111B21] flex items-center justify-center">
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              New community
            </span>
            <span className="block text-xs text-[#667781] dark:text-[#8696A0]">
              Bring related groups together
            </span>
          </div>
        </button>

        {/* Direct "New group" Action Row */}
        <button
          type="button"
          onClick={() => setShowCreateGroup(true)}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left transition-colors border-t border-black/[0.04] dark:border-white/[0.04] cursor-pointer"
        >
          <div className="relative w-12 h-12 rounded-full bg-[#D8FDD2] dark:bg-[#005C4B] flex items-center justify-center text-[#075E54] dark:text-[#D9FDD3] shrink-0">
            <Users className="w-6 h-6" />
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#25D366] text-white border-2 border-white dark:border-[#111B21] flex items-center justify-center">
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              New group
            </span>
            <span className="block text-xs text-[#667781] dark:text-[#8696A0]">
              Form a group chat with friends &amp; contacts
            </span>
          </div>
        </button>

        {/* Active Groups List (shows formed groups right away) */}
        {groups.length > 0 && (
          <div className="mt-2 pt-2 border-t border-black/5 dark:border-white/5">
            <div className="px-4 py-1.5 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-[#667781] dark:text-[#8696A0]">
                Your groups ({groups.length})
              </h2>
            </div>
            {groups.map((grp) => (
              <div
                key={grp.id}
                className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectGroup(grp.id)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <Avatar name={grp.title} photoUrl={grp.photoUrl} isGroup size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[15.5px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {grp.title}
                      </p>
                      <span className="text-[11px] text-[#667781] dark:text-[#8696A0] shrink-0">
                        {formatChatTime(grp.lastMessageAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate mt-0.5">
                      {grp.participantIds.length} members · {grp.lastMessageText || grp.description || 'Tap to chat'}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartGroupCall(grp, 'audio')}
                    aria-label={`Voice call ${grp.title}`}
                    className="p-2 rounded-full text-[#1DAA61] hover:bg-[#25D366]/15 cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartGroupCall(grp, 'video')}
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

        {/* Communities list when created */}
        {communities.length > 0 && (
          <div className="p-3 space-y-3 border-t border-black/5 dark:border-white/5">
            {communities.map((comm) => {
              const linked = groups.filter((g) => comm.groupIds.includes(g.id));
              return (
                <div
                  key={comm.id}
                  className="rounded-2xl bg-[#F5F6F6] dark:bg-[#202C33]/80 border border-black/5 dark:border-white/5 overflow-hidden"
                >
                  <div className="p-3.5 flex items-center gap-3 border-b border-black/5 dark:border-white/5">
                    <Avatar name={comm.title} photoUrl={comm.photoUrl} isGroup size="md" />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {comm.title}
                      </h3>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                        {comm.description || `${linked.length} linked groups`}
                      </p>
                    </div>
                  </div>
                  <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
                    {linked.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-[#667781] dark:text-[#8696A0]">
                        No groups linked yet
                      </p>
                    ) : (
                      linked.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => onSelectGroup(g.id)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={g.title} photoUrl={g.photoUrl} isGroup size="xs" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                                {g.title}
                              </p>
                              <p className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                                {g.lastMessageText}
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[#8696A0] shrink-0" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Groups Directory Sheet (accessible from 3-dots menu) */}
      {showGroupsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[84vh]">
            <div className="px-4 py-3.5 bg-white dark:bg-[#202C33] border-b border-black/5 dark:border-white/10 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  Your Groups ({groups.length})
                </h3>
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                  Chat or start a group voice/video call
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupsModal(false);
                    setShowCreateGroup(true);
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#25D366] text-white text-xs font-semibold hover:bg-[#1DAA61] cursor-pointer"
                >
                  + New
                </button>
                <button
                  type="button"
                  onClick={() => setShowGroupsModal(false)}
                  aria-label="Close groups"
                  className="p-1.5 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
              {groups.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No groups yet
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowGroupsModal(false);
                      setShowCreateGroup(true);
                    }}
                    className="px-4 py-2 rounded-full bg-[#25D366] text-white text-xs font-semibold cursor-pointer"
                  >
                    Create Group
                  </button>
                </div>
              ) : (
                groups.map((grp) => (
                  <div
                    key={grp.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowGroupsModal(false);
                        onSelectGroup(grp.id);
                      }}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <Avatar name={grp.title} photoUrl={grp.photoUrl} isGroup size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-sm text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {grp.title}
                          </p>
                          <span className="text-[11px] text-[#667781] dark:text-[#8696A0] shrink-0">
                            {formatChatTime(grp.lastMessageAt)}
                          </span>
                        </div>
                        <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                          {grp.participantIds.length} members · {grp.lastMessageText || grp.description}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowGroupsModal(false);
                          onSelectGroup(grp.id);
                        }}
                        aria-label={`Open ${grp.title}`}
                        className="p-2 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:text-[#1DAA61] cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowGroupsModal(false);
                          onStartGroupCall(grp, 'audio');
                        }}
                        aria-label={`Voice call ${grp.title}`}
                        className="p-2 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:text-[#1DAA61] cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowGroupsModal(false);
                          onStartGroupCall(grp, 'video');
                        }}
                        aria-label={`Video call ${grp.title}`}
                        className="p-2 rounded-full text-[#54656F] dark:text-[#AEBAC1] hover:text-[#1DAA61] cursor-pointer"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      {isGroupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitGroup}
            className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-white/10">
              <h3 className="font-semibold text-base">New Group</h3>
              <button
                type="button"
                onClick={closeGroupModal}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoPick}
                className="hidden"
              />

              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-14 h-14 rounded-full bg-[#F0F2F5] dark:bg-[#2A3942] flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] overflow-hidden shrink-0 hover:opacity-90 cursor-pointer"
                >
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt="Group avatar"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Camera className="w-6 h-6" />
                  )}
                </button>
                <div className="flex-1 space-y-2">
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Group subject (e.g. Weekend Trip)"
                    maxLength={100}
                    className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
                  />
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Description (optional)"
                    maxLength={240}
                    className="w-full h-9 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                  Add participants from contacts ({selectedIds.length} selected)
                </p>
                <div className="max-h-56 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04] border border-black/5 dark:border-white/5 rounded-xl">
                  {contacts.length === 0 ? (
                    <p className="text-xs text-[#54656F] dark:text-[#8696A0] p-4 text-center">
                      No saved contacts yet — you can create the group now and invite friends anytime.
                    </p>
                  ) : (
                    contacts.map((c) => {
                      const checked = selectedIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleContact(c.id)}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={c.name} photoUrl={c.photoUrl} size="xs" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                                {c.name}
                              </p>
                              <p className="text-xs text-[#54656F] dark:text-[#8696A0] truncate">
                                {c.phone || c.email || 'Mirex contact'}
                              </p>
                            </div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                              checked
                                ? 'bg-[#25D366] border-[#25D366] text-white'
                                : 'border-[#8696A0]/50'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-black/5 dark:border-white/5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeGroupModal}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !title.trim()}
                className="px-5 py-2 rounded-xl bg-[#25D366] text-white text-xs font-semibold hover:bg-[#1DAA61] disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Creating...' : 'Create Group'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Community Modal */}
      {showCreateComm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCommunity}
            className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="px-4 py-3.5 bg-[#1DAA61] dark:bg-[#202C33] text-white flex items-center justify-between">
              <h3 className="font-semibold text-base">New community</h3>
              <button
                type="button"
                onClick={() => setShowCreateComm(false)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 overflow-y-auto">
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                Bring together neighborhood, family, or topic-based groups under one Mirex community.
              </p>
              <input
                type="text"
                required
                value={commTitle}
                onChange={(e) => setCommTitle(e.target.value)}
                placeholder="Community name"
                maxLength={100}
                className="w-full h-10 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#25D366]/45"
              />
              <input
                type="text"
                value={commDesc}
                onChange={(e) => setCommDesc(e.target.value)}
                placeholder="Description (optional)"
                maxLength={240}
                className="w-full h-9 px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-xs text-[#111B21] dark:text-[#E9EDEF] focus:outline-none"
              />

              {groups.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                    Link existing groups ({commGroupIds.length} selected)
                  </p>
                  <div className="max-h-48 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04] border border-black/5 dark:border-white/5 rounded-xl">
                    {groups.map((g) => {
                      const checked = commGroupIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => toggleCommGroup(g.id)}
                          className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] cursor-pointer"
                        >
                          <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {g.title}
                          </span>
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center border ${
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
                </div>
              )}
            </div>

            <div className="p-4 border-t border-black/5 dark:border-white/5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateComm(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#25D366] text-white text-xs font-semibold hover:bg-[#1DAA61] cursor-pointer"
              >
                Create Community
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
