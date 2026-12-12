import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Globe,
  MapPin,
  MessageSquare,
  Search,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import type { PeerUserProfile } from '../utils/phase2';
import { rankMatchingPeers, type PeerMatchResult } from '../utils/matching';
import { PeerAvatar } from './PeerAvatar';
import { MatchingIntroOverlay } from './MatchingIntroOverlay';

interface MatchingViewProps {
  currentUser: PeerUserProfile;
  peers: readonly PeerUserProfile[];
  connectedPeerIds: readonly string[];
  followedPeerIds: readonly string[];
  reducedMotion?: boolean;
  onToggleConnectPeer: (peerId: string) => void;
  onToggleFollowPeer: (peerId: string) => void;
  onStartChat: (peerId: string) => void;
  onSelectPeer: (peerId: string) => void;
  onEditProfile: () => void;
}

export function MatchingView({
  currentUser,
  peers,
  connectedPeerIds,
  followedPeerIds,
  reducedMotion,
  onToggleConnectPeer,
  onToggleFollowPeer,
  onStartChat,
  onSelectPeer,
  onEditProfile,
}: MatchingViewProps) {
  const [showIntro, setShowIntro] = useState(true);
  const [query, setQuery] = useState('');
  const [minScore, setMinScore] = useState<number>(0);
  const [modeFilter, setModeFilter] = useState<'all' | 'Online' | 'In-person' | 'Both'>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    peers.forEach((p) => p.languages.forEach((l) => set.add(l)));
    return Array.from(set).sort();
  }, [peers]);

  const rankedMatches: PeerMatchResult[] = useMemo(
    () =>
      rankMatchingPeers(currentUser, peers, {
        query,
        minScore,
        mode: modeFilter,
        language: languageFilter,
      }),
    [currentUser, peers, query, minScore, modeFilter, languageFilter]
  );

  const topMatch = rankedMatches[0] ?? null;
  const peerImages = useMemo(
    () =>
      peers
        .map((p) => p.photoUrl)
        .filter((url): url is string => Boolean(url))
        .map((src) => ({ src })),
    [peers]
  );

  return (
    <div className="space-y-6">
      <MatchingIntroOverlay
        visible={showIntro}
        reducedMotion={reducedMotion}
        images={peerImages}
        onComplete={() => setShowIntro(false)}
      />

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Peer matching engine
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Discover matching peers
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#94A3B8]">
            Matched by reciprocal skills to learn and share, learning goals, availability, languages, and project interests.
          </p>
        </div>

        <button
          type="button"
          onClick={onEditProfile}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#00D9FF]/50 hover:text-white cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
          <span>Update matching preferences</span>
        </button>
      </div>

      {/* Filters Bar */}
      <section
        aria-label="Filter matching peers"
        className="rounded-2xl border border-white/10 bg-[#071022]/85 p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search skills, peers, interests, or timezone…"
              aria-label="Search matching peers"
              className="min-h-[42px] w-full rounded-xl border border-white/12 bg-white/[0.03] pl-10 pr-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              aria-label="Minimum match strength"
              className="min-h-[42px] w-full rounded-xl border border-white/12 bg-[#030712] px-3 text-xs font-medium text-white focus:border-[#00D9FF] focus:outline-none"
            >
              <option value={0}>Any match strength</option>
              <option value={70}>70%+ strong matches</option>
              <option value={80}>80%+ top reciprocal matches</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={modeFilter}
              onChange={(e) =>
                setModeFilter(
                  e.target.value as 'all' | 'Online' | 'In-person' | 'Both'
                )
              }
              aria-label="Learning format"
              className="min-h-[42px] w-full rounded-xl border border-white/12 bg-[#030712] px-3 text-xs font-medium text-white focus:border-[#00D9FF] focus:outline-none"
            >
              <option value="all">All formats</option>
              <option value="Online">Online</option>
              <option value="In-person">In-person</option>
              <option value="Both">Hybrid / Both</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              aria-label="Language"
              className="min-h-[42px] w-full rounded-xl border border-white/12 bg-[#030712] px-3 text-xs font-medium text-white focus:border-[#00D9FF] focus:outline-none"
            >
              <option value="all">All languages</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Top Match Spotlight Summary */}
      {topMatch && !query && minScore === 0 && (
        <section className="rounded-2xl border border-[#00D9FF]/30 bg-gradient-to-br from-[#081A36] via-[#071022] to-[#050C1B] p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <PeerAvatar
                src={topMatch.peer.photoUrl}
                name={topMatch.peer.name}
                size="lg"
              />
              <div className="min-w-0">
                <p className="font-mono-num text-[11px] uppercase tracking-[0.16em] text-[#00D9FF]">
                  Top recommended match · Match strength {topMatch.score}%
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  You match with {topMatch.peer.name}
                </h2>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-[#CBD5E1]">
                  {topMatch.peer.bio ||
                    'Active PeerGroup member open to collaborative learning and skill exchanges.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8]">
                  <span>
                    <strong className="text-white">Shares:</strong>{' '}
                    {topMatch.peer.skillsToShare.length > 0
                      ? topMatch.peer.skillsToShare.join(', ')
                      : 'Open to peer sessions'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-white">Wants to learn:</strong>{' '}
                    {topMatch.peer.skillsToLearn.length > 0
                      ? topMatch.peer.skillsToLearn.join(', ')
                      : 'Exploring new skills'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onToggleConnectPeer(topMatch.peerId)}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  connectedPeerIds.includes(topMatch.peerId)
                    ? 'border border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                    : 'bg-[#00D9FF] text-[#020617] hover:bg-[#3CE3FF]'
                }`}
              >
                {connectedPeerIds.includes(topMatch.peerId) ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {connectedPeerIds.includes(topMatch.peerId) ? 'Connected' : 'Connect'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onStartChat(topMatch.peerId)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                <span>Start chat</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Match Cards Grid */}
      {rankedMatches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#071022]/60 p-10 text-center">
          <p className="font-display text-base font-semibold text-white">
            No peers match these filters right now
          </p>
          <p className="mt-1.5 text-xs text-[#94A3B8]">
            Try broadening your minimum match strength or updating your skills to learn and share.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setMinScore(0);
              setModeFilter('all');
              setLanguageFilter('all');
            }}
            className="mt-4 min-h-[40px] rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#020617] cursor-pointer"
          >
            Reset match filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {rankedMatches.map((match) => {
            const isConnected = connectedPeerIds.includes(match.peerId);
            const isFollowing = followedPeerIds.includes(match.peerId);
            const firstName = match.peer.name.split(' ')[0];
            const learnTarget =
              match.youLearnTheyShare[0] ||
              match.peer.skillsToShare[0] ||
              'Open peer exchange';
            const shareTarget =
              match.theyLearnYouShare[0] ||
              match.peer.skillsToLearn[0] ||
              'Collaborative study';

            return (
              <article
                key={match.peerId}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#071022]/85 p-5 transition-colors hover:border-[#00D9FF]/35"
              >
                <div className="space-y-4">
                  {/* Top Row: Peer Identity + Match Score */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <PeerAvatar
                        src={match.peer.photoUrl}
                        name={match.peer.name}
                        size="md"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectPeer(match.peerId)}
                          className="truncate text-left font-display text-base font-bold text-white hover:text-[#00D9FF] cursor-pointer"
                        >
                          You match with {match.peer.name}
                        </button>
                        <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
                          {match.peer.skillLevel} · {match.peer.modePreference} ·{' '}
                          {match.peer.sessionsHosted} hosted
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono-num text-xl font-bold text-[#00D9FF]">
                        {match.score}%
                      </p>
                      <p className="text-[11px] text-[#7DD3FC]">Match strength</p>
                    </div>
                  </div>

                  {/* Reciprocal Skill Exchange Breakdown */}
                  <div className="grid grid-cols-1 gap-3 border-y border-white/8 py-3.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium text-[#7DD3FC]">
                        You want to learn
                      </p>
                      <p className="text-xs font-semibold text-white">{learnTarget}</p>
                      <p className="text-xs text-[#94A3B8]">
                        {firstName} can share:{' '}
                        <span className="text-[#E2E8F0]">
                          {match.peer.skillsToShare.slice(0, 2).join(', ') || learnTarget}
                        </span>
                      </p>
                    </div>

                    <div className="space-y-1 sm:border-l sm:border-white/8 sm:pl-3.5">
                      <p className="flex items-center gap-1 text-[11px] font-medium text-[#7DD3FC]">
                        <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                        <span>{firstName} wants to learn</span>
                      </p>
                      <p className="text-xs font-semibold text-white">{shareTarget}</p>
                      <p className="text-xs text-[#94A3B8]">
                        You can share:{' '}
                        <span className="text-[#E2E8F0]">
                          {match.theyLearnYouShare.length > 0
                            ? match.theyLearnYouShare.slice(0, 2).join(', ')
                            : currentUser.skillsToShare.slice(0, 2).join(', ') ||
                              'Your peer skills'}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Metadata & Shared Interests (Zero-pill clean text) */}
                  <div className="space-y-2 text-xs text-[#94A3B8]">
                    {match.sharedInterests.length > 0 && (
                      <p>
                        <span className="text-[#CBD5E1]">Shared interests:</span>{' '}
                        {match.sharedInterests.join(' · ')}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                        {match.peer.languages.join(', ')}
                      </span>
                      {match.peer.locationTimezone && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                          {match.peer.locationTimezone}
                        </span>
                      )}
                      {match.peer.availability && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                          {match.peer.availability}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleConnectPeer(match.peerId)}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        isConnected
                          ? 'border border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                          : 'bg-[#00D9FF] text-[#020617] hover:bg-[#3CE3FF]'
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
                      onClick={() => onStartChat(match.peerId)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer whitespace-nowrap"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                      <span>Start chat</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleFollowPeer(match.peerId)}
                      className="min-h-[38px] rounded-xl px-3 text-xs font-medium text-[#94A3B8] hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectPeer(match.peerId)}
                      className="min-h-[38px] rounded-xl border border-white/12 px-3 text-xs font-medium text-[#CBD5E1] hover:border-white/30 hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      Peer profile
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
