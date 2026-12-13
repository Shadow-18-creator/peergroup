import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_COMMISSION_RATES,
  calculateCommissionSplit,
  getCommissionRateForPlan,
  mockPaymentProvider,
} from '../services/paymentProvider';
import type { PlanTierId } from '../services/paymentProvider';
import { PREMIUM_PLANS } from './phase3';

const PLAN_TIERS: PlanTierId[] = ['Free', 'Plus', 'Pro'];

test('plan commission rates are 12% / 8% / 4% with a Free fallback for unknown tiers', () => {
  assert.deepEqual(PLAN_COMMISSION_RATES, { Free: 0.12, Plus: 0.08, Pro: 0.04 });
  assert.equal(getCommissionRateForPlan('Free'), 0.12);
  assert.equal(getCommissionRateForPlan('Plus'), 0.08);
  assert.equal(getCommissionRateForPlan('Pro'), 0.04);
  assert.equal(getCommissionRateForPlan('Enterprise' as PlanTierId), 0.12);
  assert.equal(mockPaymentProvider.getCommissionRate('Pro'), 0.04);
});

test('premium plan specs stay consistent with the commission charged at checkout', () => {
  assert.deepEqual(
    PREMIUM_PLANS.map((plan) => plan.id),
    PLAN_TIERS
  );
  assert.deepEqual(
    PREMIUM_PLANS.map((plan) => plan.priceMonthlyUsd),
    [0, 14, 32]
  );
  assert.equal(PREMIUM_PLANS.filter((plan) => plan.highlighted).length, 1);
  assert.equal(PREMIUM_PLANS.find((plan) => plan.highlighted)?.id, 'Plus');

  const roomSizes = PREMIUM_PLANS.map((plan) => plan.maxRoomSize);
  assert.deepEqual(roomSizes, [...roomSizes].sort((a, b) => a - b));

  for (const plan of PREMIUM_PLANS) {
    const rate = getCommissionRateForPlan(plan.id);
    assert.equal(rate, PLAN_COMMISSION_RATES[plan.id]);
    assert.ok(
      plan.commissionLabel.includes(`${Math.round(rate * 100)}%`),
      `${plan.id} commission label does not match ${rate}`
    );
    assert.equal(
      calculateCommissionSplit(100, plan.id).commissionUsd,
      Math.round(rate * 100)
    );
  }
});

test('calculateCommissionSplit rounds to cents and never returns a negative payout', () => {
  assert.deepEqual(calculateCommissionSplit(100, 'Free'), {
    commissionRate: 0.12,
    commissionUsd: 12,
    netHostUsd: 88,
  });
  assert.deepEqual(calculateCommissionSplit(100, 'Plus'), {
    commissionRate: 0.08,
    commissionUsd: 8,
    netHostUsd: 92,
  });
  assert.deepEqual(calculateCommissionSplit(100, 'Pro'), {
    commissionRate: 0.04,
    commissionUsd: 4,
    netHostUsd: 96,
  });

  const freeRounded = calculateCommissionSplit(29.99, 'Free');
  assert.equal(freeRounded.commissionUsd, 3.6);
  assert.equal(freeRounded.netHostUsd, 26.39);

  const plusRounded = calculateCommissionSplit(19.99, 'Plus');
  assert.equal(plusRounded.commissionUsd, 1.6);
  assert.equal(plusRounded.netHostUsd, 18.39);

  assert.deepEqual(calculateCommissionSplit(0, 'Pro'), {
    commissionRate: 0.04,
    commissionUsd: 0,
    netHostUsd: 0,
  });
  assert.deepEqual(calculateCommissionSplit(-50, 'Plus'), {
    commissionRate: 0.08,
    commissionUsd: 0,
    netHostUsd: 0,
  });
  assert.deepEqual(calculateCommissionSplit(Number.NaN, 'Pro'), {
    commissionRate: 0.04,
    commissionUsd: 0,
    netHostUsd: 0,
  });
  assert.deepEqual(calculateCommissionSplit(Number.POSITIVE_INFINITY, 'Free'), {
    commissionRate: 0.12,
    commissionUsd: 0,
    netHostUsd: 0,
  });
});

test('mockPaymentProvider.checkout applies the plan commission and returns a receipt', async () => {
  const result = await mockPaymentProvider.processCheckout({
    itemId: 'mc-react-architecture',
    itemTitle: 'Production React & TypeScript Architecture',
    itemType: 'Masterclass',
    amountUsd: 100,
    hostPeerId: 'peer-arjun',
    payerEmail: 'peer@example.com',
    planTier: 'Plus',
  });

  assert.equal(result.success, true);
  assert.equal(result.grossUsd, 100);
  assert.equal(result.commissionRate, 0.08);
  assert.equal(result.commissionUsd, 8);
  assert.equal(result.netHostUsd, 92);
  assert.match(result.transactionId, /^pg_pay_[a-z0-9]+$/);
  assert.equal(result.providerName, mockPaymentProvider.name);
  assert.equal(Number.isFinite(Date.parse(result.confirmedAt)), true);
  assert.equal(result.error, undefined);
});

test('mockPaymentProvider.checkout rejects negative amounts without charging', async () => {
  const rejected = await mockPaymentProvider.processCheckout({
    itemId: 'priv-maya-figma',
    itemTitle: 'Portfolio & UI Critique 1-on-1',
    itemType: 'Private 1-on-1',
    amountUsd: -1,
    payerEmail: 'peer@example.com',
    planTier: 'Pro',
  });

  assert.equal(rejected.success, false);
  assert.equal(rejected.error, 'Payment amount must be zero or positive.');
  assert.equal(rejected.transactionId, '');
  assert.equal(rejected.grossUsd, 0);
  assert.equal(rejected.commissionRate, 0);
  assert.equal(rejected.commissionUsd, 0);
  assert.equal(rejected.netHostUsd, 0);

  const freeCheckout = await mockPaymentProvider.processCheckout({
    itemId: 'mc-design-systems',
    itemTitle: 'Design Systems Studio',
    itemType: 'Masterclass',
    amountUsd: 0,
    payerEmail: 'peer@example.com',
    planTier: 'Free',
  });
  assert.equal(freeCheckout.success, true);
  assert.equal(freeCheckout.grossUsd, 0);
  assert.equal(freeCheckout.commissionUsd, 0);
  assert.equal(freeCheckout.netHostUsd, 0);
});

test('mockPaymentProvider refunds clamp negative amounts and stay idempotent in shape', async () => {
  const negative = await mockPaymentProvider.processRefund({
    transactionId: 'pg_pay_abc',
    amountUsd: -5,
    reason: 'duplicate charge',
  });
  assert.equal(negative.success, true);
  assert.equal(negative.refundedUsd, 0);
  assert.match(negative.refundId, /^pg_ref_[a-z0-9]+$/);
  assert.equal(Number.isFinite(Date.parse(negative.processedAt)), true);

  const normal = await mockPaymentProvider.processRefund({
    transactionId: 'pg_pay_abc',
    amountUsd: 20,
    reason: 'session cancelled',
  });
  assert.equal(normal.refundedUsd, 20);
});

test('mockPaymentProvider payouts clamp negative amounts and report an arrival window', async () => {
  const payout = await mockPaymentProvider.requestPayout({
    peerId: 'peer-arjun',
    amountUsd: -10,
    destinationLabel: 'Bank •••• 4242',
  });

  assert.equal(payout.success, true);
  assert.equal(payout.amountUsd, 0);
  assert.match(payout.payoutId, /^pg_out_[a-z0-9]+$/);
  assert.match(payout.estimatedArrival, /business days/);

  const positive = await mockPaymentProvider.requestPayout({
    peerId: 'peer-arjun',
    amountUsd: 125.5,
    destinationLabel: 'Bank •••• 4242',
  });
  assert.equal(positive.amountUsd, 125.5);
});
