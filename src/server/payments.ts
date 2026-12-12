import Stripe from 'stripe';
import crypto from 'node:crypto';
import {
  getCommissionRateForPlan,
  type PlanTierId,
} from '../services/paymentProvider.ts';

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

const stripeClient = stripeSecretKey
  ? new Stripe(stripeSecretKey)
  : null;

export function isStripeLiveConfigured(): boolean {
  return Boolean(stripeClient);
}

export interface ServerCheckoutParams {
  itemType: 'Masterclass' | 'Private 1-on-1' | 'Subscription';
  itemTitle: string;
  amountUsd: number;
  hostPlanTier: PlanTierId;
  payerEmail: string;
  metadata: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
}

export interface ServerCheckoutResult {
  mode: 'stripe' | 'test-ledger';
  checkoutUrl?: string;
  stripeSessionId: string;
  paymentIntentId: string;
  receiptNumber: string;
  grossUsd: number;
  commissionUsd: number;
  netUsd: number;
  status: 'completed' | 'pending';
}

export function computePaymentSplit(
  grossUsd: number,
  planTier: PlanTierId,
  itemType: 'Masterclass' | 'Private 1-on-1' | 'Subscription'
): { commissionUsd: number; netUsd: number } {
  const safeGross = Math.max(0, Math.round(grossUsd * 100) / 100);
  if (itemType === 'Subscription') {
    return { commissionUsd: 0, netUsd: safeGross };
  }
  const rate = getCommissionRateForPlan(planTier);
  const commissionUsd = Math.round(safeGross * rate * 100) / 100;
  const netUsd = Math.round((safeGross - commissionUsd) * 100) / 100;
  return { commissionUsd, netUsd };
}

export async function createServerCheckout(
  params: ServerCheckoutParams
): Promise<ServerCheckoutResult> {
  const { commissionUsd, netUsd } = computePaymentSplit(
    params.amountUsd,
    params.hostPlanTier,
    params.itemType
  );
  const receiptNumber = `PG-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  if (stripeClient && params.amountUsd > 0) {
    const session = await stripeClient.checkout.sessions.create({
      mode: 'payment',
      customer_email: params.payerEmail,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: Math.round(params.amountUsd * 100),
            product_data: {
              name: params.itemTitle,
              description: `PeerGroup ${params.itemType}`,
            },
          },
        },
      ],
      metadata: {
        ...params.metadata,
        receiptNumber,
      },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    });

    return {
      mode: 'stripe',
      checkoutUrl: session.url || undefined,
      stripeSessionId: session.id,
      paymentIntentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : `pi_${session.id.slice(-12)}`,
      receiptNumber,
      grossUsd: params.amountUsd,
      commissionUsd,
      netUsd,
      status: 'pending',
    };
  }

  // Server-authoritative test-mode ledger when STRIPE_SECRET_KEY is not configured
  const suffix = crypto.randomBytes(6).toString('hex');
  return {
    mode: 'test-ledger',
    stripeSessionId: `cs_test_${suffix}`,
    paymentIntentId: `pi_test_${suffix}`,
    receiptNumber,
    grossUsd: params.amountUsd,
    commissionUsd,
    netUsd,
    status: 'completed',
  };
}

export async function issueServerRefund(params: {
  paymentIntentId: string | null;
  refundUsd: number;
}): Promise<{ refundId: string; status: 'refunded' }> {
  if (
    stripeClient &&
    params.paymentIntentId &&
    !params.paymentIntentId.startsWith('pi_test_') &&
    params.refundUsd > 0
  ) {
    const refund = await stripeClient.refunds.create({
      payment_intent: params.paymentIntentId,
      amount: Math.round(params.refundUsd * 100),
    });
    return { refundId: refund.id, status: 'refunded' };
  }

  return {
    refundId: `re_test_${crypto.randomBytes(5).toString('hex')}`,
    status: 'refunded',
  };
}

export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): Stripe.Event | null {
  if (!stripeClient || !stripeWebhookSecret || !signatureHeader) {
    return null;
  }
  return stripeClient.webhooks.constructEvent(
    rawBody,
    signatureHeader,
    stripeWebhookSecret
  );
}
