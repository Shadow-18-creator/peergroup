import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  DollarSign,
  Loader2,
  Wallet,
} from 'lucide-react';
import {
  getCommissionRateForPlan,
  mockPaymentProvider,
  type PlanTierId,
} from '../services/paymentProvider';
import {
  summarizeEarnings,
  type EarningTransaction,
  type MasterclassItem,
  type PrivateBooking,
} from '../utils/phase3';

interface EarningsViewProps {
  userId: string;
  planTier: PlanTierId;
  transactions: readonly EarningTransaction[];
  upcomingPaidMasterclasses: readonly MasterclassItem[];
  upcomingPrivateBookings: readonly PrivateBooking[];
  onUpgradePlan: () => void;
}

export function EarningsView({
  userId,
  planTier,
  transactions,
  upcomingPaidMasterclasses,
  upcomingPrivateBookings,
  onUpgradePlan,
}: EarningsViewProps) {
  const [withdrawing, setWithdrawing] = useState(false);
  const [payoutBanner, setPayoutBanner] = useState<string | null>(null);
  const [withdrawnTotal, setWithdrawnTotal] = useState(0);

  const summary = summarizeEarnings(transactions);
  const commissionPct = Math.round(getCommissionRateForPlan(planTier) * 100);
  const availableToWithdraw = Math.max(
    0,
    Math.round((summary.totalNetUsd - withdrawnTotal) * 100) / 100
  );
  const maxMonthly = Math.max(
    1,
    ...summary.monthly.map((m) => m.netUsd)
  );

  const handleWithdraw = async () => {
    if (availableToWithdraw <= 0) return;
    setWithdrawing(true);
    const res = await mockPaymentProvider.requestPayout({
      peerId: userId,
      amountUsd: availableToWithdraw,
      destinationLabel: 'Connected Payout Account',
    });
    setWithdrawing(false);
    setWithdrawnTotal((prev) => prev + res.amountUsd);
    setPayoutBanner(
      `Payout transfer of $${res.amountUsd.toFixed(2)} scheduled (Ref ${res.payoutId}) · ${res.estimatedArrival}.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Host monetization overview
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Earnings dashboard
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Track paid masterclasses, 1-on-1 bookings, platform commission, and host payouts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onUpgradePlan}
            className="min-h-[42px] rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-[#E2E8F0] hover:border-[#00D9FF]/50 cursor-pointer"
          >
            {planTier} plan · {commissionPct}% fee
          </button>
          <button
            type="button"
            disabled={withdrawing || availableToWithdraw <= 0}
            onClick={handleWithdraw}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-45"
          >
            {withdrawing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wallet className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {withdrawing
                ? 'Submitting…'
                : `Withdraw $${availableToWithdraw.toFixed(2)}`}
            </span>
          </button>
        </div>
      </div>

      {payoutBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-100"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            {payoutBanner}
          </span>
          <button
            type="button"
            onClick={() => setPayoutBanner(null)}
            className="text-emerald-200 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
          <p className="text-xs text-[#94A3B8]">Total net earnings</p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-white">
            ${summary.totalNetUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-emerald-300">
            Available: ${availableToWithdraw.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
          <p className="text-xs text-[#94A3B8]">Pending earnings</p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-white">
            ${summary.pendingNetUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-[#7DD3FC]">Clears after session completion</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
          <p className="text-xs text-[#94A3B8]">Completed bookings</p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-white">
            {summary.completedCount}
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">Masterclasses & 1-on-1s</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-5">
          <p className="text-xs text-[#94A3B8]">Platform commission</p>
          <p className="mt-2 font-mono-num text-2xl font-bold text-white">
            ${summary.totalCommissionUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-[#7DD3FC]">
            Current rate: {commissionPct}% ({planTier})
          </p>
        </div>
      </div>

      {/* Monthly Earnings Chart + Upcoming Paid Sessions */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 xl:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">
              Earnings by month
            </h2>
            <span className="font-mono-num text-xs text-[#7DD3FC]">Net USD</span>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-4 items-end h-48">
            {summary.monthly.map((item) => {
              const heightPct = Math.max(
                14,
                Math.round((item.netUsd / maxMonthly) * 100)
              );
              return (
                <div
                  key={item.month}
                  className="flex h-full flex-col items-center justify-end gap-2"
                >
                  <span className="font-mono-num text-xs font-semibold text-white">
                    ${item.netUsd.toFixed(0)}
                  </span>
                  <div className="flex w-full max-w-[84px] flex-1 items-end rounded-xl bg-white/[0.04] p-1">
                    <div
                      className="w-full rounded-lg bg-gradient-to-t from-[#0284C7] to-[#00D9FF] transition-all"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-xs text-[#94A3B8]">
                    {item.month}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 xl:col-span-5">
          <h2 className="font-display text-base font-semibold text-white">
            Upcoming paid sessions
          </h2>
          <div className="mt-4 space-y-3 text-xs">
            {upcomingPaidMasterclasses.map((mc) => (
              <div
                key={mc.id}
                className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5"
              >
                <p className="font-semibold text-white">{mc.title}</p>
                <p className="mt-1 font-mono-num text-[#94A3B8]">
                  {mc.date} · {mc.seatsReserved}/{mc.maxSeats} seats · ${mc.priceUsd}/seat
                </p>
              </div>
            ))}
            {upcomingPrivateBookings.map((pb) => (
              <div
                key={pb.id}
                className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5"
              >
                <p className="font-semibold text-white">
                  {pb.topic} · with {pb.guestName}
                </p>
                <p className="mt-1 font-mono-num text-[#94A3B8]">
                  {pb.date} at {pb.time} · ${pb.priceUsd} · {pb.status}
                </p>
              </div>
            ))}
            {upcomingPaidMasterclasses.length === 0 &&
              upcomingPrivateBookings.length === 0 && (
                <p className="text-[#94A3B8]">
                  Host a paid masterclass or accept a 1-on-1 request to see upcoming paid sessions here.
                </p>
              )}
          </div>
        </section>
      </div>

      {/* Recent Transactions Table */}
      <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
            <DollarSign className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
            Recent transactions
          </h2>
          <span className="inline-flex items-center gap-1 text-xs text-[#7DD3FC]">
            Payment ledger <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-white/10 text-[#94A3B8]">
              <tr>
                <th className="pb-3 font-medium">Session</th>
                <th className="pb-3 font-medium">Type</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 text-right font-medium">Gross</th>
                <th className="pb-3 text-right font-medium">Fee</th>
                <th className="pb-3 text-right font-medium">Net</th>
                <th className="pb-3 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-3 font-medium text-white">
                    {tx.title}
                    <span className="block text-[11px] font-normal text-[#64748B]">
                      {tx.peerName}
                    </span>
                  </td>
                  <td className="py-3 text-[#CBD5E1]">{tx.type}</td>
                  <td className="py-3 font-mono-num text-[#94A3B8]">{tx.date}</td>
                  <td className="py-3 text-right font-mono-num text-[#CBD5E1]">
                    ${tx.grossUsd.toFixed(2)}
                  </td>
                  <td className="py-3 text-right font-mono-num text-[#94A3B8]">
                    -${tx.commissionUsd.toFixed(2)}
                  </td>
                  <td className="py-3 text-right font-mono-num font-semibold text-white">
                    ${tx.netUsd.toFixed(2)}
                  </td>
                  <td className="py-3 text-right">
                    <span
                      className={`font-semibold ${
                        tx.status === 'completed'
                          ? 'text-emerald-300'
                          : tx.status === 'pending'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {tx.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
