import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Flag,
  Globe,
  MapPin,
  Search,
  Share2,
  SlidersHorizontal,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { LiveRoomConfig } from '../services/videoProvider';
import {
  AVAILABLE_LANGUAGES,
  filterSessions,
  type DateFilterValue,
  type PeerSession,
  type SessionFilters,
  type SessionPriceType,
  type SkillLevel,
} from '../utils/phase2';
import { PeerAvatar } from './PeerAvatar';
import {
  buildMeetingInviteUrl,
  copyTextToClipboard,
} from '../utils/shareMeeting';

interface ExploreSessionsProps {
  currentUserId: string;
  sessions: readonly PeerSession[];
  joinedSessionIds: readonly string[];
  requestedSessionIds: readonly string[];
  onJoinOrRequest: (session: PeerSession) => void;
  onEnterLiveRoom: (room: LiveRoomConfig) => void;
  onReportSession: (session: PeerSession) => void;
  onSelectPeer: (peerId: string) => void;
  onHostNewSession: () => void;
}

const DEFAULT_FILTERS: SessionFilters = {
  query: '',
  priceType: 'all',
  skillLevel: 'all',
  language: 'all',
  dateBucket: 'all',
};

export function ExploreSessions({
  currentUserId,
  sessions,
  joinedSessionIds,
  requestedSessionIds,
  onJoinOrRequest,
  onEnterLiveRoom,
  onReportSession,
  onSelectPeer,
  onHostNewSession,
}: ExploreSessionsProps) {
  const [filters, setFilters] = useState<SessionFilters>(DEFAULT_FILTERS);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [copiedSessionId, setCopiedSessionId] = useState<string | null>(null);

  const handleShareSession = async (sessionId: string) => {
    const ok = await copyTextToClipboard(buildMeetingInviteUrl(sessionId));
    if (ok) {
      setCopiedSessionId(sessionId);
      window.setTimeout(() => {
        setCopiedSessionId((prev) => (prev === sessionId ? null : prev));
      }, 2000);
    }
  };

  const filteredSessions = useMemo(
    () => filterSessions(sessions, filters),
    [sessions, filters]
  );

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  useEffect(() => {
    if (!selectedSessionId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedSessionId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSessionId]);

  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.priceType !== 'all' ||
    filters.skillLevel !== 'all' ||
    filters.language !== 'all' ||
    filters.dateBucket !== 'all';

  const getSessionStatus = (session: PeerSession) => {
    if (session.hostPeerId === currentUserId) return 'hosting' as const;
    if (joinedSessionIds.includes(session.id)) return 'joined' as const;
    if (requestedSessionIds.includes(session.id)) return 'requested' as const;
    return 'open' as const;
  };

  const launchLiveRoom = (session: PeerSession) => {
    setSelectedSessionId(null);
    onEnterLiveRoom({
      roomId: session.id,
      title: session.title,
      kind: 'Public Session',
      topic: session.topic,
      hostPeerId: session.hostPeerId,
      hostName: session.hostName,
      hostPhotoUrl: session.hostPhotoUrl,
      isCurrentUserHost: session.hostPeerId === currentUserId,
      maxParticipants: session.maxParticipants,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Live & upcoming circles
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Explore sessions
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Discover public circles and approval-based rooms hosted by peers around the world.
          </p>
        </div>

        <button
          type="button"
          onClick={onHostNewSession}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-xl border border-[#00D9FF]/45 bg-[#00D9FF]/10 px-4 text-xs font-semibold text-white transition-colors hover:bg-[#00D9FF] hover:text-[#030712] cursor-pointer"
        >
          Host a free session
        </button>
      </div>

      {/* Search & Filter Bar */}
      <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Search input */}
          <div className="relative lg:col-span-4">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.query}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, query: e.target.value }))
              }
              aria-label="Search sessions by skill, topic, or host"
              placeholder="Search by skill, topic, or host…"
              className="block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] pl-10 pr-3 py-2 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
            />
          </div>

          {/* Free / Paid filter */}
          <div className="lg:col-span-2">
            <label htmlFor="filter-price" className="sr-only">
              Price filter
            </label>
            <select
              id="filter-price"
              value={filters.priceType}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  priceType: e.target.value as 'all' | SessionPriceType,
                }))
              }
              className="block min-h-[42px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-xs font-medium text-[#E2E8F0] focus:border-[#00D9FF] focus:outline-none"
            >
              <option value="all">Free & Paid</option>
              <option value="Free">Free sessions</option>
              <option value="Paid">Paid sessions</option>
            </select>
          </div>

          {/* Skill level filter */}
          <div className="lg:col-span-2">
            <label htmlFor="filter-level" className="sr-only">
              Skill level filter
            </label>
            <select
              id="filter-level"
              value={filters.skillLevel}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  skillLevel: e.target.value as 'all' | SkillLevel,
                }))
              }
              className="block min-h-[42px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-xs font-medium text-[#E2E8F0] focus:border-[#00D9FF] focus:outline-none"
            >
              <option value="all">All levels</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>

          {/* Language filter */}
          <div className="lg:col-span-2">
            <label htmlFor="filter-language" className="sr-only">
              Language filter
            </label>
            <select
              id="filter-language"
              value={filters.language}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, language: e.target.value }))
              }
              className="block min-h-[42px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-xs font-medium text-[#E2E8F0] focus:border-[#00D9FF] focus:outline-none"
            >
              <option value="all">All languages</option>
              {AVAILABLE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          {/* Date filter */}
          <div className="lg:col-span-2">
            <label htmlFor="filter-date" className="sr-only">
              Date filter
            </label>
            <select
              id="filter-date"
              value={filters.dateBucket}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  dateBucket: e.target.value as DateFilterValue,
                }))
              }
              className="block min-h-[42px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-xs font-medium text-[#E2E8F0] focus:border-[#00D9FF] focus:outline-none"
            >
              <option value="all">Any date</option>
              <option value="today">Today</option>
              <option value="week">This week</option>
              <option value="upcoming">Upcoming</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
            <span>
              Showing <strong className="font-mono-num text-white">{filteredSessions.length}</strong> of{' '}
              <strong className="font-mono-num text-white">{sessions.length}</strong> sessions
            </span>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* Session Cards Grid */}
      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#071022]/60 p-10 text-center">
          <p className="font-display text-base font-semibold text-white">
            No sessions match your current filters.
          </p>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            Try broadening your search or start a free session on this topic yourself.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="min-h-[40px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
            >
              Reset filters
            </button>
            <button
              type="button"
              onClick={onHostNewSession}
              className="min-h-[40px] rounded-xl border border-white/15 px-5 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer"
            >
              Host a free session
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredSessions.map((session) => {
            const status = getSessionStatus(session);
            return (
              <article
                key={session.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#071022]/85 p-5 transition-colors hover:border-[#00D9FF]/35"
              >
                <div>
                  {/* Metadata row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {session.isLiveNow && (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#00D9FF]">
                          <span
                            className="h-2 w-2 rounded-full bg-[#00D9FF] shadow-[0_0_8px_#00D9FF]"
                            aria-hidden="true"
                          />
                          LIVE
                        </span>
                      )}
                      <span className="font-medium text-[#7DD3FC]">{session.topic}</span>
                      <span className="text-[#475569]">·</span>
                      <span className="text-[#94A3B8]">{session.skillLevel}</span>
                    </div>
                    <span
                      className={`font-mono-num text-xs font-semibold ${
                        session.priceType === 'Paid' ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {session.priceLabel}
                    </span>
                  </div>

                  <h2 className="mt-3 font-display text-lg font-bold leading-snug text-white">
                    {session.title}
                  </h2>

                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#94A3B8]">
                    {session.description}
                  </p>

                  {/* Host peer row */}
                  <div className="mt-4 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectPeer(session.hostPeerId)}
                      aria-label={`View ${session.hostName} Peer profile`}
                      className="shrink-0 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF]"
                    >
                      <PeerAvatar
                        src={session.hostPhotoUrl}
                        name={session.hostName}
                        size="sm"
                      />
                    </button>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectPeer(session.hostPeerId)}
                        className="truncate text-left text-xs text-[#94A3B8] hover:text-[#00D9FF] cursor-pointer"
                      >
                        hosted by{' '}
                        <span className="font-semibold text-[#F8FAFC]">
                          {session.hostName}
                        </span>
                      </button>
                      <p className="text-[11px] text-[#64748B]">
                        {session.accessType} · {session.language}
                      </p>
                    </div>
                  </div>

                  {/* Schedule & mode details */}
                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/8 pt-3.5 text-xs text-[#94A3B8]">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      <span className="font-mono-num truncate">
                        {session.dateLabel} · {session.time}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      <span className="font-mono-num">{session.durationMinutes} min</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {session.mode === 'Online' ? (
                        <Video className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      )}
                      <span className="truncate">{session.mode}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      <span className="font-mono-num">
                        {session.participantsCount}/{session.maxParticipants} peers
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card actions */}
                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedSessionId(session.id)}
                    className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/[0.03] px-3 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-white/30 hover:text-white cursor-pointer"
                  >
                    Details
                  </button>

                  {status === 'hosting' || status === 'joined' ? (
                    <button
                      type="button"
                      onClick={() => launchLiveRoom(session)}
                      className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] transition-colors hover:bg-[#3CE3FF] cursor-pointer"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Enter live room</span>
                    </button>
                  ) : status === 'requested' ? (
                    <button
                      type="button"
                      onClick={() => onJoinOrRequest(session)}
                      className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Requested</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onJoinOrRequest(session)}
                      className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] transition-colors hover:bg-[#3CE3FF] cursor-pointer"
                    >
                      {session.accessType === 'Public'
                        ? 'Join session'
                        : 'Request to join'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleShareSession(session.id)}
                    aria-label={`Copy invite link for ${session.title}`}
                    title="Copy meeting invite link"
                    className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.03] text-[#7DD3FC] transition-colors hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
                  >
                    {copiedSessionId === session.id ? (
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Session Details Modal */}
      {selectedSession && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-detail-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => setSelectedSessionId(null)}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#071022] p-6 sm:p-7 shadow-[0_32px_90px_rgba(0,0,0,0.8)]">
            <button
              type="button"
              onClick={() => setSelectedSessionId(null)}
              aria-label="Close session details"
              className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <p className="text-xs font-semibold text-[#7DD3FC]">
              {selectedSession.topic} · {selectedSession.skillLevel} ·{' '}
              {selectedSession.accessType} · {selectedSession.priceLabel}
            </p>
            <h2
              id="session-detail-title"
              className="mt-2 pr-8 font-display text-2xl font-bold tracking-tight text-white"
            >
              {selectedSession.title}
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
              {selectedSession.description}
            </p>

            {/* Host Peer Card */}
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#030712]/70 p-4">
              <div className="flex items-center gap-3">
                <PeerAvatar
                  src={selectedSession.hostPhotoUrl}
                  name={selectedSession.hostName}
                  size="md"
                />
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-[#64748B]">
                    Session host
                  </span>
                  <span className="font-display text-sm font-semibold text-white">
                    {selectedSession.hostName}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const hostId = selectedSession.hostPeerId;
                  setSelectedSessionId(null);
                  onSelectPeer(hostId);
                }}
                className="min-h-[38px] rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-[#7DD3FC] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
              >
                View Peer profile
              </button>
            </div>

            {/* Session Info Grid */}
            <dl className="mt-5 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-white/8 bg-[#030712]/55 p-3">
                <dt className="text-[#64748B]">Date & time</dt>
                <dd className="mt-1 font-mono-num font-semibold text-white">
                  {selectedSession.dateLabel} ({selectedSession.date}) · {selectedSession.time}
                </dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#030712]/55 p-3">
                <dt className="text-[#64748B]">Duration</dt>
                <dd className="mt-1 font-mono-num font-semibold text-white">
                  {selectedSession.durationMinutes} minutes
                </dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#030712]/55 p-3">
                <dt className="flex items-center gap-1 text-[#64748B]">
                  <Globe className="h-3 w-3" aria-hidden="true" /> Language
                </dt>
                <dd className="mt-1 font-semibold text-white">
                  {selectedSession.language}
                </dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#030712]/55 p-3">
                <dt className="text-[#64748B]">Participants</dt>
                <dd className="mt-1 font-mono-num font-semibold text-white">
                  {selectedSession.participantsCount} / {selectedSession.maxParticipants} peers
                </dd>
              </div>
              <div className="col-span-2 rounded-xl border border-white/8 bg-[#030712]/55 p-3">
                <dt className="text-[#64748B]">Format & room</dt>
                <dd className="mt-1 font-semibold text-white">
                  {selectedSession.mode} · {selectedSession.locationDetail}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              {getSessionStatus(selectedSession) !== 'hosting' ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedSession;
                    setSelectedSessionId(null);
                    onReportSession(target);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-[#94A3B8] hover:border-rose-400/40 hover:text-rose-200 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Report session</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {getSessionStatus(selectedSession) !== 'hosting' && (
                  <button
                    type="button"
                    onClick={() => onJoinOrRequest(selectedSession)}
                    className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] hover:border-white/30 hover:text-white cursor-pointer"
                  >
                    {getSessionStatus(selectedSession) === 'joined'
                      ? 'Leave session'
                      : getSessionStatus(selectedSession) === 'requested'
                      ? 'Cancel request'
                      : selectedSession.accessType === 'Public'
                      ? 'Join session'
                      : 'Request to join'}
                  </button>
                )}

                {(getSessionStatus(selectedSession) === 'hosting' ||
                  getSessionStatus(selectedSession) === 'joined') && (
                  <button
                    type="button"
                    onClick={() => launchLiveRoom(selectedSession)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Enter live room</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
