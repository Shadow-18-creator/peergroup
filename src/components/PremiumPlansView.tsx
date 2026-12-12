import { useState } from 'react';
import { Check, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type { PlanTierId } from '../services/paymentProvider';
import { PREMIUM_PLANS } from '../utils/phase3';

interface PremiumPlansViewProps {
  currentPlan: PlanTierId;
  onRefreshWorkspace: () => Promise<void>;
}

export function PremiumPlansView({
  currentPlan,
  onRefreshWorkspace,
}: PremiumPlansViewProps) {
  const [switchingTo, setSwitchingTo] = useState<PlanTierId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelectPlan = async (planId: PlanTierId) => {
    if (planId === currentPlan) return;
    setSwitchingTo(planId);
    setError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        tier: PlanTierId;
        receiptNumber?: string;
      }>('/api/subscriptions/checkout', {
        method: 'POST',
        body: { tier: planId },
      });
      await onRefreshWorkspace();
      setNotice(
        `Your Peer account is now on PeerGroup ${planId}${
          res.receiptNumber ? ` (Receipt ${res.receiptNumber})` : ''
        }. Updated commission rate and room limits are active immediately.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to switch plan right now.'
      );
    } finally {
      setSwitchingTo(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
          Flexible peer memberships
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Premium plans
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#94A3B8]">
          Start free forever, or unlock larger study rooms, deeper learning analytics, priority discovery, and lower host commission rates.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-100"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-200 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {PREMIUM_PLANS.map((plan) => {
          const isCurrent = currentPlan === plan.id;
          const isLoading = switchingTo === plan.id;
          return (
            <article
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 sm:p-7 ${
                plan.highlighted
                  ? 'border-[#00D9FF]/60 bg-gradient-to-b from-[#081A36] to-[#071022] shadow-[0_0_40px_rgba(0,217,255,0.12)]'
                  : 'border-white/10 bg-[#071022]/85'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-white">
                    {plan.name}
                  </h2>
                  {plan.highlighted && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00D9FF]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Popular
                    </span>
                  )}
                </div>

                <p className="mt-3 font-mono-num text-3xl font-bold text-white">
                  {plan.priceLabel}
                </p>
                <p className="mt-1 text-xs font-medium text-[#7DD3FC]">
                  {plan.commissionLabel} · Up to {plan.maxRoomSize} peers/room
                </p>
                <p className="mt-3 text-xs leading-relaxed text-[#94A3B8]">
                  {plan.tagline}
                </p>

                <ul className="mt-5 space-y-2.5 border-t border-white/10 pt-5 text-xs text-[#E2E8F0]">
                  {plan.benefits.map((benefit) => (
                    <li key={benefit} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00D9FF]"
                        aria-hidden="true"
                      />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || Boolean(switchingTo)}
                onClick={() => handleSelectPlan(plan.id)}
                className={`mt-6 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                  isCurrent
                    ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : plan.highlighted
                    ? 'bg-[#00D9FF] text-[#030712] hover:bg-[#3CE3FF]'
                    : 'border border-white/15 bg-white/[0.05] text-white hover:border-[#00D9FF]/60'
                }`}
              >
                {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {isCurrent
                    ? 'Current plan'
                    : isLoading
                    ? 'Updating plan…'
                    : plan.priceMonthlyUsd === 0
                    ? 'Switch to Free'
                    : `Choose ${plan.name}`}
                </span>
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
