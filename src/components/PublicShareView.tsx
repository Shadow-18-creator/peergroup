import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Github,
  GraduationCap,
  Linkedin,
  Loader2,
  MapPin,
  ShieldCheck,
  Star,
  Users,
  Video,
} from 'lucide-react';
import type { PeerCertificate } from '../utils/phase2';
import { CertificatesSection } from './CertificatesSection';
import { PeerGroupLogoMark } from './Navbar';
import { PeerAvatar } from './PeerAvatar';
import {
  buildMeetingInviteUrl,
  copyTextToClipboard,
} from '../utils/shareMeeting';

interface PublicShareViewProps {
  kind: 'peer' | 'masterclass' | 'room';
  targetId: string;
  onBackToLanding: () => void;
  onJoinPeerGroup: () => void;
}

interface PublicPeerData {
  id: string;
  name: string;
  photoUrl: string;
  bio: string;
  skillLevel: string;
  experience: string;
  languages: string[];
  locationTimezone?: string;
  college?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  certificates?: PeerCertificate[];
  verified: boolean;
  sessionsHosted: number;
  sessionsAttended: number;
  skillsToLearn: string[];
  skillsToShare: string[];
  reviews: Array<{
    id: string;
    authorName: string;
    sessionTitle: string;
    rating: number;
    comment: string;
  }>;
  masterclasses: Array<{
    id: string;
    title: string;
    topic: string;
    priceUsd: number;
    date: string;
    time: string;
  }>;
}

interface PublicMasterclassData {
  id: string;
  title: string;
  description: string;
  coverImage: string;
  topic: string;
  skillLevel: string;
  learningOutcomes: string[];
  date: string;
  time: string;
  durationMinutes: number;
  maxSeats: number;
  seatsReserved: number;
  priceUsd: number;
  cancellationPolicy: string;
  hostPeerId: string;
  hostName: string;
  hostPhotoUrl: string;
  hostVerified: boolean;
}

interface PublicRoomData {
  id: string;
  kind: string;
  title: string;
  topic: string;
  description: string;
  date: string;
  time: string;
  durationMinutes: number;
  maxParticipants: number;
  accessType: string;
  hostPeerId: string;
  hostName: string;
  hostPhotoUrl: string;
  hostVerified: boolean;
}

export function PublicShareView({
  kind,
  targetId,
  onBackToLanding,
  onJoinPeerGroup,
}: PublicShareViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [peerData, setPeerData] = useState<PublicPeerData | null>(null);
  const [mcData, setMcData] = useState<PublicMasterclassData | null>(null);
  const [roomData, setRoomData] = useState<PublicRoomData | null>(null);
  const [roomLinkCopied, setRoomLinkCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPeerData(null);
    setMcData(null);
    setRoomData(null);
    const endpoint =
      kind === 'peer'
        ? `/api/public/peers/${encodeURIComponent(targetId)}`
        : kind === 'masterclass'
          ? `/api/public/masterclasses/${encodeURIComponent(targetId)}`
          : `/api/public/rooms/${encodeURIComponent(targetId)}`;

    fetch(endpoint)
      .then(async (res) => {
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Shared page is not publicly available.');
        }
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        if (kind === 'peer') {
          const p = json as PublicPeerData;
          setPeerData(p);
          document.title = `${p.name} — Peer Profile · PeerGroup`;
        } else if (kind === 'masterclass') {
          const m = json as PublicMasterclassData;
          setMcData(m);
          document.title = `${m.title} — Masterclass · PeerGroup`;
        } else {
          const r = json as PublicRoomData;
          setRoomData(r);
          document.title = `${r.title} — Meeting Invite · PeerGroup`;
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load page.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      document.title = 'PeerGroup — Learn together. Grow together.';
    };
  }, [kind, targetId]);

  return (
    <div className="min-h-screen bg-[#030712] text-[#F8FAFC] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2.5 cursor-pointer"
          >
            <PeerGroupLogoMark className="h-7 w-7" />
            <span className="font-display text-lg font-bold text-white">
              PeerGroup
            </span>
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Explore PeerGroup</span>
            </button>
            <button
              type="button"
              onClick={onJoinPeerGroup}
              className="min-h-[40px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
            >
              Join PeerGroup
            </button>
          </div>
        </header>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-[#94A3B8]">
            <Loader2 className="h-5 w-5 animate-spin text-[#00D9FF]" />
            <span>Loading shared page…</span>
          </div>
        )}

        {error && !loading && (
          <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-8 text-center">
            <p className="text-sm font-medium text-rose-200">{error}</p>
            <button
              type="button"
              onClick={onBackToLanding}
              className="mt-4 min-h-[42px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] cursor-pointer"
            >
              Return to PeerGroup
            </button>
          </div>
        )}

        {!loading && peerData && (
          <article className="space-y-6">
            <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#08152D] via-[#071022] to-[#050C1B] p-6 sm:p-8">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <PeerAvatar
                    src={peerData.photoUrl}
                    name={peerData.name}
                    size="xl"
                  />
                  <div>
                    <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
                      Public Peer Profile · {peerData.skillLevel}
                    </p>
                    <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-white sm:text-3xl">
                      <span>{peerData.name}</span>
                      {peerData.verified && (
                        <BadgeCheck
                          className="h-5 w-5 text-[#00D9FF]"
                          aria-label="Verified peer"
                        />
                      )}
                    </h1>
                    <p className="mt-2 max-w-xl text-sm text-[#CBD5E1]">
                      {peerData.bio || 'PeerGroup community member.'}
                    </p>

                    {(peerData.college || peerData.locationTimezone || peerData.linkedinUrl || peerData.githubUrl) && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        {peerData.college && (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[#E2E8F0]">
                            <GraduationCap className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                            <span>{peerData.college}</span>
                          </span>
                        )}
                        {peerData.locationTimezone && (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[#CBD5E1]">
                            <MapPin className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                            <span>{peerData.locationTimezone}</span>
                          </span>
                        )}
                        {peerData.linkedinUrl && (
                          <a
                            href={peerData.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-2.5 py-1 font-medium text-[#7DD3FC] hover:border-[#00D9FF] hover:text-white"
                          >
                            <Linkedin className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>LinkedIn</span>
                            <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
                          </a>
                        )}
                        {peerData.githubUrl && (
                          <a
                            href={peerData.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 font-medium text-[#E2E8F0] hover:border-[#00D9FF]/50 hover:text-white"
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

                <button
                  type="button"
                  onClick={onJoinPeerGroup}
                  className="min-h-[44px] shrink-0 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  Connect on PeerGroup
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-white/10 pt-6 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-[#7DD3FC]">Skills to share</p>
                  <p className="mt-1.5 text-sm text-white">
                    {peerData.skillsToShare.join(' · ') || 'Community learning'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#7DD3FC]">Skills to learn</p>
                  <p className="mt-1.5 text-sm text-white">
                    {peerData.skillsToLearn.join(' · ') || 'Open to exploring'}
                  </p>
                </div>
              </div>
            </section>

            {(peerData.certificates?.length ?? 0) > 0 && (
              <CertificatesSection
                certificates={peerData.certificates ?? []}
                editable={false}
                ownerName={peerData.name}
              />
            )}

            {peerData.reviews.length > 0 && (
              <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 space-y-3">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                  <Star className="h-4 w-4 text-amber-300" />
                  <span>Peer reviews</span>
                </h2>
                {peerData.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-white/8 bg-[#030712]/70 p-4 text-xs"
                  >
                    <p className="font-semibold text-white">
                      {rev.authorName} ·{' '}
                      <span className="text-amber-300">
                        {'★'.repeat(rev.rating)}
                      </span>
                    </p>
                    <p className="mt-1.5 text-[#CBD5E1]">{rev.comment}</p>
                  </div>
                ))}
              </section>
            )}
          </article>
        )}

        {!loading && mcData && (
          <article className="overflow-hidden rounded-2xl border border-white/10 bg-[#071022]/90">
            <img
              src={mcData.coverImage}
              alt={mcData.title}
              referrerPolicy="no-referrer"
              className="h-56 w-full object-cover"
            />
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-mono-num text-xs font-semibold text-[#7DD3FC]">
                    {mcData.topic} · {mcData.skillLevel} · ${mcData.priceUsd}
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
                    {mcData.title}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                    {mcData.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onJoinPeerGroup}
                  className="min-h-[46px] shrink-0 rounded-xl bg-[#00D9FF] px-6 text-sm font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  Reserve seat · ${mcData.priceUsd}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 border-y border-white/10 py-4 text-xs text-[#CBD5E1]">
                <span className="inline-flex items-center gap-2">
                  <PeerAvatar
                    src={mcData.hostPhotoUrl}
                    name={mcData.hostName}
                    size="xs"
                  />
                  <span>
                    hosted by <strong className="text-white">{mcData.hostName}</strong>
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Calendar className="h-3.5 w-3.5 text-[#7DD3FC]" />
                  {mcData.date} at {mcData.time}
                </span>
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Clock className="h-3.5 w-3.5 text-[#7DD3FC]" />
                  {mcData.durationMinutes}m
                </span>
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Users className="h-3.5 w-3.5 text-[#7DD3FC]" />
                  {Math.max(0, mcData.maxSeats - mcData.seatsReserved)} seats left
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-white/8 bg-[#030712]/65 p-4">
                  <h2 className="text-xs font-semibold text-white">
                    What you will learn
                  </h2>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#CBD5E1]">
                    {mcData.learningOutcomes.map((o) => (
                      <li key={o}>· {o}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-white/8 bg-[#030712]/65 p-4">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-[#00D9FF]" />
                    Cancellation & refund policy
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
                    {mcData.cancellationPolicy}
                  </p>
                </div>
              </div>
            </div>
          </article>
        )}

        {!loading && roomData && (
          <article className="rounded-2xl border border-[#00D9FF]/30 bg-gradient-to-br from-[#08152D] via-[#071022] to-[#050C1B] p-6 sm:p-8 space-y-6 shadow-[0_24px_70px_rgba(0,0,0,0.6)]">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#00D9FF]">
                  Live meeting invite · {roomData.kind}
                </p>
                <h1 className="mt-1.5 font-display text-2xl font-bold text-white sm:text-3xl">
                  {roomData.title}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#CBD5E1]">
                  {roomData.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(
                      buildMeetingInviteUrl(roomData.id)
                    );
                    if (ok) {
                      setRoomLinkCopied(true);
                      window.setTimeout(() => setRoomLinkCopied(false), 2000);
                    }
                  }}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-[#E2E8F0] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
                >
                  {roomLinkCopied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                      <span>Link copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onJoinPeerGroup}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#00D9FF] px-6 text-sm font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  <Video className="h-4 w-4" aria-hidden="true" />
                  <span>Join meeting</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 border-t border-white/10 pt-5 text-xs text-[#CBD5E1]">
              <span className="inline-flex items-center gap-2">
                <PeerAvatar
                  src={roomData.hostPhotoUrl}
                  name={roomData.hostName}
                  size="xs"
                />
                <span>
                  hosted by <strong className="text-white">{roomData.hostName}</strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Calendar className="h-3.5 w-3.5 text-[#7DD3FC]" />
                {roomData.date} · {roomData.time}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Clock className="h-3.5 w-3.5 text-[#7DD3FC]" />
                {roomData.durationMinutes}m
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Users className="h-3.5 w-3.5 text-[#7DD3FC]" />
                Up to {roomData.maxParticipants} peers
              </span>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
