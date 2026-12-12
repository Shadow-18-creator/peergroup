import { useState, type FormEvent } from 'react';
import {
  DoorOpen,
  LogOut,
  PlusCircle,
  Send,
  Users,
  Video,
} from 'lucide-react';
import type { LiveRoomConfig } from '../services/videoProvider';
import type { PeerUserProfile, SessionAccessType } from '../utils/phase2';
import type { StudyRoom } from '../utils/phase3';
import { PeerAvatar } from './PeerAvatar';

interface StudyRoomsViewProps {
  user: PeerUserProfile;
  rooms: readonly StudyRoom[];
  onCreateRoom: (room: StudyRoom) => void;
  onJoinOrRequestRoom: (roomId: string) => void;
  onLeaveRoom: (roomId: string) => void;
  onSendRoomMessage: (roomId: string, body: string) => void;
  onEnterLiveRoom: (room: LiveRoomConfig) => void;
}

export function StudyRoomsView({
  user,
  rooms,
  onCreateRoom,
  onJoinOrRequestRoom,
  onLeaveRoom,
  onSendRoomMessage,
  onEnterLiveRoom,
}: StudyRoomsViewProps) {
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    rooms[0]?.id ?? ''
  );
  const [showCreate, setShowCreate] = useState(false);
  const [chatDraft, setChatDraft] = useState('');

  // Create room form state
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [maxParticipants, setMaxParticipants] = useState(10);
  const [accessType, setAccessType] = useState<SessionAccessType>('Public');
  const [formError, setFormError] = useState<string | null>(null);

  const activeRoom =
    rooms.find((r) => r.id === selectedRoomId) ?? rooms[0] ?? null;

  const isMember = (room: StudyRoom) =>
    room.participants.some((p) => p.id === user.id);
  const hasRequested = (room: StudyRoom) =>
    room.pendingRequests.some((p) => p.id === user.id);

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 4 || topic.trim().length < 2 || description.trim().length < 12) {
      setFormError(
        'Enter a room title (4+ chars), topic, and brief description (12+ chars).'
      );
      return;
    }
    const newRoom: StudyRoom = {
      id: `room-${Date.now()}`,
      title: title.trim(),
      topic: topic.trim(),
      description: description.trim(),
      hostPeerId: user.id,
      hostName: user.name,
      maxParticipants: Math.max(2, Math.min(50, Number(maxParticipants) || 10)),
      accessType,
      participants: [{ id: user.id, name: user.name, photoUrl: user.photoUrl }],
      pendingRequests: [],
      chat: [
        {
          id: `rc-init-${Date.now()}`,
          authorName: user.name,
          body: 'Study room opened! Drop your focus goal for this session.',
          timestamp: 'Just now',
        },
      ],
    };
    onCreateRoom(newRoom);
    setSelectedRoomId(newRoom.id);
    setTitle('');
    setTopic('');
    setDescription('');
    setFormError(null);
    setShowCreate(false);
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !chatDraft.trim()) return;
    onSendRoomMessage(activeRoom.id, chatDraft.trim());
    setChatDraft('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Peer accountability & co-working
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Group study rooms
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Drop into focused peer study rooms, share sprint goals in room chat, or launch live video together.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>{showCreate ? 'Close form' : 'Create study room'}</span>
        </button>
      </div>

      {/* Create Study Room Drawer */}
      {showCreate && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-2xl border border-[#00D9FF]/35 bg-[#071022]/90 p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-white">
            Open a new group study room
          </h2>
          {formError && (
            <p role="alert" className="text-xs text-[#FDA4AF]">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sr-title" className="block text-xs text-[#CBD5E1]">
                Room title
              </label>
              <input
                id="sr-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Weekend React & Tailwind Build Sprint"
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sr-topic" className="block text-xs text-[#CBD5E1]">
                Topic
              </label>
              <input
                id="sr-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. React, Spanish, Interview Prep"
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sr-desc" className="block text-xs text-[#CBD5E1]">
                Description
              </label>
              <textarea
                id="sr-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe sprint cadence and what peers should bring."
                className="mt-1 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sr-limit" className="block text-xs text-[#CBD5E1]">
                Participant limit
              </label>
              <input
                id="sr-limit"
                type="number"
                min={2}
                max={50}
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 font-mono-num text-sm text-white"
              />
            </div>
            <div>
              <span className="block text-xs text-[#CBD5E1]">Access</span>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {(['Public', 'Approval-based'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAccessType(opt)}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                      accessType === opt
                        ? 'border-[#00D9FF] bg-[#00D9FF]/16 text-white'
                        : 'border-white/12 bg-white/[0.03] text-[#CBD5E1]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
            >
              Open study room
            </button>
          </div>
        </form>
      )}

      {/* Rooms Split View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Room List */}
        <div className="space-y-3 lg:col-span-5">
          {rooms.map((room) => {
            const selected = activeRoom?.id === room.id;
            const joined = isMember(room);
            const requested = hasRequested(room);
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => setSelectedRoomId(room.id)}
                className={`w-full rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#00D9FF]/60 bg-[#081733]'
                    : 'border-white/10 bg-[#071022]/85 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#7DD3FC]">
                    {room.topic} · {room.accessType}
                  </span>
                  <span className="font-mono-num text-[#94A3B8]">
                    {room.participants.length}/{room.maxParticipants} peers
                  </span>
                </div>
                <h2 className="mt-1.5 font-display text-sm font-bold text-white">
                  {room.title}
                </h2>
                <p className="mt-1 line-clamp-2 text-xs text-[#94A3B8]">
                  {room.description}
                </p>
                <p className="mt-2.5 text-[11px] text-[#CBD5E1]">
                  hosted by {room.hostName}
                  {joined ? ' · Joined' : requested ? ' · Request pending' : ''}
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Study Room Details, Participants & Shared Chat */}
        {activeRoom && (
          <section className="flex flex-col rounded-2xl border border-white/10 bg-[#071022]/85 p-6 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <p className="text-xs font-medium text-[#7DD3FC]">
                  {activeRoom.topic} · {activeRoom.accessType} · hosted by{' '}
                  {activeRoom.hostName}
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  {activeRoom.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
                  {activeRoom.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isMember(activeRoom) ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onEnterLiveRoom({
                          roomId: activeRoom.id,
                          title: activeRoom.title,
                          topic: activeRoom.topic,
                          kind: 'Group Study Room',
                          hostPeerId: activeRoom.hostPeerId,
                          hostName: activeRoom.hostName,
                          hostPhotoUrl:
                            activeRoom.participants[0]?.photoUrl ?? '',
                          maxParticipants: activeRoom.maxParticipants,
                          isCurrentUserHost: activeRoom.hostPeerId === user.id,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Enter live video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onLeaveRoom(activeRoom.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-semibold text-[#CBD5E1] hover:text-rose-200 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Leave room</span>
                    </button>
                  </>
                ) : hasRequested(activeRoom) ? (
                  <span className="inline-flex min-h-[38px] items-center rounded-xl border border-amber-400/40 bg-amber-500/12 px-4 text-xs font-semibold text-amber-200">
                    Join request sent
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onJoinOrRequestRoom(activeRoom.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                  >
                    <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {activeRoom.accessType === 'Public'
                        ? 'Join study room'
                        : 'Request to join'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Participant List */}
            <div className="border-b border-white/10 py-4">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Users className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                  Participants
                </span>
                <span className="font-mono-num text-[#7DD3FC]">
                  {activeRoom.participants.length} / {activeRoom.maxParticipants}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                {activeRoom.participants.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 text-xs text-[#E2E8F0]"
                  >
                    <PeerAvatar src={p.photoUrl} name={p.name} size="xs" />
                    <span>{p.name}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Shared Room Chat */}
            <div className="mt-4 flex flex-1 flex-col">
              <h3 className="text-xs font-semibold text-white">Shared room chat</h3>
              <div className="mt-3 max-h-64 flex-1 space-y-2.5 overflow-y-auto pr-1">
                {activeRoom.chat.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-white/8 bg-[#030712]/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#7DD3FC]">
                        {msg.authorName}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#64748B]">
                        {msg.timestamp}
                      </span>
                    </div>
                    <p className="mt-1 text-[#E2E8F0]">{msg.body}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  disabled={!isMember(activeRoom)}
                  aria-label="Send message to study room chat"
                  placeholder={
                    isMember(activeRoom)
                      ? 'Share your sprint goal or ask a peer…'
                      : 'Join this study room to participate in shared chat'
                  }
                  className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!isMember(activeRoom)}
                  aria-label="Send study room chat"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
