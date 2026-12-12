import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Link2,
  Loader2,
  PlusCircle,
  ShieldCheck,
  Star,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { PlanTierId } from '../services/paymentProvider';
import type { LiveRoomConfig } from '../services/videoProvider';
import { apiRequest, uploadMediaFile } from '../services/apiClient';
import type { PeerUserProfile, SkillLevel } from '../utils/phase2';
import {
  COVER_DESIGN_CRAFT,
  COVER_REACT_SYSTEMS,
  validateMasterclassForm,
  type MasterclassBooking,
  type MasterclassFormInput,
  type MasterclassItem,
} from '../utils/phase3';
import { PeerAvatar } from './PeerAvatar';

interface MasterclassesViewProps {
  user: PeerUserProfile;
  planTier: PlanTierId;
  masterclasses: readonly MasterclassItem[];
  bookings: readonly MasterclassBooking[];
  onRefreshWorkspace: () => Promise<void>;
  onSelectPeer: (peerId: string) => void;
  onEnterLiveRoom: (room: LiveRoomConfig) => void;
}

const INITIAL_MC_FORM: MasterclassFormInput = {
  title: '',
  description: '',
  coverImage: COVER_REACT_SYSTEMS,
  topic: '',
  skillLevel: 'Intermediate',
  learningOutcomesText: '',
  date: '2026-12-26',
  time: '14:00',
  durationMinutes: 90,
  maxSeats: 25,
  priceUsd: 35,
  resourcesText: 'Workshop starter repo\nSummary notes PDF',
  cancellationPolicy:
    'Full 100% refund up to 24 hours before session start; 50% refund inside 24 hours.',
};

export function MasterclassesView({
  user,
  masterclasses,
  bookings,
  onRefreshWorkspace,
  onSelectPeer,
  onEnterLiveRoom,
}: MasterclassesViewProps) {
  const [tab, setTab] = useState<'browse' | 'upcoming' | 'create'>('browse');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkoutItem, setCheckoutItem] = useState<MasterclassItem | null>(null);
  const [paying, setPaying] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<{
    item: MasterclassItem;
    receiptNumber: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create form state
  const [form, setForm] = useState<MasterclassFormInput>(INITIAL_MC_FORM);
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof MasterclassFormInput, string>>
  >({});
  const [creating, setCreating] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingResource, setUploadingResource] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<string | null>(null);
  const [cancelBanner, setCancelBanner] = useState<string | null>(null);

  const selectedMasterclass =
    masterclasses.find((m) => m.id === selectedId) ?? null;

  const activeBookings = bookings.filter((b) => b.status === 'confirmed');
  const isBooked = (mcId: string) =>
    activeBookings.some((b) => b.masterclassId === mcId);

  const handleCopyShareLink = async (mcId: string) => {
    const url = `${window.location.origin}/?masterclass=${encodeURIComponent(mcId)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Ignore clipboard permission denials in headless mode
    }
    setCopiedId(mcId);
    window.setTimeout(() => setCopiedId(null), 2200);
  };

  const handleConfirmPayment = async () => {
    if (!checkoutItem) return;
    setPaying(true);
    setCheckoutError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        receiptNumber: string;
        checkoutUrl?: string;
      }>(`/api/masterclasses/${encodeURIComponent(checkoutItem.id)}/book`, {
        method: 'POST',
      });

      await onRefreshWorkspace();

      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }

      setConfirmedBooking({
        item: checkoutItem,
        receiptNumber: res.receiptNumber,
      });
      setCheckoutItem(null);
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Checkout could not be completed.'
      );
    } finally {
      setPaying(false);
    }
  };

  const handleCancelBookedSeat = async (booking: MasterclassBooking) => {
    try {
      const res = await apiRequest<{
        ok: boolean;
        refundedUsd: number;
        refundId: string;
        note: string;
      }>(`/api/masterclasses/bookings/${encodeURIComponent(booking.id)}/cancel`, {
        method: 'POST',
      });
      await onRefreshWorkspace();
      setCancelBanner(
        `Booking cancelled for "${booking.title}". Refund processed: $${res.refundedUsd.toFixed(
          2
        )} (${res.refundId} · ${res.note})`
      );
    } catch (err) {
      setCancelBanner(
        err instanceof Error ? err.message : 'Unable to cancel booking right now.'
      );
    }
  };

  const handleUploadCover = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setUploadError(null);
    try {
      const uploaded = await uploadMediaFile(file, 'cover');
      setForm((p) => ({ ...p, coverImage: uploaded.url }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleUploadResource = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingResource(true);
    setUploadError(null);
    try {
      const uploaded = await uploadMediaFile(file, 'resource');
      setForm((p) => ({
        ...p,
        resourcesText: p.resourcesText
          ? `${p.resourcesText}\n${uploaded.name} (${uploaded.url})`
          : `${uploaded.name} (${uploaded.url})`,
      }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Resource upload failed.');
    } finally {
      setUploadingResource(false);
      e.target.value = '';
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = validateMasterclassForm(form);
    if (!res.valid) {
      setFormErrors(res.errors);
      return;
    }

    setCreating(true);
    setFormErrors({});
    try {
      await apiRequest('/api/masterclasses', {
        method: 'POST',
        body: {
          title: form.title.trim(),
          description: form.description.trim(),
          coverImage: form.coverImage || COVER_REACT_SYSTEMS,
          topic: form.topic.trim(),
          skillLevel: form.skillLevel,
          learningOutcomes: form.learningOutcomesText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          date: form.date,
          time: form.time,
          durationMinutes: Number(form.durationMinutes),
          maxSeats: Number(form.maxSeats),
          priceUsd: Number(form.priceUsd),
          resources: form.resourcesText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          cancellationPolicy: form.cancellationPolicy.trim(),
          refundWindowHours: 24,
        },
      });
      await onRefreshWorkspace();
      setCreatedBanner(
        `"${form.title.trim()}" is now live in Paid Masterclasses ($${form.priceUsd} per seat).`
      );
      setForm(INITIAL_MC_FORM);
      setTab('browse');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Could not publish masterclass.'
      );
    } finally {
      setCreating(false);
    }
  };

  const launchMasterclassRoom = (mc: MasterclassItem) => {
    onEnterLiveRoom({
      roomId: mc.id,
      title: mc.title,
      topic: mc.topic,
      kind: 'Paid Masterclass',
      hostPeerId: mc.hostPeerId,
      hostName: mc.hostName,
      hostPhotoUrl: mc.hostPhotoUrl,
      maxParticipants: mc.maxSeats,
      isCurrentUserHost: mc.hostPeerId === user.id,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Segmented View Switch */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Peer-led deep dives
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Paid masterclasses
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Structured live workshops hosted by experienced peers with outcomes, resources, receipts, and transparent refund policies.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-white/10 bg-[#071022] p-1">
          {(
            [
              { id: 'browse', label: 'Browse' },
              { id: 'upcoming', label: `My bookings (${activeBookings.length})` },
              { id: 'create', label: 'Create masterclass' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#00D9FF] text-[#030712]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {createdBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-4 py-3 text-xs text-[#E0F2FE]"
        >
          <span>{createdBanner}</span>
          <button
            type="button"
            onClick={() => setCreatedBanner(null)}
            className="text-[#7DD3FC] hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {cancelBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
        >
          <span>{cancelBanner}</span>
          <button
            type="button"
            onClick={() => setCancelBanner(null)}
            className="text-amber-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* BROWSE TAB */}
      {tab === 'browse' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {masterclasses.map((mc) => {
            const booked = isBooked(mc.id);
            const isHost = mc.hostPeerId === user.id;
            const seatsLeft = Math.max(0, mc.maxSeats - mc.seatsReserved);
            return (
              <article
                key={mc.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#071022]/85 transition-colors hover:border-[#00D9FF]/35"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-[#0B2A5B] to-[#030712]">
                  <img
                    src={mc.coverImage}
                    alt={`${mc.title} masterclass cover`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071022] via-transparent to-transparent" />
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(mc.id)}
                    aria-label={`Copy share link for ${mc.title}`}
                    className="absolute top-3 right-3 inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-[#030712]/80 px-2.5 text-[11px] font-medium text-[#CBD5E1] hover:border-[#00D9FF]/60 hover:text-white cursor-pointer"
                  >
                    <Link2 className="h-3 w-3 text-[#00D9FF]" aria-hidden="true" />
                    <span>{copiedId === mc.id ? 'Copied!' : 'Share'}</span>
                  </button>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#7DD3FC]">
                        {mc.topic} · {mc.skillLevel}
                      </span>
                      <span className="font-mono-num text-sm font-bold text-white">
                        ${mc.priceUsd}
                      </span>
                    </div>

                    <h2 className="mt-2 font-display text-lg font-bold leading-snug text-white">
                      {mc.title}
                    </h2>
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#94A3B8]">
                      {mc.description}
                    </p>

                    <div className="mt-4 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectPeer(mc.hostPeerId)}
                        className="flex items-center gap-2 text-left text-xs text-[#94A3B8] hover:text-[#00D9FF] cursor-pointer"
                      >
                        <PeerAvatar
                          src={mc.hostPhotoUrl}
                          name={mc.hostName}
                          size="xs"
                        />
                        <span>
                          hosted by{' '}
                          <strong className="text-[#F8FAFC]">{mc.hostName}</strong>
                        </span>
                      </button>
                      <span className="inline-flex items-center gap-1 font-mono-num text-xs text-amber-300">
                        <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                        {mc.hostRating.toFixed(1)}
                      </span>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/8 pt-3 font-mono-num text-[11px] text-[#94A3B8]">
                      <span className="truncate">
                        {mc.date} · {mc.time} · {mc.durationMinutes}m
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[#7DD3FC]">
                        {seatsLeft} {seatsLeft === 1 ? 'seat' : 'seats'} left
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedId(mc.id)}
                      className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/[0.03] px-3 text-xs font-semibold text-[#E2E8F0] hover:border-white/30 cursor-pointer"
                    >
                      View details
                    </button>
                    {isHost || booked ? (
                      <button
                        type="button"
                        onClick={() => launchMasterclassRoom(mc)}
                        className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-semibold text-[#030712] hover:bg-emerald-300 cursor-pointer"
                      >
                        <Video className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Enter live room</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={seatsLeft === 0}
                        onClick={() => setCheckoutItem(mc)}
                        className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-40"
                      >
                        {seatsLeft === 0 ? 'Sold out' : `Reserve seat · $${mc.priceUsd}`}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* UPCOMING BOOKINGS TAB */}
      {tab === 'upcoming' && (
        <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Your masterclass bookings
          </h2>
          {bookings.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-white/15 p-8 text-center">
              <p className="text-sm font-medium text-[#CBD5E1]">
                You haven’t reserved a paid masterclass yet.
              </p>
              <button
                type="button"
                onClick={() => setTab('browse')}
                className="mt-4 min-h-[40px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] cursor-pointer"
              >
                Browse masterclasses
              </button>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-white/8">
              {bookings.map((b) => {
                const mc = masterclasses.find((m) => m.id === b.masterclassId);
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-xs">
                        <span
                          className={
                            b.status === 'confirmed'
                              ? 'font-semibold text-emerald-300'
                              : 'font-semibold text-amber-300'
                          }
                        >
                          {b.status === 'confirmed'
                            ? 'Seat confirmed'
                            : `Cancelled · Refunded $${(b.refundedUsd ?? 0).toFixed(2)}`}
                        </span>
                        <span className="text-[#475569]"> · </span>
                        <span className="font-mono-num text-[#94A3B8]">
                          {b.date} at {b.time} · Receipt {b.transactionId}
                        </span>
                      </p>
                      <h3 className="mt-1 font-display text-sm font-semibold text-white">
                        {b.title}
                      </h3>
                      <p className="text-xs text-[#94A3B8]">
                        hosted by {b.hostName} · Paid{' '}
                        <span className="font-mono-num text-white">${b.priceUsd}</span>
                      </p>
                    </div>

                    {b.status === 'confirmed' && (
                      <div className="flex flex-wrap items-center gap-2">
                        {mc && (
                          <button
                            type="button"
                            onClick={() => launchMasterclassRoom(mc)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                          >
                            <Video className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Enter live room</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCancelBookedSeat(b)}
                          className="min-h-[38px] rounded-xl border border-white/15 px-3.5 text-xs font-semibold text-[#CBD5E1] hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
                        >
                          Cancel & refund
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE MASTERCLASS TAB */}
      {tab === 'create' && (
        <form
          onSubmit={handleCreateSubmit}
          noValidate
          className="mx-auto max-w-3xl rounded-2xl border border-white/10 bg-[#071022]/85 p-6 sm:p-7 space-y-5"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Create a paid masterclass
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Structured live sessions with clear outcomes, uploaded cover artwork & resources, and automatic server-side checkout.
            </p>
          </div>

          {uploadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
            >
              {uploadError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="mc-title" className="block text-xs font-medium text-[#CBD5E1]">
                Masterclass title
              </label>
              <input
                id="mc-title"
                type="text"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Full-Stack TypeScript & API Resilience Lab"
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.title && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.title}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="mc-desc" className="block text-xs font-medium text-[#CBD5E1]">
                Description
              </label>
              <textarea
                id="mc-desc"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Outline the live agenda, exercises, and who will get the most value."
                className="mt-1.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.description && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.description}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="mc-topic" className="block text-xs font-medium text-[#CBD5E1]">
                Topic or skill
              </label>
              <input
                id="mc-topic"
                type="text"
                value={form.topic}
                onChange={(e) => setForm((p) => ({ ...p, topic: e.target.value }))}
                placeholder="e.g. TypeScript, Figma, System Design"
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.topic && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.topic}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="mc-level" className="block text-xs font-medium text-[#CBD5E1]">
                Skill level
              </label>
              <select
                id="mc-level"
                value={form.skillLevel}
                onChange={(e) =>
                  setForm((p) => ({ ...p, skillLevel: e.target.value as SkillLevel }))
                }
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>

            {/* Cover preset picker + real file upload */}
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-xs font-medium text-[#CBD5E1]">
                  Cover artwork
                </span>
                <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-[#7DD3FC] hover:border-[#00D9FF]/60 hover:text-white">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingCover ? 'Uploading cover…' : 'Upload cover image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingCover}
                    onChange={handleUploadCover}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {[
                  { label: 'Systems Constellation', src: COVER_REACT_SYSTEMS },
                  { label: 'Optical Design Planes', src: COVER_DESIGN_CRAFT },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, coverImage: opt.src }))}
                    className={`overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                      form.coverImage === opt.src
                        ? 'border-[#00D9FF]'
                        : 'border-white/10 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={opt.src}
                      alt={opt.label}
                      referrerPolicy="no-referrer"
                      className="h-20 w-full object-cover"
                    />
                    <span className="block px-3 py-1.5 text-xs font-medium text-white">
                      {opt.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="mc-outcomes" className="block text-xs font-medium text-[#CBD5E1]">
                Learning outcomes (one per line)
              </label>
              <textarea
                id="mc-outcomes"
                rows={3}
                value={form.learningOutcomesText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, learningOutcomesText: e.target.value }))
                }
                placeholder={'Build reusable type-safe API hooks\nRun live performance profiling'}
                className="mt-1.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.learningOutcomesText && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.learningOutcomesText}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="mc-date" className="block text-xs font-medium text-[#CBD5E1]">
                Date
              </label>
              <input
                id="mc-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-sm text-white"
              />
            </div>

            <div>
              <label htmlFor="mc-time" className="block text-xs font-medium text-[#CBD5E1]">
                Time
              </label>
              <input
                id="mc-time"
                type="time"
                value={form.time}
                onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-sm text-white"
              />
            </div>

            <div>
              <label htmlFor="mc-duration" className="block text-xs font-medium text-[#CBD5E1]">
                Duration (minutes)
              </label>
              <input
                id="mc-duration"
                type="number"
                min={30}
                max={360}
                value={form.durationMinutes}
                onChange={(e) =>
                  setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))
                }
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 font-mono-num text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mc-seats" className="block text-xs font-medium text-[#CBD5E1]">
                  Max seats
                </label>
                <input
                  id="mc-seats"
                  type="number"
                  min={2}
                  max={200}
                  value={form.maxSeats}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, maxSeats: Number(e.target.value) }))
                  }
                  className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 font-mono-num text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="mc-price" className="block text-xs font-medium text-[#CBD5E1]">
                  Price (USD)
                </label>
                <input
                  id="mc-price"
                  type="number"
                  min={5}
                  max={500}
                  value={form.priceUsd}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, priceUsd: Number(e.target.value) }))
                  }
                  className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 font-mono-num text-sm text-white"
                />
                {formErrors.priceUsd && (
                  <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                    {formErrors.priceUsd}
                  </p>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="mc-resources" className="block text-xs font-medium text-[#CBD5E1]">
                  Session resources (one per line)
                </label>
                <label className="inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 text-[11px] font-medium text-[#7DD3FC] hover:text-white">
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>{uploadingResource ? 'Uploading…' : 'Upload PDF / guide'}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,image/*"
                    disabled={uploadingResource}
                    onChange={handleUploadResource}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                id="mc-resources"
                rows={2}
                value={form.resourcesText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, resourcesText: e.target.value }))
                }
                className="mt-1.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="mc-policy" className="block text-xs font-medium text-[#CBD5E1]">
                Cancellation & refund policy
              </label>
              <input
                id="mc-policy"
                type="text"
                value={form.cancellationPolicy}
                onChange={(e) =>
                  setForm((p) => ({ ...p, cancellationPolicy: e.target.value }))
                }
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.cancellationPolicy && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.cancellationPolicy}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-white/10 pt-4">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#00D9FF] px-6 text-sm font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-60"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{creating ? 'Publishing…' : 'Publish paid masterclass'}</span>
            </button>
          </div>
        </form>
      )}

      {/* MASTERCLASS DETAILS MODAL */}
      {selectedMasterclass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mc-detail-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => setSelectedId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#071022] p-6 sm:p-7 shadow-2xl space-y-5">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Close masterclass details"
              className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="overflow-hidden rounded-xl border border-white/10">
              <img
                src={selectedMasterclass.coverImage}
                alt={selectedMasterclass.title}
                referrerPolicy="no-referrer"
                className="h-44 w-full object-cover"
              />
            </div>

            <div>
              <p className="text-xs font-semibold text-[#7DD3FC]">
                {selectedMasterclass.topic} · {selectedMasterclass.skillLevel} ·{' '}
                <span className="font-mono-num text-white">
                  ${selectedMasterclass.priceUsd}
                </span>
              </p>
              <h2
                id="mc-detail-title"
                className="mt-1 font-display text-2xl font-bold text-white"
              >
                {selectedMasterclass.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                {selectedMasterclass.description}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#030712]/70 p-4">
              <div className="flex items-center gap-3">
                <PeerAvatar
                  src={selectedMasterclass.hostPhotoUrl}
                  name={selectedMasterclass.hostName}
                  size="md"
                />
                <div>
                  <p className="text-xs text-[#64748B]">Masterclass host</p>
                  <p className="font-display text-sm font-semibold text-white">
                    {selectedMasterclass.hostName} ·{' '}
                    <span className="font-mono-num text-amber-300">
                      ★ {selectedMasterclass.hostRating.toFixed(1)}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const hostId = selectedMasterclass.hostPeerId;
                  setSelectedId(null);
                  onSelectPeer(hostId);
                }}
                className="min-h-[38px] rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-[#7DD3FC] hover:text-white cursor-pointer"
              >
                View Peer profile
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/8 bg-[#030712]/60 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <BookOpen className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                  Learning outcomes
                </h3>
                <ul className="mt-2.5 space-y-1.5 text-xs text-[#CBD5E1]">
                  {selectedMasterclass.learningOutcomes.map((out) => (
                    <li key={out}>· {out}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-white/8 bg-[#030712]/60 p-4">
                <h3 className="text-xs font-semibold text-white">Session resources</h3>
                <ul className="mt-2.5 space-y-1.5 text-xs text-[#CBD5E1]">
                  {selectedMasterclass.resources.map((res) => (
                    <li key={res}>· {res}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#030712]/60 p-4 text-xs text-[#94A3B8] space-y-1">
              <p className="font-semibold text-white flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                Cancellation & refund policy
              </p>
              <p>{selectedMasterclass.cancellationPolicy}</p>
              <p className="pt-1 font-mono-num text-[#CBD5E1]">
                <Calendar className="mr-1 inline h-3.5 w-3.5 text-[#7DD3FC]" />
                {selectedMasterclass.date} at {selectedMasterclass.time} ·{' '}
                <Clock className="mr-1 inline h-3.5 w-3.5 text-[#7DD3FC]" />
                {selectedMasterclass.durationMinutes} min ·{' '}
                <Users className="mr-1 inline h-3.5 w-3.5 text-[#7DD3FC]" />
                {selectedMasterclass.seatsReserved}/{selectedMasterclass.maxSeats} reserved
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleCopyShareLink(selectedMasterclass.id)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5 text-[#00D9FF]" />
                <span>{copiedId === selectedMasterclass.id ? 'Link copied!' : 'Copy share link'}</span>
              </button>
              {isBooked(selectedMasterclass.id) ? (
                <button
                  type="button"
                  onClick={() => {
                    const mc = selectedMasterclass;
                    setSelectedId(null);
                    launchMasterclassRoom(mc);
                  }}
                  className="min-h-[42px] rounded-xl bg-emerald-400 px-5 text-xs font-semibold text-[#030712] cursor-pointer"
                >
                  Enter live room
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const mc = selectedMasterclass;
                    setSelectedId(null);
                    setCheckoutItem(mc);
                  }}
                  className="min-h-[42px] rounded-xl bg-[#00D9FF] px-6 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  Reserve seat · ${selectedMasterclass.priceUsd}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECURE SERVER CHECKOUT MODAL */}
      {checkoutItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mc-checkout-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => !paying && setCheckoutItem(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#071022] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
              <CreditCard className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
              <span>Secure Checkout · Stripe Protected</span>
            </div>
            <h2
              id="mc-checkout-title"
              className="font-display text-xl font-bold text-white"
            >
              Reserve your seat
            </h2>
            <div className="rounded-xl border border-white/10 bg-[#030712]/70 p-4 text-xs space-y-1.5">
              <p className="font-semibold text-white">{checkoutItem.title}</p>
              <p className="text-[#94A3B8]">
                hosted by {checkoutItem.hostName} · {checkoutItem.date} at{' '}
                {checkoutItem.time}
              </p>
              <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                <span className="text-[#94A3B8]">Total due</span>
                <span className="font-mono-num text-base font-bold text-[#00D9FF]">
                  ${checkoutItem.priceUsd.toFixed(2)} USD
                </span>
              </div>
            </div>

            {checkoutError && (
              <p role="alert" className="text-xs text-[#FDA4AF]">
                {checkoutError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={paying}
                onClick={() => setCheckoutItem(null)}
                className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={paying}
                onClick={handleConfirmPayment}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-60"
              >
                {paying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{paying ? 'Processing payment…' : 'Confirm & pay'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOOKING CONFIRMED MODAL */}
      {confirmedBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mc-confirmed-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => setConfirmedBooking(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#00D9FF]/40 bg-[#071022] p-6 shadow-2xl space-y-4">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#00D9FF]/15 text-[#00D9FF]">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2
              id="mc-confirmed-title"
              className="font-display text-xl font-bold text-white"
            >
              Booking confirmed
            </h2>
            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              Your seat for{' '}
              <strong className="text-white">{confirmedBooking.item.title}</strong> is reserved.
              Receipt number:{' '}
              <span className="font-mono-num text-[#7DD3FC]">
                {confirmedBooking.receiptNumber}
              </span>
              .
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmedBooking(null)}
                className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmedBooking.item;
                  setConfirmedBooking(null);
                  launchMasterclassRoom(target);
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
              >
                <Video className="h-4 w-4" aria-hidden="true" />
                <span>Enter live room</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
