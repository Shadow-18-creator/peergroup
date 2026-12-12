import { useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Star,
  Video,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type { PlanTierId } from '../services/paymentProvider';
import type { LiveRoomConfig } from '../services/videoProvider';
import type { PeerUserProfile } from '../utils/phase2';
import type { PrivateBooking, PrivateSessionOffer } from '../utils/phase3';
import { PeerAvatar } from './PeerAvatar';

interface PrivateSessionsViewProps {
  user: PeerUserProfile;
  planTier: PlanTierId;
  offers: readonly PrivateSessionOffer[];
  bookings: readonly PrivateBooking[];
  myOffer: {
    enabled: boolean;
    topic: string;
    availability: string;
    durationMinutes: number;
    priceUsd: number;
  };
  onUpdateMyOffer: (next: {
    enabled: boolean;
    topic: string;
    availability: string;
    durationMinutes: number;
    priceUsd: number;
  }) => Promise<void> | void;
  onRefreshWorkspace: () => Promise<void>;
  onSelectPeer: (peerId: string) => void;
  onEnterLiveRoom: (room: LiveRoomConfig) => void;
}

export function PrivateSessionsView({
  user,
  offers,
  bookings,
  myOffer,
  onUpdateMyOffer,
  onRefreshWorkspace,
  onSelectPeer,
  onEnterLiveRoom,
}: PrivateSessionsViewProps) {
  const [selectedOffer, setSelectedOffer] = useState<PrivateSessionOffer | null>(
    null
  );
  const [bookDate, setBookDate] = useState('2026-12-16');
  const [bookTime, setBookTime] = useState('18:00');
  const [bookNotes, setBookNotes] = useState('');
  const [paying, setPaying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);

  // My 1-on-1 host settings form
  const [offerDraft, setOfferDraft] = useState(myOffer);
  const [offerSaved, setOfferSaved] = useState(false);

  const incomingRequests = bookings.filter((b) => b.hostPeerId === user.id);
  const outgoingBookings = bookings.filter((b) => b.guestPeerId === user.id);

  const handleBook1on1 = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOffer) return;
    setPaying(true);
    setActionError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        bookingId: string;
        receiptNumber: string;
        checkoutUrl?: string;
      }>('/api/private-bookings', {
        method: 'POST',
        body: {
          offerId: selectedOffer.id,
          hostPeerId: selectedOffer.peerId,
          topic: selectedOffer.topic,
          date: bookDate,
          time: bookTime,
          durationMinutes: selectedOffer.durationMinutes,
          priceUsd: selectedOffer.priceUsd,
          notes: bookNotes.trim() || 'Looking forward to our 1-on-1 session.',
        },
      });
      await onRefreshWorkspace();
      setConfirmationMsg(
        `1-on-1 session with ${selectedOffer.peerName} booked (Receipt ${res.receiptNumber}).`
      );
      setSelectedOffer(null);
      setBookNotes('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to complete booking.'
      );
    } finally {
      setPaying(false);
    }
  };

  const handleStatusChange = async (
    bookingId: string,
    status: 'confirmed' | 'cancelled'
  ) => {
    setActionError(null);
    try {
      await apiRequest(`/api/private-bookings/${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        body: { status },
      });
      await onRefreshWorkspace();
      setConfirmationMsg(
        status === 'confirmed'
          ? '1-on-1 booking confirmed.'
          : '1-on-1 booking cancelled and refund processed.'
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not update booking.'
      );
    }
  };

  const handleSaveOffer = async (e: FormEvent) => {
    e.preventDefault();
    await onUpdateMyOffer(offerDraft);
    setOfferSaved(true);
    window.setTimeout(() => setOfferSaved(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
          Focused 1-on-1 peer mentorship
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Paid private 1-on-1 sessions
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Book tailored one-to-one sessions with peers or set your own availability, duration, and rate.
        </p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {actionError}
        </div>
      )}

      {confirmationMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-100"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            {confirmationMsg}
          </span>
          <button
            type="button"
            onClick={() => setConfirmationMsg(null)}
            className="text-emerald-200 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Grid: Book a Peer Mentor */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-white">
          Available peer mentors
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {offers.map((offer) => (
            <article
              key={offer.id}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#071022]/85 p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PeerAvatar
                      src={offer.peerPhotoUrl}
                      name={offer.peerName}
                      size="md"
                    />
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectPeer(offer.peerId)}
                        className="font-display text-sm font-semibold text-white hover:text-[#00D9FF] cursor-pointer"
                      >
                        {offer.peerName}
                      </button>
                      <p className="font-mono-num text-xs text-amber-300">
                        <Star className="mr-0.5 inline h-3 w-3 fill-current" />
                        {offer.rating.toFixed(1)} · {offer.durationMinutes} min
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num text-base font-bold text-[#00D9FF]">
                    ${offer.priceUsd}
                  </span>
                </div>

                <h3 className="mt-4 font-display text-sm font-semibold text-white">
                  {offer.topic}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
                  {offer.bio}
                </p>
                <p className="mt-3 text-xs text-[#7DD3FC]">
                  Availability: {offer.availability}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedOffer(offer)}
                className="mt-5 flex min-h-[40px] w-full items-center justify-center rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
              >
                Book 1-on-1 · ${offer.priceUsd}
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* Bottom 2-column split: Bookings Management & My 1-on-1 Host Settings */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Incoming & Outgoing Bookings */}
        <section className="space-y-5 xl:col-span-7">
          <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Incoming booking requests ({incomingRequests.length})
            </h2>
            {incomingRequests.length === 0 ? (
              <p className="mt-3 text-xs text-[#94A3B8]">
                No incoming 1-on-1 requests yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-white/10 bg-[#030712]/65 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {req.topic} · with {req.guestName}
                      </span>
                      <span
                        className={`font-semibold ${
                          req.status === 'confirmed'
                            ? 'text-emerald-300'
                            : req.status === 'cancelled'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {req.status === 'pending'
                          ? 'Awaiting your approval'
                          : req.status === 'confirmed'
                          ? 'Confirmed'
                          : 'Cancelled'}
                      </span>
                    </div>
                    <p className="mt-1 font-mono-num text-[#94A3B8]">
                      {req.date} at {req.time} · {req.durationMinutes} min · ${req.priceUsd} · Ref{' '}
                      {req.paymentRef}
                    </p>
                    <p className="mt-1.5 text-[#CBD5E1]">{req.notes}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {req.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(req.id, 'confirmed')}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#00D9FF] px-3.5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Accept & confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(req.id, 'cancelled')}
                            className="min-h-[36px] rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-[#CBD5E1] hover:text-rose-200 cursor-pointer"
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {req.status === 'confirmed' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onEnterLiveRoom({
                                roomId: req.id,
                                title: req.topic,
                                topic: req.topic,
                                kind: 'Private 1-on-1',
                                hostPeerId: user.id,
                                hostName: user.name,
                                hostPhotoUrl: user.photoUrl,
                                maxParticipants: 2,
                                isCurrentUserHost: true,
                              })
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-400 px-3.5 text-xs font-semibold text-[#030712] cursor-pointer"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Start 1-on-1 room
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(req.id, 'cancelled')}
                            className="min-h-[36px] rounded-lg border border-white/15 px-3 text-xs text-[#94A3B8] hover:text-rose-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Your booked 1-on-1 sessions ({outgoingBookings.length})
            </h2>
            {outgoingBookings.length === 0 ? (
              <p className="mt-3 text-xs text-[#94A3B8]">
                Book a peer mentor above to schedule a private 1-on-1 session.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {outgoingBookings.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#030712]/65 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        {b.topic} · hosted by {b.hostName}
                      </p>
                      <p className="mt-1 font-mono-num text-[#94A3B8]">
                        {b.date} at {b.time} · {b.durationMinutes} min · Paid ${b.priceUsd} ·{' '}
                        {b.status}
                      </p>
                    </div>
                    {(b.status === 'confirmed' || b.status === 'pending') && (
                      <div className="flex items-center gap-2">
                        {b.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() =>
                              onEnterLiveRoom({
                                roomId: b.id,
                                title: b.topic,
                                topic: b.topic,
                                kind: 'Private 1-on-1',
                                hostPeerId: b.hostPeerId,
                                hostName: b.hostName,
                                hostPhotoUrl: b.hostPhotoUrl,
                                maxParticipants: 2,
                                isCurrentUserHost: false,
                              })
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#00D9FF] px-3.5 text-xs font-semibold text-[#030712] cursor-pointer"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Join live room
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStatusChange(b.id, 'cancelled')}
                          className="min-h-[36px] rounded-lg border border-white/15 px-3 text-xs text-[#94A3B8] hover:text-rose-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Offer Your Own 1-on-1 Sessions */}
        <form
          onSubmit={handleSaveOffer}
          className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 space-y-4 xl:col-span-5"
        >
          <h2 className="font-display text-base font-semibold text-white">
            Offer your own 1-on-1 sessions
          </h2>
          <p className="text-xs text-[#94A3B8]">
            Set your availability, duration, and rate so peers can request paid 1-on-1 guidance from you.
          </p>

          <label className="flex items-center gap-2.5 text-xs font-medium text-white cursor-pointer">
            <input
              type="checkbox"
              checked={offerDraft.enabled}
              onChange={(e) =>
                setOfferDraft((p) => ({ ...p, enabled: e.target.checked }))
              }
              className="h-4 w-4 accent-[#00D9FF]"
            />
            <span>Accept 1-on-1 booking requests on my Peer profile</span>
          </label>

          <div>
            <label htmlFor="my-1on1-topic" className="block text-xs font-medium text-[#CBD5E1]">
              Primary 1-on-1 topic
            </label>
            <input
              id="my-1on1-topic"
              type="text"
              value={offerDraft.topic}
              onChange={(e) => setOfferDraft((p) => ({ ...p, topic: e.target.value }))}
              className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="my-1on1-avail" className="block text-xs font-medium text-[#CBD5E1]">
              Availability window
            </label>
            <input
              id="my-1on1-avail"
              type="text"
              value={offerDraft.availability}
              onChange={(e) =>
                setOfferDraft((p) => ({ ...p, availability: e.target.value }))
              }
              className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="my-1on1-dur" className="block text-xs font-medium text-[#CBD5E1]">
                Duration (min)
              </label>
              <select
                id="my-1on1-dur"
                value={offerDraft.durationMinutes}
                onChange={(e) =>
                  setOfferDraft((p) => ({
                    ...p,
                    durationMinutes: Number(e.target.value),
                  }))
                }
                className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-sm text-white"
              >
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>
            <div>
              <label htmlFor="my-1on1-price" className="block text-xs font-medium text-[#CBD5E1]">
                Price (USD)
              </label>
              <input
                id="my-1on1-price"
                type="number"
                min={10}
                max={300}
                value={offerDraft.priceUsd}
                onChange={(e) =>
                  setOfferDraft((p) => ({ ...p, priceUsd: Number(e.target.value) }))
                }
                className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 font-mono-num text-sm text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {offerSaved ? (
              <span className="text-xs font-semibold text-emerald-300">
                1-on-1 settings saved
              </span>
            ) : (
              <span className="text-xs text-[#64748B]">Synced with Earnings</span>
            )}
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
            >
              Save availability & rate
            </button>
          </div>
        </form>
      </div>

      {/* Book 1-on-1 Checkout Modal */}
      {selectedOffer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="book-1on1-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => !paying && setSelectedOffer(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleBook1on1}
            className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#071022] p-6 shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setSelectedOffer(null)}
              aria-label="Close booking modal"
              className="absolute top-4 right-4 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
              <CreditCard className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
              <span>Secure 1-on-1 Checkout</span>
            </div>
            <h2 id="book-1on1-title" className="font-display text-xl font-bold text-white">
              Book {selectedOffer.peerName}
            </h2>
            <p className="text-xs text-[#94A3B8]">
              {selectedOffer.topic} · {selectedOffer.durationMinutes} min ·{' '}
              <strong className="font-mono-num text-white">
                ${selectedOffer.priceUsd}
              </strong>
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="p1-date" className="block text-xs text-[#CBD5E1]">
                  <Calendar className="mr-1 inline h-3 w-3" />
                  Date
                </label>
                <input
                  id="p1-date"
                  type="date"
                  required
                  value={bookDate}
                  onChange={(e) => setBookDate(e.target.value)}
                  className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="p1-time" className="block text-xs text-[#CBD5E1]">
                  <Clock className="mr-1 inline h-3 w-3" />
                  Time
                </label>
                <input
                  id="p1-time"
                  type="time"
                  required
                  value={bookTime}
                  onChange={(e) => setBookTime(e.target.value)}
                  className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="p1-notes" className="block text-xs text-[#CBD5E1]">
                What do you want to work on?
              </label>
              <textarea
                id="p1-notes"
                rows={2}
                value={bookNotes}
                onChange={(e) => setBookNotes(e.target.value)}
                placeholder="Share a quick goal or link to discuss…"
                className="mt-1 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={paying}
                onClick={() => setSelectedOffer(null)}
                className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paying}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
              >
                {paying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {paying ? 'Confirming…' : `Pay $${selectedOffer.priceUsd}`}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
