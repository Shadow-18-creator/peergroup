import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  Calendar,
  Check,
  Compass,
  FolderKanban,
  Heart,
  MessageSquare,
  Network,
  PlusCircle,
  Send,
  Sparkles,
  UserPlus,
  Users,
  Video,
  Wallet,
} from 'lucide-react';
import type { PlanTierId } from '../services/paymentProvider';
import type { LiveRoomConfig } from '../services/videoProvider';
import {
  rankMatchingPeers,
  type CommunityGroup,
  type PeerProject,
} from '../utils/matching';
import {
  calculateProfileCompletion,
  type PeerMessage,
  type PeerSession,
  type PeerUserProfile,
} from '../utils/phase2';
import type {
  CompletedSessionRecord,
  EarningTransaction,
  LearningGoal,
  MasterclassBooking,
  PeerBadgeName,
  PrivateBooking,
  RichNotification,
} from '../utils/phase3';
import { LearningProgressPanel } from './LearningProgressPanel';
import { PeerAvatar } from './PeerAvatar';

export type DashboardNavTarget =
  | 'matching'
  | 'explore'
  | 'host'
  | 'projects'
  | 'projects-create'
  | 'groups'
  | 'groups-create'
  | 'profile-edit'
  | 'my-profile'
  | 'masterclasses'
  | 'private-sessions'
  | 'study-rooms'
  | 'community'
  | 'earnings'
  | 'plans';

interface PeerDashboardProps {
  user: PeerUserProfile;
  planTier: PlanTierId;
  reputationScore: number;
  earnedBadges: readonly PeerBadgeName[];
  followersCount: number;
  streakDays: number;
  goals: readonly LearningGoal[];
  completedSessions: readonly CompletedSessionRecord[];
  sessions: readonly PeerSession[];
  masterclassBookings: readonly MasterclassBooking[];
  privateBookings: readonly PrivateBooking[];
  peers: readonly PeerUserProfile[];
  projects: readonly PeerProject[];
  communityGroups: readonly CommunityGroup[];
  transactions: readonly EarningTransaction[];
  messages: readonly PeerMessage[];
  richNotifications: readonly RichNotification[];
  joinedSessionIds: readonly string[];
  requestedSessionIds: readonly string[];
  followedPeerIds: readonly string[];
  connectedPeerIds: readonly string[];
  onNavigate: (tab: DashboardNavTarget) => void;
  onSelectPeer: (peerId: string) => void;
  onJoinOrRequestSession: (session: PeerSession) => void;
  onEnterLiveRoom: (room: LiveRoomConfig) => void;
  onToggleFollowPeer: (peerId: string) => void;
  onToggleConnectPeer: (peerId: string) => void;
  onStartChat: (peerId: string) => void;
  onReplyMessage: (messageId: string, replyText: string) => void;
  onOpenNotifications: () => void;
  onMarkAllNotificationsRead: () => void;
  onAddGoal: (goal: LearningGoal) => void;
  onIncrementGoal: (goalId: string) => void;
  onUpdateSessionNote: (recordId: string, notes: string) => void;
}

export function PeerDashboard({
  user,
  planTier,
  reputationScore,
  earnedBadges,
  followersCount,
  streakDays,
  goals,
  completedSessions,
  sessions,
  masterclassBookings,
  privateBookings,
  peers,
  projects,
  communityGroups,
  transactions,
  messages,
  richNotifications,
  joinedSessionIds,
  requestedSessionIds,
  followedPeerIds,
  connectedPeerIds,
  onNavigate,
  onSelectPeer,
  onJoinOrRequestSession,
  onEnterLiveRoom,
  onToggleFollowPeer,
  onToggleConnectPeer,
  onStartChat,
  onReplyMessage,
  onOpenNotifications,
  onMarkAllNotificationsRead,
  onAddGoal,
  onIncrementGoal,
  onUpdateSessionNote,
}: PeerDashboardProps) {
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [repliedNotices, setRepliedNotices] = useState<Record<string, string>>({});

  const firstName = user.name.trim().split(/\s+/)[0] || 'Peer';
  const completionPct = calculateProfileCompletion(user);

  const rankedMatches = useMemo(
    () => rankMatchingPeers(user, peers).slice(0, 4),
    [user, peers]
  );

  const earningsSummary = useMemo(() => {
    const paid = transactions
      .filter((t) => t.status === 'completed')
      .reduce((sum, t) => sum + t.netUsd, 0);
    const pending = transactions
      .filter((t) => t.status === 'pending')
      .reduce((sum, t) => sum + t.netUsd, 0);
    return { paid, pending, count: transactions.length };
  }, [transactions]);

  const upcomingSessions = sessions.filter(
    (s) =>
      s.hostPeerId === user.id ||
      joinedSessionIds.includes(s.id) ||
      requestedSessionIds.includes(s.id)
  );

  const activeMasterclassBookings = masterclassBookings.filter(
    (b) => b.status === 'confirmed'
  );
  const activePrivateBookings = privateBookings.filter(
    (b) => b.status !== 'cancelled'
  );
  const totalScheduledCount =
    upcomingSessions.length +
    activeMasterclassBookings.length +
    activePrivateBookings.length;

  // Recommend sessions prioritizing overlap with skillsToLearn
  const recommendedSessions = [...sessions]
    .filter(
      (s) =>
        s.hostPeerId !== user.id &&
        !joinedSessionIds.includes(s.id) &&
        !requestedSessionIds.includes(s.id)
    )
    .sort((a, b) => {
      const aMatch = user.skillsToLearn.some(
        (skill) => skill.toLowerCase() === a.topic.toLowerCase()
      )
        ? 1
        : 0;
      const bMatch = user.skillsToLearn.some(
        (skill) => skill.toLowerCase() === b.topic.toLowerCase()
      )
        ? 1
        : 0;
      return bMatch - aMatch;
    })
    .slice(0, 3);

  const unreadMessagesCount = messages.filter((m) => m.unread).length;
  const unreadNotificationsCount = richNotifications.filter((n) => !n.read).length;

  const handleSendReply = (messageId: string) => {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    onReplyMessage(messageId, trimmed);
    setRepliedNotices((prev) => ({ ...prev, [messageId]: `You replied: "${trimmed}"` }));
    setReplyDraft('');
    setReplyingToId(null);
  };

  return (
    <div className="space-y-6">
      {/* Welcome & Quick Actions Header */}
      <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#08152D] via-[#071022] to-[#050C1B] p-6 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
              Unified Peer Workspace · {planTier} plan
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1.5 text-sm text-[#94A3B8]">
              Join live rooms, host masterclasses or 1-on-1 circles, and track your skill momentum.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#00D9FF] px-3.5 py-2 text-xs font-semibold text-[#030712] shadow-[0_0_20px_rgba(0,217,255,0.22)] transition-colors hover:bg-[#3CE3FF] cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Explore sessions</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('host')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#00D9FF]/45 bg-[#00D9FF]/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-[#00D9FF] hover:bg-[#00D9FF]/18 cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
              <span>Host a session</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('projects-create')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#00D9FF]/45 hover:text-white cursor-pointer"
            >
              <FolderKanban className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
              <span>Share a project</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('matching')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#00D9FF]/45 hover:text-white cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
              <span>Find matching peers</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('groups-create')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#00D9FF]/45 hover:text-white cursor-pointer"
            >
              <Network className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
              <span>Create a group</span>
            </button>
          </div>
        </div>

        {/* Profile Completion Strip */}
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-white/10 bg-[#030712]/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#E2E8F0]">
                Peer profile completion
              </span>
              <span className="font-mono-num font-semibold text-[#00D9FF]">
                {completionPct}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0284C7] to-[#00D9FF] transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-[#94A3B8]">
              {(() => {
                const missing: string[] = [];
                if (!user.photoUrl.trim()) missing.push('a profile photo');
                if (user.bio.trim().length < 12) missing.push('a short bio');
                if (user.skillsToLearn.length === 0) missing.push('skills to learn');
                if (user.skillsToShare.length === 0) missing.push('skills to share');
                if (user.availability.trim().length < 3) missing.push('availability');
                if (missing.length === 0) {
                  return 'Your Peer profile is complete and ready for live sessions, masterclasses, and 1-on-1 bookings.';
                }
                return `Next up: add ${missing.join(', ')} so peers can match with you faster.`;
              })()}
            </p>
          </div>
          {completionPct < 100 && (
            <button
              type="button"
              onClick={() => onNavigate('profile-edit')}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/10 px-3.5 text-xs font-semibold text-[#7DD3FC] hover:text-white cursor-pointer"
            >
              <span>Complete profile</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      {/* Main 12-Column Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 8 Columns: Upcoming, Learning Progress, Recommended, Skills, Suggested Peers */}
        <div className="space-y-6 xl:col-span-8">
          {/* Upcoming Sessions (Public + Masterclasses + 1-on-1s) */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Calendar className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Upcoming sessions & bookings
                </h2>
                <span className="font-mono-num text-xs text-[#7DD3FC]">
                  ({totalScheduledCount})
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('private-sessions')}
                  className="text-[#94A3B8] hover:text-[#00D9FF] cursor-pointer"
                >
                  1-on-1s
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                >
                  Browse all →
                </button>
              </div>
            </div>

            {totalScheduledCount === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-white/12 bg-[#030712]/50 p-5 text-center">
                <p className="text-sm font-medium text-[#CBD5E1]">
                  No sessions on your schedule yet.
                </p>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Join a live public circle, book a masterclass, or host a free session to share what you know.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('explore')}
                    className="min-h-[38px] rounded-lg bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                  >
                    Explore sessions
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('host')}
                    className="min-h-[38px] rounded-lg border border-white/15 px-4 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    Host a session
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-white/8">
                {upcomingSessions.map((session) => {
                  const isHost = session.hostPeerId === user.id;
                  const isRequested = requestedSessionIds.includes(session.id);
                  return (
                    <div
                      key={session.id}
                      className="flex flex-col gap-3 py-3.5 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span
                            className={`font-semibold ${
                              isHost
                                ? 'text-[#00D9FF]'
                                : isRequested
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            {isHost
                              ? 'You are hosting'
                              : isRequested
                              ? 'Request sent'
                              : 'Public session'}
                          </span>
                          <span className="text-[#475569]">·</span>
                          <span className="font-mono-num text-[#94A3B8]">
                            {session.dateLabel} at {session.time} ({session.durationMinutes}m)
                          </span>
                          <span className="text-[#475569]">·</span>
                          <span className="font-mono-num text-[#94A3B8]">
                            {session.participantsCount}/{session.maxParticipants} peers
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-sm font-semibold text-white">
                          {session.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          hosted by{' '}
                          <button
                            type="button"
                            onClick={() => onSelectPeer(session.hostPeerId)}
                            className="font-medium text-[#CBD5E1] hover:text-[#00D9FF] cursor-pointer"
                          >
                            {session.hostName}
                          </button>{' '}
                          · {session.topic} · {session.skillLevel}
                        </p>
                      </div>

                      {!isRequested && (
                        <button
                          type="button"
                          onClick={() =>
                            onEnterLiveRoom({
                              roomId: session.id,
                              title: session.title,
                              kind: 'Public Session',
                              topic: session.topic,
                              hostPeerId: session.hostPeerId,
                              hostName: session.hostName,
                              hostPhotoUrl: session.hostPhotoUrl,
                              isCurrentUserHost: isHost,
                              maxParticipants: session.maxParticipants,
                            })
                          }
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-3.5 text-xs font-semibold text-[#E0F2FE] transition-colors hover:bg-[#00D9FF] hover:text-[#030712] cursor-pointer"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Enter live room</span>
                        </button>
                      )}
                    </div>
                  );
                })}

                {activeMasterclassBookings.map((booking) => (
                  <div
                    key={booking.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className="font-semibold text-amber-300">
                          Paid Masterclass
                        </span>
                        <span className="text-[#475569]">·</span>
                        <span className="font-mono-num text-[#94A3B8]">
                          {booking.date} at {booking.time} · ${booking.priceUsd}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-sm font-semibold text-white">
                        {booking.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#94A3B8]">
                        hosted by {booking.hostName} · Seat confirmed
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onEnterLiveRoom({
                          roomId: booking.masterclassId,
                          title: booking.title,
                          kind: 'Paid Masterclass',
                          topic: 'Masterclass',
                          hostPeerId: 'peer-arjun',
                          hostName: booking.hostName,
                          hostPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
                          isCurrentUserHost: false,
                          maxParticipants: 25,
                        })
                      }
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-3.5 text-xs font-semibold text-[#E0F2FE] transition-colors hover:bg-[#00D9FF] hover:text-[#030712] cursor-pointer"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Enter live room</span>
                    </button>
                  </div>
                ))}

                {activePrivateBookings.map((booking) => {
                  const isHost = booking.hostPeerId === user.id;
                  return (
                    <div
                      key={booking.id}
                      className="flex flex-col gap-3 py-3.5 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span
                            className={`font-semibold ${
                              booking.status === 'confirmed'
                                ? 'text-emerald-300'
                                : 'text-amber-300'
                            }`}
                          >
                            1-on-1 ({booking.status})
                          </span>
                          <span className="text-[#475569]">·</span>
                          <span className="font-mono-num text-[#94A3B8]">
                            {booking.date} at {booking.time} ({booking.durationMinutes}m · ${booking.priceUsd})
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-sm font-semibold text-white">
                          {booking.topic}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          {isHost
                            ? `Booked by ${booking.guestName}`
                            : `Peer mentor: ${booking.hostName}`}
                        </p>
                      </div>
                      {booking.status === 'confirmed' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onEnterLiveRoom({
                              roomId: booking.id,
                              title: `1-on-1: ${booking.topic}`,
                              kind: 'Private 1-on-1',
                              topic: booking.topic,
                              hostPeerId: booking.hostPeerId,
                              hostName: booking.hostName,
                              hostPhotoUrl: booking.hostPhotoUrl,
                              isCurrentUserHost: isHost,
                              maxParticipants: 2,
                            })
                          }
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-3.5 text-xs font-semibold text-[#E0F2FE] transition-colors hover:bg-[#00D9FF] hover:text-[#030712] cursor-pointer"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Enter live room</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('private-sessions')}
                          className="min-h-[36px] shrink-0 rounded-lg border border-white/15 px-3 text-xs font-semibold text-[#CBD5E1] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
                        >
                          Review request
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Learning Progress & Personal Notes (Phase 3) */}
          <LearningProgressPanel
            streakDays={streakDays}
            goals={goals}
            completedSessions={completedSessions}
            onAddGoal={onAddGoal}
            onIncrementGoal={onIncrementGoal}
            onUpdateSessionNote={onUpdateSessionNote}
          />

          {/* Recommended Sessions */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Recommended sessions
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
              >
                Open Explore →
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              {recommendedSessions.map((session) => (
                <article
                  key={session.id}
                  className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#030712]/70 p-4 transition-colors hover:border-[#00D9FF]/35"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[#7DD3FC]">{session.topic}</span>
                      <span className="font-mono-num text-[#94A3B8]">{session.priceLabel}</span>
                    </div>
                    <h3 className="mt-2 font-display text-sm font-semibold leading-snug text-white">
                      {session.title}
                    </h3>
                    <div className="mt-2.5 flex items-center gap-2">
                      <PeerAvatar
                        src={session.hostPhotoUrl}
                        name={session.hostName}
                        size="xs"
                      />
                      <button
                        type="button"
                        onClick={() => onSelectPeer(session.hostPeerId)}
                        className="truncate text-xs text-[#94A3B8] hover:text-[#00D9FF] cursor-pointer"
                      >
                        hosted by <span className="text-[#E2E8F0]">{session.hostName}</span>
                      </button>
                    </div>
                    <p className="mt-2.5 text-xs text-[#94A3B8]">
                      {session.dateLabel} · {session.time} · {session.skillLevel} · {session.accessType}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onJoinOrRequestSession(session)}
                    className="mt-4 flex min-h-[38px] w-full items-center justify-center rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-3 text-xs font-semibold text-[#E0F2FE] transition-colors hover:bg-[#00D9FF] hover:text-[#030712] cursor-pointer"
                  >
                    {session.accessType === 'Public' ? 'Join session' : 'Request to join'}
                  </button>
                </article>
              ))}
            </div>
          </section>

          {/* Skills to Learn & Skills to Share */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Skills to learn
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('profile-edit')}
                  className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                >
                  Update
                </button>
              </div>
              {user.skillsToLearn.length === 0 ? (
                <p className="mt-3 text-xs text-[#94A3B8]">
                  No learning goals added yet. Pick skills in your Peer profile to personalize session matches.
                </p>
              ) : (
                <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]">
                  {user.skillsToLearn.join(' · ')}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Skills to share
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('profile-edit')}
                  className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                >
                  Update
                </button>
              </div>
              {user.skillsToShare.length === 0 ? (
                <p className="mt-3 text-xs text-[#94A3B8]">
                  Add skills you can share so fellow peers can invite you to study rooms and exchanges.
                </p>
              ) : (
                <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]">
                  {user.skillsToShare.join(' · ')}
                </p>
              )}
            </div>
          </section>

          {/* Recommended Matching Peers */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Recommended matching peers
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('matching')}
                className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
              >
                View all matches →
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {rankedMatches.map((match) => {
                const peer = match.peer;
                const isConnected = connectedPeerIds.includes(peer.id);
                const isFollowing = followedPeerIds.includes(peer.id);
                return (
                  <div
                    key={peer.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#030712]/65 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <button
                          type="button"
                          onClick={() => onSelectPeer(peer.id)}
                          className="shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF]"
                          aria-label={`View ${peer.name} Peer profile`}
                        >
                          <PeerAvatar src={peer.photoUrl} name={peer.name} size="md" />
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectPeer(peer.id)}
                            className="truncate text-left font-display text-sm font-semibold text-white hover:text-[#00D9FF] cursor-pointer"
                          >
                            {peer.name}
                          </button>
                          <p className="mt-0.5 truncate text-xs text-[#7DD3FC]">
                            Shares: {peer.skillsToShare.slice(0, 2).join(', ')}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
                            Learning: {peer.skillsToLearn.slice(0, 2).join(', ')}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 text-xs font-bold text-[#00D9FF]">
                        {match.score}%
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
                      <button
                        type="button"
                        onClick={() => onToggleConnectPeer(peer.id)}
                        aria-pressed={isConnected}
                        className={`inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                          isConnected
                            ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'bg-[#00D9FF] text-[#030712] hover:bg-[#3CE3FF]'
                        }`}
                      >
                        {isConnected ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isConnected ? 'Connected' : 'Connect'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartChat(peer.id)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-semibold text-[#E2E8F0] hover:border-[#00D9FF]/45 hover:text-white cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                        <span>Chat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFollowPeer(peer.id)}
                        aria-pressed={isFollowing}
                        className="min-h-[34px] rounded-lg border border-white/10 px-2.5 text-xs font-medium text-[#94A3B8] hover:text-white cursor-pointer"
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Project Activity & Community Groups Snapshot */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderKanban className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold text-white">
                    Project activity
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('projects')}
                  className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                >
                  Showcase →
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {projects.slice(0, 3).map((proj) => (
                  <div
                    key={proj.id}
                    className="flex items-center gap-3 rounded-xl border border-white/8 bg-[#030712]/65 p-3"
                  >
                    <img
                      src={proj.coverImage}
                      alt={proj.title}
                      className="h-12 w-16 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">
                        {proj.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#94A3B8]">
                        {proj.creatorName} · {proj.status}
                      </p>
                      <p className="mt-0.5 flex items-center gap-2 font-mono-num text-[11px] text-[#7DD3FC]">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3 w-3" aria-hidden="true" />
                          {proj.likesCount}
                        </span>
                        <span>· {proj.comments.length} comments</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Network className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold text-white">
                    Community groups
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('groups')}
                  className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                >
                  All groups →
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {communityGroups.slice(0, 3).map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => onNavigate('groups')}
                    className="block w-full rounded-xl border border-white/8 bg-[#030712]/65 p-3.5 text-left transition-colors hover:border-[#00D9FF]/35 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#7DD3FC]">
                        {group.category}
                      </span>
                      <span className="font-mono-num text-[#94A3B8]">
                        {group.accessType} · {group.members.length} peers
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs font-semibold text-white">
                      {group.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[#94A3B8]">
                      {group.posts.length} posts · {group.pinnedResources.length} pinned resources
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Reputation & Badges, Recent Messages, Rich Notifications */}
        <div className="space-y-6 xl:col-span-4">
          {/* Reputation & Badges */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Reputation & badges
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('my-profile')}
                className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
              >
                Peer profile →
              </button>
            </div>

            <div className="mt-4 flex items-end justify-between rounded-xl border border-[#00D9FF]/25 bg-[#030712]/75 p-4">
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-[#7DD3FC]">
                  Reputation score
                </span>
                <span className="mt-1 block font-mono-num text-3xl font-bold text-white">
                  {reputationScore}
                  <span className="text-sm font-normal text-[#64748B]">/100</span>
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[11px] text-[#94A3B8]">Followers</span>
                <span className="font-mono-num text-lg font-bold text-[#7DD3FC]">
                  {followersCount}
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5">
                <span className="block text-[11px] text-[#94A3B8]">Sessions hosted</span>
                <span className="mt-1 block font-mono-num text-xl font-bold text-white">
                  {user.sessionsHosted}
                </span>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5">
                <span className="block text-[11px] text-[#94A3B8]">Sessions joined</span>
                <span className="mt-1 block font-mono-num text-xl font-bold text-white">
                  {user.sessionsAttended}
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-white/8 pt-3.5">
              <p className="text-[11px] uppercase tracking-wider text-[#64748B]">
                Earned badges ({earnedBadges.length})
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#7DD3FC]">
                {earnedBadges.length > 0
                  ? earnedBadges.join(' · ')
                  : 'Join or host your first session to unlock badges.'}
              </p>
            </div>
          </section>

          {/* Earnings Overview */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Earnings overview
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('earnings')}
                className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
              >
                Payouts →
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5">
                <span className="block text-[11px] text-[#94A3B8]">Net earned</span>
                <span className="mt-1 block font-mono-num text-xl font-bold text-white">
                  ${earningsSummary.paid.toFixed(0)}
                </span>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5">
                <span className="block text-[11px] text-[#94A3B8]">Pending</span>
                <span className="mt-1 block font-mono-num text-xl font-bold text-[#7DD3FC]">
                  ${earningsSummary.pending.toFixed(0)}
                </span>
              </div>
            </div>
            <p className="mt-3 text-xs text-[#94A3B8]">
              Host paid masterclasses or 1-on-1 peer mentoring to grow your payout balance.
            </p>
          </section>

          {/* Recent Messages */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Recent messages
                </h2>
              </div>
              {unreadMessagesCount > 0 && (
                <span className="font-mono-num text-xs font-semibold text-[#00D9FF]">
                  {unreadMessagesCount} new
                </span>
              )}
            </div>

            <div className="mt-4 space-y-3.5">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <PeerAvatar src={msg.fromPhotoUrl} name={msg.fromName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectPeer(msg.fromPeerId)}
                          className="truncate text-xs font-semibold text-white hover:text-[#00D9FF] cursor-pointer"
                        >
                          {msg.fromName}
                        </button>
                        <span className="font-mono-num shrink-0 text-[11px] text-[#64748B]">
                          {msg.timestamp}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                        {msg.preview}
                      </p>

                      {repliedNotices[msg.id] && (
                        <p className="mt-1.5 text-[11px] text-[#7DD3FC]">
                          {repliedNotices[msg.id]}
                        </p>
                      )}

                      {replyingToId === msg.id ? (
                        <div className="mt-2.5 flex gap-1.5">
                          <input
                            type="text"
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder={`Reply to ${msg.fromName}…`}
                            className="min-h-[34px] flex-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSendReply(msg.id)}
                            aria-label="Send reply"
                            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-[#00D9FF] text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingToId(msg.id);
                            setReplyDraft('');
                          }}
                          className="mt-2 text-[11px] font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                        >
                          Quick reply
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Notifications Preview + Drawer Trigger */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Notifications
                </h2>
                {unreadNotificationsCount > 0 && (
                  <span className="font-mono-num text-xs font-semibold text-[#00D9FF]">
                    ({unreadNotificationsCount})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="text-[11px] font-medium text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                >
                  Open all →
                </button>
              </div>
            </div>

            {richNotifications.length === 0 ? (
              <p className="mt-3 text-xs text-[#94A3B8]">
                You’re all caught up on circle activity.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-white/8">
                {richNotifications.slice(0, 4).map((notif) => (
                  <li
                    key={notif.id}
                    className={`py-2.5 first:pt-0 last:pb-0 text-xs leading-relaxed ${
                      notif.read ? 'text-[#94A3B8]' : 'text-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {notif.title}
                      </span>
                      {!notif.read && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#00D9FF]">
                          New
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 block">{notif.text}</span>
                    <span className="mt-0.5 block font-mono-num text-[11px] text-[#64748B]">
                      {notif.timestamp}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
