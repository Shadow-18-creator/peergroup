import { useState } from 'react';
import {
  ArrowLeft,
  Award,
  Ban,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Flag,
  FolderKanban,
  Github,
  Globe,
  GraduationCap,
  Heart,
  Link2,
  Linkedin,
  Mail,
  MapPin,
  MessageSquare,
  Settings,
  Star,
  UserPlus,
  Users,
  Video,
  VolumeX,
} from 'lucide-react';
import type { LiveRoomConfig } from '../services/videoProvider';
import type { PeerProject } from '../utils/matching';
import type { PeerSession, PeerUserProfile, PeerCertificate } from '../utils/phase2';
import type { PeerBadgeName, PeerReview } from '../utils/phase3';
import { CertificatesSection } from './CertificatesSection';
import { PeerAvatar } from './PeerAvatar';

interface PeerProfileViewProps {
  peer: PeerUserProfile;
  isOwnProfile: boolean;
  reputationScore: number;
  earnedBadges: readonly PeerBadgeName[];
  followersCount: number;
  reviews: readonly PeerReview[];
  hostedSessions: readonly PeerSession[];
  projects?: readonly PeerProject[];
  isFollowing: boolean;
  isConnected: boolean;
  isBlocked?: boolean;
  isMuted?: boolean;
  joinedSessionIds: readonly string[];
  requestedSessionIds: readonly string[];
  onBack?: () => void;
  onEditOwnProfile?: () => void;
  onUpdateCertificates?: (next: PeerCertificate[]) => Promise<void> | void;
  onOpenAccountSettings?: () => void;
  onOpenProjects?: () => void;
  onMessagePeer?: (peerId: string) => void;
  onHostSession?: () => void;
  onToggleFollow: (peerId: string) => void;
  onToggleConnect: (peerId: string) => void;
  onJoinOrRequestSession: (session: PeerSession) => void;
  onEnterLiveRoom?: (room: LiveRoomConfig) => void;
  onReportPeer?: (peer: PeerUserProfile) => void;
  onBlockPeer?: (peer: PeerUserProfile) => void;
  onMutePeer?: (peer: PeerUserProfile) => void;
}

export function PeerProfileView({
  peer,
  isOwnProfile,
  reputationScore,
  earnedBadges,
  followersCount,
  reviews,
  hostedSessions,
  projects = [],
  isFollowing,
  isConnected,
  isBlocked = false,
  isMuted = false,
  joinedSessionIds,
  requestedSessionIds,
  onBack,
  onEditOwnProfile,
  onUpdateCertificates,
  onOpenAccountSettings,
  onOpenProjects,
  onMessagePeer,
  onHostSession,
  onToggleFollow,
  onToggleConnect,
  onJoinOrRequestSession,
  onEnterLiveRoom,
  onReportPeer,
  onBlockPeer,
  onMutePeer,
}: PeerProfileViewProps) {
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/?peer=${encodeURIComponent(peer.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2200);
    } catch {
      setCopiedShareLink(true);
    }
  };

  const avgRating =
    reviews.length > 0
      ? (
          reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
        ).toFixed(1)
      : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>
      )}

      {/* Safety status notice if blocked or muted */}
      {!isOwnProfile && (isBlocked || isMuted) && (
        <div
          role="status"
          className="rounded-xl border border-amber-400/35 bg-amber-500/12 px-4 py-3 text-xs text-amber-100"
        >
          {isBlocked
            ? `You have blocked ${peer.name}. Their community posts and direct invitations are hidden from your feed.`
            : `You have muted ${peer.name}. Their community posts are currently hidden from your feed.`}
        </div>
      )}

      {/* Profile Header Card */}
      <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#08152D] via-[#071022] to-[#050C1B] p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <PeerAvatar src={peer.photoUrl} name={peer.name} size="xl" />
            <div>
              <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
                Peer profile · {peer.skillLevel}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {peer.name}
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#CBD5E1]">
                {peer.bio || 'Flexible PeerGroup member ready to learn and share skills.'}
              </p>

              {(peer.college || peer.locationTimezone || peer.linkedinUrl || peer.githubUrl) && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  {peer.college && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[#E2E8F0]">
                      <GraduationCap className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                      <span>{peer.college}</span>
                    </span>
                  )}
                  {peer.locationTimezone && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[#CBD5E1]">
                      <MapPin className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      <span>{peer.locationTimezone}</span>
                    </span>
                  )}
                  {peer.linkedinUrl && (
                    <a
                      href={peer.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-2.5 py-1 font-medium text-[#7DD3FC] transition-colors hover:border-[#00D9FF] hover:text-white"
                    >
                      <Linkedin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>LinkedIn</span>
                      <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
                    </a>
                  )}
                  {peer.githubUrl && (
                    <a
                      href={peer.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 font-medium text-[#E2E8F0] transition-colors hover:border-[#00D9FF]/50 hover:text-white"
                    >
                      <Github className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      <span>GitHub</span>
                      <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs font-semibold text-[#CBD5E1] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
              <span>{copiedShareLink ? 'Link copied!' : 'Share profile'}</span>
            </button>

            {isOwnProfile ? (
              <>
                <button
                  type="button"
                  onClick={onEditOwnProfile}
                  className="min-h-[42px] rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  Edit Peer profile
                </button>
                {onOpenAccountSettings && (
                  <button
                    type="button"
                    onClick={onOpenAccountSettings}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Privacy & account</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onHostSession}
                  className="min-h-[42px] rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer"
                >
                  Host a session
                </button>
              </>
            ) : (
              <>
                {onMessagePeer && (
                  <button
                    type="button"
                    onClick={() => onMessagePeer(peer.id)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#00D9FF]/45 bg-[#00D9FF]/12 px-4 text-xs font-semibold text-[#7DD3FC] hover:bg-[#00D9FF]/20 hover:text-white cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Message</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleConnect(peer.id)}
                  aria-pressed={isConnected}
                  className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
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
                  onClick={() => onToggleFollow(peer.id)}
                  aria-pressed={isFollowing}
                  className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
                    isFollowing
                      ? 'border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                      : 'border-white/15 bg-white/[0.04] text-white hover:border-white/30'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isFollowing ? 'Following' : 'Follow'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Key Stats Strip */}
        <div className="mt-7 grid grid-cols-2 gap-3 border-t border-white/10 pt-6 sm:grid-cols-4">
          <div className="rounded-xl border border-[#00D9FF]/25 bg-[#030712]/70 p-3.5">
            <span className="block text-[11px] text-[#7DD3FC]">Reputation score</span>
            <span className="mt-1 block font-mono-num text-xl font-bold text-white">
              {reputationScore}
              <span className="text-xs font-normal text-[#64748B]">/100</span>
            </span>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#030712]/60 p-3.5">
            <span className="block text-[11px] text-[#94A3B8]">Sessions hosted</span>
            <span className="mt-1 block font-mono-num text-xl font-bold text-white">
              {peer.sessionsHosted}
            </span>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#030712]/60 p-3.5">
            <span className="block text-[11px] text-[#94A3B8]">Sessions joined</span>
            <span className="mt-1 block font-mono-num text-xl font-bold text-white">
              {peer.sessionsAttended}
            </span>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#030712]/60 p-3.5">
            <span className="block text-[11px] text-[#94A3B8]">Followers</span>
            <span className="mt-1 block font-mono-num text-xl font-bold text-white">
              {followersCount}
            </span>
          </div>
        </div>

        {/* Safety & Moderation Controls for other peers */}
        {!isOwnProfile && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-white/8 pt-4">
            {onMutePeer && (
              <button
                type="button"
                onClick={() => onMutePeer(peer)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-[#94A3B8] hover:border-white/25 hover:text-white cursor-pointer"
              >
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isMuted ? 'Muted' : 'Mute peer'}</span>
              </button>
            )}
            {onBlockPeer && (
              <button
                type="button"
                onClick={() => onBlockPeer(peer)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-[#94A3B8] hover:border-amber-400/40 hover:text-amber-200 cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isBlocked ? 'Blocked' : 'Block peer'}</span>
              </button>
            )}
            {onReportPeer && (
              <button
                type="button"
                onClick={() => onReportPeer(peer)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-[#94A3B8] hover:border-rose-400/40 hover:text-rose-200 cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Report peer</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Community-Scoped Credits (Followers remain universal) */}
      {(peer.communityCredits?.length ?? 0) > 0 && (
        <section className="rounded-2xl border border-[#00D9FF]/25 bg-[#071022]/85 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Community Contributions
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Verified credits earned inside specific communities (followers remain universal).
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {peer.communityCredits!.map((c) => (
              <div
                key={c.groupId}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{c.groupName}</p>
                  <span className="rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/10 px-2.5 py-0.5 font-mono-num text-xs font-bold text-[#00D9FF]">
                    {c.totalPoints} pts
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 font-mono-num text-[11px] text-[#94A3B8]">
                  <span>Leadership: {c.leadership}</span>
                  <span>Technical: {c.technical}</span>
                  <span>Teaching: {c.teaching}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Skills, Experience, Availability, Ratings & Badges */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Skills to share
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#E2E8F0]">
              {peer.skillsToShare.length > 0
                ? peer.skillsToShare.join(' · ')
                : 'No skills listed yet.'}
            </p>
          </div>

          <div className="border-t border-white/8 pt-4">
            <h2 className="font-display text-base font-semibold text-white">
              Skills to learn
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#E2E8F0]">
              {peer.skillsToLearn.length > 0
                ? peer.skillsToLearn.join(' · ')
                : 'Exploring new circles.'}
            </p>
          </div>

          <div className="border-t border-white/8 pt-4">
            <h2 className="font-display text-base font-semibold text-white">
              Experience
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
              {peer.experience}
            </p>
          </div>

          {peer.interests && peer.interests.length > 0 && (
            <div className="border-t border-white/8 pt-4">
              <h2 className="font-display text-base font-semibold text-white">
                Interests & project focus
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                {[...peer.interests, ...(peer.projectInterests ?? [])].join(' · ')}
              </p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 space-y-5">
          <div className="space-y-3 text-sm">
            <h2 className="font-display text-base font-semibold text-white">
              Availability & logistics
            </h2>
            <div className="flex items-start gap-2.5 text-[#CBD5E1]">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
              <span>{peer.availability || 'Flexible schedule — message to coordinate'}</span>
            </div>
            {peer.college && (
              <div className="flex items-start gap-2.5 text-[#CBD5E1]">
                <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
                <span>College: {peer.college}</span>
              </div>
            )}
            {peer.locationTimezone && (
              <div className="flex items-start gap-2.5 text-[#CBD5E1]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
                <span>Location: {peer.locationTimezone}</span>
              </div>
            )}
            <div className="flex items-start gap-2.5 text-[#CBD5E1]">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
              <span>Languages: {peer.languages.join(' · ')}</span>
            </div>
            <div className="flex items-start gap-2.5 text-[#CBD5E1]">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
              <span>Session mode: {peer.modePreference}</span>
            </div>
            {isOwnProfile && (!peer.college || !peer.linkedinUrl || !peer.githubUrl) && onEditOwnProfile && (
              <button
                type="button"
                onClick={onEditOwnProfile}
                className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-[#00D9FF] hover:text-[#7DD3FC] cursor-pointer"
              >
                <span>+ Add college, location, LinkedIn & GitHub links</span>
              </button>
            )}
            {peer.learningPreferences && (
              <p className="pt-1 text-xs leading-relaxed text-[#94A3B8]">
                Preferred style: {peer.learningPreferences}
              </p>
            )}
          </div>

          <div className="border-t border-white/8 pt-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Award className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
              <span>Earned badges</span>
            </div>
            <p className="text-xs leading-relaxed text-[#7DD3FC]">
              {earnedBadges.length > 0
                ? earnedBadges.join(' · ')
                : peer.badges.join(' · ')}
            </p>
          </div>
        </section>
      </div>

      {/* Certificates & Credentials */}
      {(isOwnProfile || (peer.certificates?.length ?? 0) > 0) && (
        <CertificatesSection
          certificates={peer.certificates ?? []}
          editable={isOwnProfile && Boolean(onUpdateCertificates)}
          ownerName={peer.name}
          onUpdate={onUpdateCertificates}
        />
      )}

      {/* Peer Projects Showcase */}
      <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-white">
              Projects built by {peer.name}
            </h2>
          </div>
          {onOpenProjects && (
            <button
              type="button"
              onClick={onOpenProjects}
              className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
            >
              Open Project Showcase →
            </button>
          )}
        </div>

        {projects.length === 0 ? (
          <p className="mt-3 text-sm text-[#94A3B8]">
            {isOwnProfile
              ? 'No projects published yet. Share what you are building in the Project Showcase to collect peer feedback.'
              : 'No public projects published by this peer yet.'}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {projects.map((project) => (
              <article
                key={project.id}
                className="overflow-hidden rounded-xl border border-white/10 bg-[#030712]/70"
              >
                <div className="aspect-video w-full overflow-hidden bg-[#020617]">
                  <img
                    src={project.coverImage}
                    alt={`${project.title} preview`}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#7DD3FC]">
                    <span className="font-semibold uppercase tracking-[0.12em]">
                      {project.status}
                    </span>
                    <span className="inline-flex items-center gap-2 font-mono-num text-[#94A3B8]">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3 w-3 text-[#00D9FF]" aria-hidden="true" />
                        {project.likesCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3 w-3 text-[#7DD3FC]" aria-hidden="true" />
                        {project.comments.length}
                      </span>
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-sm font-semibold text-white">
                    {project.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#94A3B8]">
                    {project.description}
                  </p>
                  <p className="mt-2 text-[11px] text-[#CBD5E1]">
                    {project.skillsUsed.slice(0, 3).join(' · ')}
                  </p>
                  {(project.githubUrl || project.liveDemoUrl) && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/8 pt-2.5 text-[11px] font-medium text-[#7DD3FC]">
                      {project.githubUrl && (
                        <a
                          href={project.githubUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <span>GitHub</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                      {project.liveDemoUrl && (
                        <a
                          href={project.liveDemoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <span>Live demo</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Peer Ratings & Written Reviews */}
      <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-white">
              Peer ratings & written reviews
            </h2>
          </div>
          {avgRating && (
            <span className="font-mono-num text-xs font-semibold text-amber-300">
              {avgRating} ★ ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
            </span>
          )}
        </div>

        {reviews.length === 0 ? (
          <p className="mt-3 text-xs text-[#94A3B8]">
            {peer.ratingPlaceholder} Complete a live session to leave or receive written peer feedback.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {reviews.map((review) => (
              <div
                key={review.id}
                className="rounded-xl border border-white/8 bg-[#030712]/65 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">
                    {review.authorName}{' '}
                    <span className="font-normal text-[#64748B]">
                      · {review.sessionTitle}
                    </span>
                  </span>
                  <span className="font-mono-num text-amber-300">
                    {'★'.repeat(review.rating)}
                    {'☆'.repeat(Math.max(0, 5 - review.rating))} · {review.createdAt}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                  {review.comment}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sessions Hosted by this Peer */}
      <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
        <h2 className="font-display text-base font-semibold text-white">
          Sessions hosted by {peer.name}
        </h2>

        {hostedSessions.length === 0 ? (
          <p className="mt-3 text-sm text-[#94A3B8]">
            No upcoming public sessions listed right now.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-white/8">
            {hostedSessions.map((session) => {
              const isJoined = joinedSessionIds.includes(session.id);
              const isRequested = requestedSessionIds.includes(session.id);
              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-xs text-[#7DD3FC]">
                      {session.topic} · {session.skillLevel} · {session.dateLabel} at{' '}
                      {session.time} · {session.priceLabel}
                    </p>
                    <h3 className="mt-1 font-display text-sm font-semibold text-white">
                      {session.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#94A3B8]">
                      {session.mode} · {session.accessType} · {session.language}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {(isOwnProfile || isJoined) && onEnterLiveRoom && (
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
                            isCurrentUserHost: isOwnProfile,
                            maxParticipants: session.maxParticipants,
                          })
                        }
                        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                      >
                        <Video className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Enter live room</span>
                      </button>
                    )}

                    {!isOwnProfile && !isJoined && (
                      <button
                        type="button"
                        onClick={() => onJoinOrRequestSession(session)}
                        className={`min-h-[38px] shrink-0 rounded-xl px-4 text-xs font-semibold cursor-pointer ${
                          isRequested
                            ? 'border border-amber-400/40 bg-amber-500/15 text-amber-200'
                            : 'bg-[#00D9FF] text-[#030712] hover:bg-[#3CE3FF]'
                        }`}
                      >
                        {isRequested
                          ? 'Requested'
                          : session.accessType === 'Public'
                          ? 'Join session'
                          : 'Request to join'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
