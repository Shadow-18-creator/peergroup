/**
 * Modular Payment Provider abstraction.
 * Currently backed by a deterministic mock provider; designed so Stripe Checkout,
 * Stripe Connect, or Paddle can be swapped in without changing UI components.
 */

export type PlanTierId = 'Free' | 'Plus' | 'Pro';

export interface PaymentCheckoutRequest {
  itemId: string;
  itemTitle: string;
  itemType: 'Masterclass' | 'Private 1-on-1' | 'Plan Subscription';
  amountUsd: number;
  hostPeerId?: string;
  payerEmail: string;
  planTier: PlanTierId;
}

export interface PaymentCheckoutResult {
  success: boolean;
  transactionId: string;
  grossUsd: number;
  commissionRate: number;
  commissionUsd: number;
  netHostUsd: number;
  confirmedAt: string;
  providerName: string;
  error?: string;
}

export interface RefundRequest {
  transactionId: string;
  amountUsd: number;
  reason: string;
}

export interface RefundResult {
  success: boolean;
  refundId: string;
  refundedUsd: number;
  processedAt: string;
}

export interface PayoutRequest {
  peerId: string;
  amountUsd: number;
  destinationLabel: string;
}

export interface PayoutResult {
  success: boolean;
  payoutId: string;
  amountUsd: number;
  estimatedArrival: string;
}

export interface PaymentProvider {
  readonly name: string;
  getCommissionRate(planTier: PlanTierId): number;
  processCheckout(req: PaymentCheckoutRequest): Promise<PaymentCheckoutResult>;
  processRefund(req: RefundRequest): Promise<RefundResult>;
  requestPayout(req: PayoutRequest): Promise<PayoutResult>;
}

export const PLAN_COMMISSION_RATES: Record<PlanTierId, number> = {
  Free: 0.12,
  Plus: 0.08,
  Pro: 0.04,
};

export function getCommissionRateForPlan(planTier: PlanTierId): number {
  return PLAN_COMMISSION_RATES[planTier] ?? 0.12;
}

export function calculateCommissionSplit(
  grossUsd: number,
  planTier: PlanTierId
): { commissionRate: number; commissionUsd: number; netHostUsd: number } {
  const commissionRate = getCommissionRateForPlan(planTier);
  const safeGross = Math.max(0, Number.isFinite(grossUsd) ? grossUsd : 0);
  const commissionUsd = Math.round(safeGross * commissionRate * 100) / 100;
  const netHostUsd = Math.round((safeGross - commissionUsd) * 100) / 100;
  return { commissionRate, commissionUsd, netHostUsd };
}

export const mockPaymentProvider: PaymentProvider = {
  name: 'Mock Payment Gateway (Stripe-ready)',

  getCommissionRate(planTier: PlanTierId): number {
    return getCommissionRateForPlan(planTier);
  },

  async processCheckout(req: PaymentCheckoutRequest): Promise<PaymentCheckoutResult> {
    if (req.amountUsd < 0) {
      return {
        success: false,
        transactionId: '',
        grossUsd: 0,
        commissionRate: 0,
        commissionUsd: 0,
        netHostUsd: 0,
        confirmedAt: new Date().toISOString(),
        providerName: this.name,
        error: 'Payment amount must be zero or positive.',
      };
    }

    // Short simulated processing latency for realistic loading UI
    await new Promise((resolve) => setTimeout(resolve, 260));

    const split = calculateCommissionSplit(req.amountUsd, req.planTier);
    return {
      success: true,
      transactionId: `pg_pay_${Date.now().toString(36)}`,
      grossUsd: req.amountUsd,
      commissionRate: split.commissionRate,
      commissionUsd: split.commissionUsd,
      netHostUsd: split.netHostUsd,
      confirmedAt: new Date().toISOString(),
      providerName: this.name,
    };
  },

  async processRefund(req: RefundRequest): Promise<RefundResult> {
    await new Promise((resolve) => setTimeout(resolve, 180));
    return {
      success: true,
      refundId: `pg_ref_${Date.now().toString(36)}`,
      refundedUsd: Math.max(0, req.amountUsd),
      processedAt: new Date().toISOString(),
    };
  },

  async requestPayout(req: PayoutRequest): Promise<PayoutResult> {
    await new Promise((resolve) => setTimeout(resolve, 220));
    return {
      success: true,
      payoutId: `pg_out_${Date.now().toString(36)}`,
      amountUsd: Math.max(0, req.amountUsd),
      estimatedArrival: '2–3 business days',
    };
  },
};
