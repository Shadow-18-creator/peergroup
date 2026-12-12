import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Ban,
  Check,
  CheckCheck,
  Flag,
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  VolumeX,
} from 'lucide-react';
import type { PeerUserProfile } from '../utils/phase2';
import type { DirectMessageItem } from '../server/bootstrap';
import { uploadMediaFile } from '../services/apiClient';
import { realtimeClient } from '../services/realtimeClient';
import { PeerAvatar } from './PeerAvatar';

interface MessagesViewProps {
  currentUser: PeerUserProfile;
  peers: readonly PeerUserProfile[];
  messages: readonly DirectMessageItem[];
  initialPeerId?: string | null;
  typingPeerIds: readonly string[];
  blockedPeerIds?: readonly string[];
  mutedPeerIds?: readonly string[];
  onSendMessage: (payload: {
    recipientUserId: string;
    body: string;
    attachmentUrl?: string;
  }) => Promise<void>;
  onMarkThreadRead: (peerId: string) => void;
  onSelectPeerProfile: (peerId: string) => void;
  onMutePeer?: (peer: PeerUserProfile) => void;
  onBlockPeer?: (peer: PeerUserProfile) => void;
  onReportPeer?: (peer: PeerUserProfile) => void;
}

const ONLINE_PEER_IDS = new Set([
  'peer-riya',
  'peer-arjun',
  'peer-maya',
  'peer-sofia',
]);

export function MessagesView({
  currentUser,
  peers,
  messages,
  initialPeerId,
  typingPeerIds,
  blockedPeerIds = [],
  mutedPeerIds = [],
  onSendMessage,
  onMarkThreadRead,
  onSelectPeerProfile,
  onMutePeer,
  onBlockPeer,
  onReportPeer,
}: MessagesViewProps) {
  const [activePeerId, setActivePeerId] = useState<string>(
    initialPeerId || peers[0]?.id || ''
  );
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialPeerId) {
      setActivePeerId(initialPeerId);
    } else if (!activePeerId && peers[0]?.id) {
      setActivePeerId(peers[0].id);
    }
  }, [initialPeerId, peers, activePeerId]);

  const activePeer = useMemo(
    () => peers.find((p) => p.id === activePeerId) ?? peers[0] ?? null,
    [peers, activePeerId]
  );

  const isActivePeerBlocked = activePeer
    ? blockedPeerIds.includes(activePeer.id)
    : false;
  const isActivePeerMuted = activePeer
    ? mutedPeerIds.includes(activePeer.id)
    : false;

  const isPeerOnline = (peerId: string) =>
    typingPeerIds.includes(peerId) || ONLINE_PEER_IDS.has(peerId);

  const threadMessages = useMemo(() => {
    if (!activePeer) return [];
    const expectedChannel = [currentUser.id, activePeer.id].sort().join('__');
    return messages.filter((m) => m.channelId === expectedChannel);
  }, [messages, currentUser.id, activePeer]);

  useEffect(() => {
    if (!activePeer) return;
    const hasUnread = threadMessages.some(
      (m) => m.senderId === activePeer.id && !m.readAt
    );
    if (hasUnread) {
      onMarkThreadRead(activePeer.id);
    }
  }, [activePeer, threadMessages, onMarkThreadRead]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length]);

  const handleTypingChange = (value: string) => {
    setDraft(value);
    if (!activePeer || isActivePeerBlocked) return;
    realtimeClient.send({
      type: 'dm:typing',
      targetUserId: activePeer.id,
      isTyping: value.trim().length > 0,
    });
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      realtimeClient.send({
        type: 'dm:typing',
        targetUserId: activePeer.id,
        isTyping: false,
      });
    }, 2000);
  };

  const handleAttachFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, 'attachment');
      setPendingAttachment({ url: uploaded.url, name: uploaded.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload file.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePeer || isActivePeerBlocked) return;
    const trimmed = draft.trim();
    if (!trimmed && !pendingAttachment) return;

    setError(null);
    setSending(true);
    try {
      await onSendMessage({
        recipientUserId: activePeer.id,
        body: trimmed || `Shared file: ${pendingAttachment?.name}`,
        attachmentUrl: pendingAttachment?.url,
      });
      setDraft('');
      setPendingAttachment(null);
      realtimeClient.send({
        type: 'dm:typing',
        targetUserId: activePeer.id,
        isTyping: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
          Real-time peer inbox
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Direct messages
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Coordinate study sessions, follow up on masterclasses, and share notes directly with peers.
        </p>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-white/10 bg-[#071022]/85 lg:grid-cols-12 min-h-[540px]">
        {/* Peer Conversation List */}
        <aside className="border-b border-white/10 lg:col-span-4 lg:border-b-0 lg:border-r">
          <div className="border-b border-white/8 px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#7DD3FC]">
            Peers ({peers.length})
          </div>
          <div className="max-h-[240px] divide-y divide-white/6 overflow-y-auto lg:max-h-[500px]">
            {peers.map((peer) => {
              const ch = [currentUser.id, peer.id].sort().join('__');
              const peerMsgs = messages.filter((m) => m.channelId === ch);
              const lastMsg = peerMsgs[peerMsgs.length - 1];
              const unreadCount = peerMsgs.filter(
                (m) => m.senderId === peer.id && !m.readAt
              ).length;
              const isSelected = activePeer?.id === peer.id;
              const online = isPeerOnline(peer.id);
              const peerBlocked = blockedPeerIds.includes(peer.id);

              return (
                <button
                  key={peer.id}
                  type="button"
                  onClick={() => setActivePeerId(peer.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#00D9FF]/12 ring-1 ring-inset ring-[#00D9FF]/35'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <PeerAvatar src={peer.photoUrl} name={peer.name} size="sm" />
                    <span
                      aria-label={online ? 'Online' : 'Offline'}
                      className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#071022] ${
                        online ? 'bg-emerald-400' : 'bg-[#475569]'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {peer.name}
                      </span>
                      {lastMsg ? (
                        <span className="font-mono-num shrink-0 text-[10px] text-[#64748B]">
                          {lastMsg.timeLabel}
                        </span>
                      ) : (
                        <span
                          className={`shrink-0 text-[10px] font-medium ${
                            online ? 'text-emerald-300' : 'text-[#64748B]'
                          }`}
                        >
                          {online ? 'Online' : 'Offline'}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#94A3B8]">
                      {peerBlocked
                        ? 'Blocked peer'
                        : typingPeerIds.includes(peer.id)
                        ? 'Typing…'
                        : lastMsg
                        ? lastMsg.body
                        : peer.skillsToShare[0]
                        ? `Shares ${peer.skillsToShare[0]}`
                        : 'Start a conversation'}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <span className="font-mono-num flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#00D9FF] px-1.5 text-[10px] font-bold text-[#030712]">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active Chat Thread */}
        <section className="flex flex-col lg:col-span-8">
          {activePeer ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => onSelectPeerProfile(activePeer.id)}
                  className="flex items-center gap-3 text-left hover:opacity-90 cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <PeerAvatar
                      src={activePeer.photoUrl}
                      name={activePeer.name}
                      size="sm"
                    />
                    <span
                      className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#071022] ${
                        isPeerOnline(activePeer.id)
                          ? 'bg-emerald-400'
                          : 'bg-[#475569]'
                      }`}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {activePeer.name}
                    </p>
                    <p className="text-[11px] text-[#7DD3FC]">
                      {typingPeerIds.includes(activePeer.id)
                        ? 'Typing…'
                        : `${
                            isPeerOnline(activePeer.id) ? 'Online' : 'Offline'
                          } · ${activePeer.skillLevel} · ${
                            activePeer.skillsToShare.slice(0, 2).join(', ') ||
                            'Peer member'
                          }`}
                    </p>
                  </div>
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectPeerProfile(activePeer.id)}
                    className="min-h-[34px] rounded-lg border border-white/12 px-3 text-xs font-medium text-[#CBD5E1] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
                  >
                    View profile
                  </button>
                  {onMutePeer && (
                    <button
                      type="button"
                      onClick={() => onMutePeer(activePeer)}
                      aria-label={isActivePeerMuted ? `Unmute ${activePeer.name}` : `Mute ${activePeer.name}`}
                      className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                        isActivePeerMuted
                          ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 text-[#94A3B8] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        {isActivePeerMuted ? 'Muted' : 'Mute'}
                      </span>
                    </button>
                  )}
                  {onBlockPeer && (
                    <button
                      type="button"
                      onClick={() => onBlockPeer(activePeer)}
                      aria-label={isActivePeerBlocked ? `Unblock ${activePeer.name}` : `Block ${activePeer.name}`}
                      className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                        isActivePeerBlocked
                          ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                          : 'border-white/10 text-[#94A3B8] hover:border-amber-400/40 hover:text-amber-200'
                      }`}
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        {isActivePeerBlocked ? 'Blocked' : 'Block'}
                      </span>
                    </button>
                  )}
                  {onReportPeer && (
                    <button
                      type="button"
                      onClick={() => onReportPeer(activePeer)}
                      aria-label={`Report ${activePeer.name}`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 px-2.5 text-xs font-medium text-[#94A3B8] hover:border-rose-400/40 hover:text-rose-200 cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Report</span>
                    </button>
                  )}
                </div>
              </div>

              {isActivePeerBlocked && (
                <div
                  role="status"
                  className="mx-5 mt-3 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
                >
                  You blocked {activePeer.name}. Unblock them to resume sending direct messages.
                </div>
              )}

              <div className="flex-1 space-y-3 overflow-y-auto p-5 max-h-[380px]">
                {threadMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                    <MessageSquare
                      className="h-8 w-8 text-[#00D9FF]/50"
                      aria-hidden="true"
                    />
                    <p className="mt-3 text-sm font-medium text-white">
                      Start a conversation with {activePeer.name}
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-[#94A3B8]">
                      Messages are persisted securely and delivered in real time.
                    </p>
                  </div>
                ) : (
                  threadMessages.map((msg) => {
                    const isMine = msg.senderId === currentUser.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                            isMine
                              ? 'bg-[#00D9FF]/18 border border-[#00D9FF]/35 text-white'
                              : 'bg-[#030712]/80 border border-white/10 text-[#E2E8F0]'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                          {msg.attachmentUrl && (
                            <a
                              href={msg.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#7DD3FC] hover:text-white"
                            >
                              <Paperclip className="h-3 w-3" aria-hidden="true" />
                              <span>View attachment</span>
                            </a>
                          )}
                          <div className="mt-1 flex items-center justify-end gap-1 font-mono-num text-[10px] text-[#64748B]">
                            <span>{msg.timeLabel}</span>
                            {isMine &&
                              (msg.readAt ? (
                                <CheckCheck
                                  className="h-3 w-3 text-[#00D9FF]"
                                  aria-label="Read"
                                />
                              ) : (
                                <Check className="h-3 w-3" aria-label="Sent" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {error && (
                <div
                  role="alert"
                  className="mx-4 mb-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                >
                  {error}
                </div>
              )}

              {pendingAttachment && (
                <div className="mx-4 mb-2 flex items-center justify-between rounded-lg border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-3 py-1.5 text-xs text-[#E0F2FE]">
                  <span className="truncate">Attached: {pendingAttachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    className="ml-2 text-[#7DD3FC] hover:text-white cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                className="flex items-center gap-2 border-t border-white/10 p-4"
              >
                <label
                  aria-label="Attach a file"
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-[#94A3B8] hover:border-[#00D9FF]/50 hover:text-white"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#00D9FF]" />
                  ) : (
                    <Paperclip className="h-4 w-4" aria-hidden="true" />
                  )}
                  <input
                    type="file"
                    accept="image/*,.pdf,.txt,.md"
                    onChange={handleAttachFile}
                    disabled={uploading || isActivePeerBlocked}
                    className="sr-only"
                  />
                </label>

                <input
                  type="text"
                  value={draft}
                  disabled={isActivePeerBlocked}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  aria-label={`Message ${activePeer.name}`}
                  placeholder={
                    isActivePeerBlocked
                      ? `Unblock ${activePeer.name} to message…`
                      : `Write a message to ${activePeer.name}…`
                  }
                  className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none disabled:opacity-50"
                />

                <button
                  type="submit"
                  disabled={
                    isActivePeerBlocked ||
                    sending ||
                    (!draft.trim() && !pendingAttachment)
                  }
                  aria-label="Send direct message"
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-[#94A3B8]">
              Select a peer to start messaging.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
