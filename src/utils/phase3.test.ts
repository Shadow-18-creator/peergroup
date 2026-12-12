import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRefundAmount,
  computeEarnedBadges,
  computeReputationScore,
  computeSkillProgress,
  summarizeEarnings,
  validateMasterclassForm,
  SEED_LEARNING_GOALS,
  SEED_TRANSACTIONS,
} from './phase3';
import { calculateCommissionSplit } from '../services/paymentProvider';

test('validateMasterclassForm rejects missing required fields and accepts valid masterclass', () => {
  const invalid = validateMasterclassForm({
    title: 'Hi',
    description: 'Too short',
    coverImage: '',
    topic: '',
    skillLevel: 'Beginner',
    learningOutcomesText: '',
    date: '',
    time: '',
    durationMinutes: 10,
    maxSeats: 1,
    priceUsd: 2,
    resourcesText: '',
    cancellationPolicy: 'None',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.priceUsd);
  assert.ok(invalid.errors.learningOutcomesText);

  const valid = validateMasterclassForm({
    title: 'Modern TypeScript Patterns',
    description: 'Hands-on peer workshop covering strict typing and state modeling.',
    coverImage: '',
    topic: 'TypeScript',
    skillLevel: 'Intermediate',
    learningOutcomesText: 'Build type-safe hooks\nRefactor state reducers',
    date: '2026-12-22',
    time: '15:00',
    durationMinutes: 90,
    maxSeats: 20,
    priceUsd: 35,
    resourcesText: 'Starter repo',
    cancellationPolicy: 'Full refund up to 24 hours before start.',
  });
  assert.equal(valid.valid, true);
});

test('calculateRefundAmount applies full, partial, and zero refund windows accurately', () => {
  const full = calculateRefundAmount(40, 30, 24);
  assert.equal(full.refundUsd, 40);
  assert.equal(full.percentage, 100);

  const partial = calculateRefundAmount(40, 12, 24);
  assert.equal(partial.refundUsd, 20);
  assert.equal(partial.percentage, 50);

  const expired = calculateRefundAmount(40, 0, 24);
  assert.equal(expired.refundUsd, 0);
});

test('calculateCommissionSplit adjusts platform fee by plan tier', () => {
  const free = calculateCommissionSplit(100, 'Free');
  assert.equal(free.commissionUsd, 12);
  assert.equal(free.netHostUsd, 88);

  const plus = calculateCommissionSplit(100, 'Plus');
  assert.equal(plus.commissionUsd, 8);
  assert.equal(plus.netHostUsd, 92);

  const pro = calculateCommissionSplit(100, 'Pro');
  assert.equal(pro.commissionUsd, 4);
  assert.equal(pro.netHostUsd, 96);
});

test('computeReputationScore and computeEarnedBadges reflect real peer activity', () => {
  const score = computeReputationScore({
    averageRating: 4.9,
    sessionsHosted: 10,
    sessionsJoined: 8,
    followersCount: 12,
  });
  assert.ok(score >= 70 && score <= 100);

  const badges = computeEarnedBadges({
    sessionsHosted: 3,
    sessionsJoined: 6,
    masterclassesHosted: 1,
    communityPosts: 2,
    streakDays: 6,
    reviewsReceived: 2,
  });
  assert.ok(badges.includes('First Session'));
  assert.ok(badges.includes('Consistent Learner'));
  assert.ok(badges.includes('Masterclass Host'));
  assert.ok(badges.includes('Knowledge Sharer'));
});

test('computeSkillProgress and summarizeEarnings compute deterministic aggregates', () => {
  const skills = computeSkillProgress(SEED_LEARNING_GOALS);
  assert.equal(skills.length, 3);
  const tsSkill = skills.find((s) => s.skill === 'TypeScript');
  assert.equal(tsSkill?.percentage, 60);

  const summary = summarizeEarnings(SEED_TRANSACTIONS);
  assert.equal(summary.completedCount, 4);
  assert.ok(summary.totalNetUsd > 400);
  assert.equal(summary.pendingNetUsd, 30.8);
  assert.ok(summary.monthly.length >= 3);
});
