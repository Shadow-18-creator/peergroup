import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  BrainCircuit,
  Check,
  Download,
  History,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  UserX,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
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
  | 'learning'
  | 'peers'
  | 'masterclasses'
  | 'payments'
  | 'reports'
  | 'community'
  | 'audit';

interface LearningStatsPayload {
  totalTracked: number;
  tiers: { good: number; silver_unverified: number; medium: number; bad: number };
  avgQualityScore: number;
  fallbackCount: number;
  injectionBlockedCount: number;
  pendingJudgeCount: number;
  humanReviewCount: number;
  dailyJudgeCallsUsed: number;
  judgeDailyCap: number;
  verifiedGoldCount: number;
  dpoPairCount: number;
}

interface LearningSampleRow {
  id: string;
  tier: 'good' | 'silver_unverified' | 'medium' | 'bad';
  judgeStatus: string;
  qualityScore: number;
  githubUrl?: string;
  title?: string;
  model: string;
  studentGroundingRate?: number;
  createdAt: string;
  report: { overallScore: number };
}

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
  const [learningStats, setLearningStats] = useState<LearningStatsPayload | null>(null);
  const [learningSamples, setLearningSamples] = useState<LearningSampleRow[]>([]);
  const [learningTier, setLearningTier] = useState<'all' | 'good' | 'silver_unverified' | 'medium' | 'bad'>('all');
  const [learningBusy, setLearningBusy] = useState(false);
  const [learningNotice, setLearningNotice] = useState('');

  const loadLearningData = useCallback(async (tier: typeof learningTier = learningTier) => {
    setLearningBusy(true);
    setLearningNotice('');
    try {
      const qs = tier === 'all' ? '' : `tier=${encodeURIComponent(tier)}&`;
      const [statsRes, samplesRes] = await Promise.all([
        apiRequest<LearningStatsPayload & { ok: true }>('/api/admin/adaption/learning/stats'),
        apiRequest<{ ok: true; samples: LearningSampleRow[] }>(
          `/api/admin/adaption/learning/samples?${qs}limit=100`
        ),
      ]);
      setLearningStats(statsRes);
      setLearningSamples(samplesRes.samples || []);
    } catch (err) {
      setLearningNotice(err instanceof Error ? err.message : 'Unable to load learning data.');
    } finally {
      setLearningBusy(false);
    }
  }, [learningTier]);

  useEffect(() => {
    if (section === 'learning') {
      void loadLearningData(learningTier);
    }
  }, [section, learningTier, loadLearningData]);

  const triggerDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'application/jsonl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportDataset = async (format: 'sft' | 'dpo') => {
    setLearningBusy(true);
    setLearningNotice('');
    try {
      const strip = format === 'sft' ? '&stripMeta=true' : '';
      const res = await apiRequest<{
        ok: true;
        trainCount: number;
        holdoutCount: number;
        trainJsonl: string;
        holdoutJsonl: string;
      }>(`/api/admin/adaption/learning/export?format=${format}&trainRatio=0.85${strip}`);
      if (res.trainCount > 0) {
        triggerDownload(`peergroup-${format}-train.jsonl`, res.trainJsonl);
      }
      if (res.holdoutCount > 0) {
        triggerDownload(`peergroup-${format}-holdout.jsonl`, res.holdoutJsonl);
      }
      setLearningNotice(
        `Exported ${format.toUpperCase()}: ${res.trainCount} train / ${res.holdoutCount} holdout sample(s).`
      );
    } catch (err) {
      setLearningNotice(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setLearningBusy(false);
    }
  };

  const handleOptimizeMedium = async () => {
    setLearningBusy(true);
    try {
      const res = await apiRequest<{ ok: true; scanned: number; cleaned: number }>(
        '/api/admin/adaption/learning/optimize',
        { method: 'POST', body: {} }
      );
      setLearningNotice(`Cleaned formatting on ${res.cleaned} medium sample(s) (scores preserved).`);
      await loadLearningData(learningTier);
    } catch (err) {
      setLearningNotice(err instanceof Error ? err.message : 'Cleanup failed.');
    } finally {
      setLearningBusy(false);
    }
  };

  const handleRunJudge = async () => {
    setLearningBusy(true);
    try {
      const res = await apiRequest<{
        ok: true;
        processed: number;
        promotedToGold: number;
        dpoPairsCreated: number;
        routedToHumanReview: number;
        failed: number;
      }>('/api/admin/adaption/learning/judge', { method: 'POST', body: { batchSize: 10 } });
      setLearningNotice(
        `Judged ${res.processed}: ${res.promotedToGold} Gold, ${res.dpoPairsCreated} DPO, ${res.routedToHumanReview} human review, ${res.failed} failed.`
      );
      await loadLearningData(learningTier);
    } catch (err) {
      setLearningNotice(err instanceof Error ? err.message : 'Blind judge run failed.');
    } finally {
      setLearningBusy(false);
    }
  };

  const handleReviewSample = async (
    sampleId: string,
    verdict: 'approved' | 'rejected'
  ) => {
    setLearningBusy(true);
    try {
      await apiRequest(`/api/admin/adaption/learning/samples/${encodeURIComponent(sampleId)}/review`, {
        method: 'POST',
        body: { verdict },
      });
      await loadLearningData(learningTier);
    } catch (err) {
      setLearningNotice(err instanceof Error ? err.message : 'Review update failed.');
    } finally {
      setLearningBusy(false);
    }
  };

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
            { id: 'learning', label: 'AI Learning' },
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

      {/* ADAPTION AI CONTINUOUS LEARNING */}
      {section === 'learning' && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                <BrainCircuit className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                Adaption AI learning data &amp; AutoScientist export
              </h2>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Stored in PostgreSQL <span className="font-mono-num text-[#7DD3FC]">analytics_events</span> (<span className="font-mono-num">adaption_learning_sample</span>). Only grounded Gold samples export to SFT.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={learningBusy}
                onClick={() => void loadLearningData(learningTier)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${learningBusy ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                disabled={learningBusy}
                onClick={() => void handleOptimizeMedium()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Clean Medium
              </button>
              <button
                type="button"
                disabled={learningBusy}
                onClick={() => void handleRunJudge()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-[#7DD3FC] hover:bg-cyan-500/20 disabled:opacity-50 cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                Run Blind Judge
              </button>
              <button
                type="button"
                disabled={learningBusy}
                onClick={() => void handleExportDataset('sft')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export SFT (AutoScientist)
              </button>
              <button
                type="button"
                disabled={learningBusy}
                onClick={() => void handleExportDataset('dpo')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export DPO
              </button>
            </div>
          </div>

          {learningNotice && (
            <div className="rounded-xl border border-white/10 bg-[#030712]/80 px-3.5 py-2 text-xs text-[#7DD3FC]">
              {learningNotice}
            </div>
          )}

          {learningStats && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {[
                { label: 'Total Tracked', value: learningStats.totalTracked },
                { label: 'Gold (SFT Ready)', value: learningStats.verifiedGoldCount },
                { label: 'Silver Unverified', value: learningStats.tiers.silver_unverified },
                { label: 'Medium', value: learningStats.tiers.medium },
                { label: 'Bad (Quarantined)', value: learningStats.tiers.bad },
                {
                  label: `Judge (${learningStats.dailyJudgeCallsUsed}/${learningStats.judgeDailyCap})`,
                  value: `${learningStats.pendingJudgeCount} pending · ${learningStats.dpoPairCount} DPO`,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl border border-white/8 bg-[#030712]/65 p-3"
                >
                  <p className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                    {card.label}
                  </p>
                  <p className="mt-1 font-mono-num text-sm font-semibold text-white">
                    {card.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'good', 'silver_unverified', 'medium', 'bad'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setLearningTier(tier)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  learningTier === tier
                    ? 'bg-[#00D9FF]/20 text-[#7DD3FC] border border-[#00D9FF]/40'
                    : 'bg-white/5 text-[#94A3B8] border border-white/10 hover:text-white'
                }`}
              >
                {tier === 'all' ? 'All' : tier}
              </button>
            ))}
          </div>

          {learningSamples.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">
              No tracked samples found for this filter yet. Evaluate a project repository to populate this queue.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {learningSamples.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#030712]/65 p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-white">
                      {s.title || s.githubUrl || s.id}
                    </p>
                    <p className="mt-0.5 font-mono-num text-[11px] text-[#94A3B8]">
                      tier: <span className="text-[#7DD3FC]">{s.tier}</span> · judge:{' '}
                      <span>{s.judgeStatus}</span> · score:{' '}
                      <span>{s.report?.overallScore ?? 0}</span> · quality:{' '}
                      <span>{s.qualityScore}</span> · grounding:{' '}
                      <span>{Math.round((s.studentGroundingRate ?? 1) * 100)}%</span> · {s.model}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={learningBusy}
                      onClick={() => void handleReviewSample(s.id, 'approved')}
                      className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      Approve Gold
                    </button>
                    <button
                      type="button"
                      disabled={learningBusy}
                      onClick={() => void handleReviewSample(s.id, 'rejected')}
                      className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      Reject Bad
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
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
