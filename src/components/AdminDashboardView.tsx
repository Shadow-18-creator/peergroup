import { useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  Check,
  History,
  RotateCcw,
  Shield,
  UserX,
  X,
} from 'lucide-react';
import type { PeerSession } from '../utils/phase2';
import type {
  AdminPeerRecord,
  CommunityPost,
  EarningTransaction,
  MasterclassItem,
  ModerationReport,
} from '../utils/phase3';
import type {
  AdminAuditActionItem,
  AnalyticsSummary,
} from '../server/bootstrap';
import { PeerAvatar } from './PeerAvatar';

interface AdminDashboardViewProps {
  adminPeers: readonly AdminPeerRecord[];
  sessions: readonly PeerSession[];
  masterclasses: ReadonlyArray<
    MasterclassItem & { approvalStatus?: 'approved' | 'pending' | 'rejected' }
  >;
  transactions: ReadonlyArray<EarningTransaction & { receiptNumber?: string }>;
  reports: readonly ModerationReport[];
  blockedPeerIds: readonly string[];
  posts: readonly CommunityPost[];
  auditActions: readonly AdminAuditActionItem[];
  analyticsSummary: AnalyticsSummary | null;
  onToggleVerifyPeer: (peerId: string) => void;
  onSetPeerStatus: (peerId: string, status: 'active' | 'flagged' | 'blocked') => void;
  onSetMasterclassApproval: (
    mcId: string,
    approvalStatus: 'approved' | 'rejected'
  ) => void;
  onRefundPayment: (paymentId: string) => void;
  onUpdateReportStatus: (
    reportId: string,
    status: ModerationReport['status']
  ) => void;
  onUnblockPeer: (peerId: string) => void;
  onToggleRemovePost: (postId: string) => void;
}

type AdminSection =
  | 'overview'
  | 'peers'
  | 'masterclasses'
  | 'payments'
  | 'reports'
  | 'community'
  | 'audit';

export function AdminDashboardView({
  adminPeers,
  sessions,
  masterclasses,
  transactions,
  reports,
  blockedPeerIds,
  posts,
  auditActions,
  analyticsSummary,
  onToggleVerifyPeer,
  onSetPeerStatus,
  onSetMasterclassApproval,
  onRefundPayment,
  onUpdateReportStatus,
  onUnblockPeer,
  onToggleRemovePost,
}: AdminDashboardViewProps) {
  const [section, setSection] = useState<AdminSection>('overview');

  const pendingReports = reports.filter((r) => r.status === 'pending').length;
  const totalGross = transactions.reduce((sum, tx) => sum + tx.grossUsd, 0);
  const totalFees = transactions.reduce((sum, tx) => sum + tx.commissionUsd, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Role-based platform operations
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Admin & moderation
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Manage peer verification, masterclass approvals, payment refunds, moderation reports, privacy-conscious analytics, and audit history.
          </p>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#071022] p-1.5">
        {(
          [
            { id: 'overview', label: 'Analytics' },
            { id: 'peers', label: `Peers (${adminPeers.length})` },
            { id: 'masterclasses', label: `Masterclasses (${masterclasses.length})` },
            { id: 'payments', label: `Payments & Refunds (${transactions.length})` },
            { id: 'reports', label: `Reports (${pendingReports})` },
            { id: 'community', label: 'Community' },
            { id: 'audit', label: `Audit history (${auditActions.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`min-h-[38px] whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
              section === tab.id
                ? 'bg-[#00D9FF] text-[#030712]'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ANALYTICS OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
              <p className="text-xs text-[#94A3B8]">Registered peers</p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-white">
                {analyticsSummary?.activePeersCount ?? adminPeers.length}
              </p>
              <p className="mt-1 text-xs text-emerald-300">
                {adminPeers.filter((p) => p.verified).length} verified peers
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
              <p className="text-xs text-[#94A3B8]">Active sessions & masterclasses</p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-white">
                {sessions.length + masterclasses.length}
              </p>
              <p className="mt-1 text-xs text-[#7DD3FC]">
                {sessions.length} circles · {masterclasses.length} masterclasses
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
              <p className="text-xs text-[#94A3B8]">Gross payment volume</p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-white">
                ${totalGross.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-[#7DD3FC]">
                Platform fee: ${totalFees.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
              <p className="text-xs text-[#94A3B8]">Moderation queue</p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-white">
                {pendingReports} pending
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                {auditActions.length} audited admin actions
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
              <BarChart3 className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
              Privacy-conscious platform events (aggregate only · zero PII)
            </h2>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { key: 'landing_visit', label: 'Landing visits' },
                { key: 'account_created', label: 'Accounts created' },
                { key: 'session_joined', label: 'Sessions joined' },
                { key: 'masterclass_booked', label: 'Masterclasses booked' },
              ].map((metric) => (
                <div
                  key={metric.key}
                  className="rounded-xl border border-white/8 bg-[#030712]/65 p-4"
                >
                  <p className="text-xs text-[#94A3B8]">{metric.label}</p>
                  <p className="mt-1.5 font-mono-num text-xl font-bold text-[#00D9FF]">
                    {analyticsSummary?.byEvent[metric.key] ?? 0}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* PEER MANAGEMENT & VERIFICATION */}
      {section === 'peers' && (
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Peer management & verification
          </h2>
          <div className="mt-4 divide-y divide-white/8">
            {adminPeers.map((peer) => (
              <div
                key={peer.id}
                className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <PeerAvatar src={peer.photoUrl} name={peer.name} size="sm" />
                  <div className="text-xs">
                    <p className="font-semibold text-white flex items-center gap-1.5">
                      {peer.name}
                      {peer.verified && (
                        <BadgeCheck
                          className="h-4 w-4 text-[#00D9FF]"
                          aria-label="Verified peer"
                        />
                      )}
                      {peer.status !== 'active' && (
                        <span className="font-mono-num text-[10px] uppercase text-amber-300">
                          · {peer.status}
                        </span>
                      )}
                    </p>
                    <p className="text-[#94A3B8]">
                      {peer.email} · {peer.plan} plan ·{' '}
                      <span className="font-mono-num">
                        {peer.sessionsHosted} hosted / {peer.sessionsJoined} joined
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleVerifyPeer(peer.id)}
                    className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                      peer.verified
                        ? 'border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                        : 'border-white/15 bg-white/[0.04] text-[#E2E8F0] hover:border-white/30'
                    }`}
                  >
                    {peer.verified ? 'Verified' : 'Verify peer'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSetPeerStatus(
                        peer.id,
                        peer.status === 'blocked' ? 'active' : 'blocked'
                      )
                    }
                    className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                      peer.status === 'blocked'
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                    }`}
                  >
                    {peer.status === 'blocked' ? 'Restore' : 'Suspend'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MASTERCLASS APPROVAL QUEUE */}
      {section === 'masterclasses' && (
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Masterclass approval & quality control ({masterclasses.length})
          </h2>
          <div className="mt-4 divide-y divide-white/8">
            {masterclasses.map((mc) => (
              <div
                key={mc.id}
                className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white">
                    {mc.title}{' '}
                    <span className="font-mono-num text-[#7DD3FC]">
                      · {mc.approvalStatus || 'approved'}
                    </span>
                  </p>
                  <p className="text-[#94A3B8]">
                    hosted by {mc.hostName} · ${mc.priceUsd} · {mc.seatsReserved}/
                    {mc.maxSeats} seats · {mc.date}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSetMasterclassApproval(mc.id, 'approved')}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetMasterclassApproval(mc.id, 'rejected')}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/35 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/15 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* PAYMENTS & REFUNDS */}
      {section === 'payments' && (
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Platform payment ledger & refund controls
          </h2>
          <div className="mt-4 space-y-2.5 text-xs">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#030712]/65 p-3.5"
              >
                <div>
                  <p className="font-semibold text-white">{tx.title}</p>
                  <p className="text-[#94A3B8]">
                    {tx.type} · {tx.peerName} · {tx.date}
                    {tx.receiptNumber ? ` · ${tx.receiptNumber}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right font-mono-num">
                    <p className="font-semibold text-white">
                      Gross ${tx.grossUsd.toFixed(2)} · Fee ${tx.commissionUsd.toFixed(2)}
                    </p>
                    <p className="text-[#7DD3FC]">{tx.status}</p>
                  </div>
                  {tx.status !== 'refunded' && (
                    <button
                      type="button"
                      onClick={() => onRefundPayment(tx.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-400/35 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Refund
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* REPORT QUEUE */}
      {section === 'reports' && (
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
            <Shield className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
            Moderation report queue ({reports.length})
          </h2>
          <div className="mt-4 space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#030712]/65 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-[#7DD3FC]">
                    {rep.targetType.toUpperCase()} · {rep.reason} · Status:{' '}
                    <strong className="text-white">{rep.status}</strong>
                  </p>
                  <p className="mt-1 font-semibold text-white">{rep.targetLabel}</p>
                  <p className="mt-0.5 text-[#94A3B8]">
                    Reported by {rep.reporterName} ({rep.createdAt})
                    {rep.details ? ` — ${rep.details}` : ''}
                  </p>
                </div>

                {rep.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateReportStatus(rep.id, 'resolved')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateReportStatus(rep.id, 'dismissed')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 px-3 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* COMMUNITY MODERATION */}
      {section === 'community' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Community moderation
            </h2>
            <div className="mt-4 divide-y divide-white/8">
              {posts.map((post) => (
                <div
                  key={post.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p
                      className={`truncate font-semibold ${
                        post.removedByMod
                          ? 'line-through text-[#64748B]'
                          : 'text-white'
                      }`}
                    >
                      {post.title}
                    </p>
                    <p className="text-[#94A3B8]">
                      {post.authorName} · {post.category}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleRemovePost(post.id)}
                    className="min-h-[32px] shrink-0 rounded-lg border border-white/15 px-3 text-xs font-semibold text-[#CBD5E1] hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    {post.removedByMod ? 'Restore' : 'Hide post'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
              <UserX className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
              Blocked peers ({blockedPeerIds.length})
            </h2>
            {blockedPeerIds.length === 0 ? (
              <p className="mt-3 text-xs text-[#94A3B8]">
                No peers are currently blocked by your account.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {blockedPeerIds.map((pid) => {
                  const found = adminPeers.find((p) => p.id === pid);
                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-[#030712]/65 p-3 text-xs"
                    >
                      <span className="font-semibold text-white">
                        {found?.name ?? pid}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUnblockPeer(pid)}
                        className="min-h-[32px] rounded-lg border border-white/15 px-3 text-xs font-semibold text-[#7DD3FC] hover:text-white cursor-pointer"
                      >
                        Unblock
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* IMMUTABLE AUDIT HISTORY */}
      {section === 'audit' && (
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
            <History className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
            Admin audit history ({auditActions.length})
          </h2>
          {auditActions.length === 0 ? (
            <p className="mt-4 text-xs text-[#94A3B8]">
              Privileged moderation, approval, verification, and refund actions are recorded here automatically.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5 text-xs">
              {auditActions.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#030712]/65 p-3.5"
                >
                  <div>
                    <p className="font-mono-num text-[11px] font-semibold uppercase text-[#7DD3FC]">
                      {act.actionType} · {act.targetType} ({act.targetId})
                    </p>
                    <p className="mt-1 text-white">{act.details}</p>
                  </div>
                  <div className="text-right font-mono-num text-[11px] text-[#94A3B8]">
                    <p>{act.adminEmail}</p>
                    <p>{act.createdAt}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
