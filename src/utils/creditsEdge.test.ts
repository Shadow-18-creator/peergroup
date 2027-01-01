import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateProjectTechnicalCredits,
  calculateProjectTechnicalDelta,
  calculateSessionTeachingCredits,
  getUnlockedRoomMilestones,
  ROOM_MILESTONE_TIERS,
} from '../server/credits.ts';

test('calculateProjectTechnicalCredits enforces exact score tier boundaries and non-finite guards', () => {
  assert.equal(calculateProjectTechnicalCredits(Number.NaN), 0);
  assert.equal(calculateProjectTechnicalCredits(Number.POSITIVE_INFINITY), 0);
  assert.equal(calculateProjectTechnicalCredits(Number.NEGATIVE_INFINITY), 0);
  assert.equal(calculateProjectTechnicalCredits(-10), 0);
  assert.equal(calculateProjectTechnicalCredits(0), 0);
  assert.equal(calculateProjectTechnicalCredits(39.99), 0);
  assert.equal(calculateProjectTechnicalCredits(40), 10);
  assert.equal(calculateProjectTechnicalCredits(59.99), 10);
  assert.equal(calculateProjectTechnicalCredits(60), 15);
  assert.equal(calculateProjectTechnicalCredits(74.99), 15);
  assert.equal(calculateProjectTechnicalCredits(75), 30);
  assert.equal(calculateProjectTechnicalCredits(89.99), 30);
  assert.equal(calculateProjectTechnicalCredits(90), 50);
  assert.equal(calculateProjectTechnicalCredits(100), 50);
});

test('calculateProjectTechnicalDelta awards only positive upgrades and clamps invalid prior totals', () => {
  // First-time evaluation
  assert.equal(calculateProjectTechnicalDelta(49, 0), 10);
  assert.equal(calculateProjectTechnicalDelta(65, 0), 15);
  assert.equal(calculateProjectTechnicalDelta(78, 0), 30);
  assert.equal(calculateProjectTechnicalDelta(92, 0), 50);

  // Re-evaluation upgrades
  assert.equal(calculateProjectTechnicalDelta(78, 15), 15); // 30 - 15
  assert.equal(calculateProjectTechnicalDelta(95, 30), 20); // 50 - 30

  // Same tier or downgrade awards 0 (never negative)
  assert.equal(calculateProjectTechnicalDelta(75, 30), 0);
  assert.equal(calculateProjectTechnicalDelta(50, 30), 0);
  assert.equal(calculateProjectTechnicalDelta(20, 15), 0);

  // Invalid / negative previously awarded points clamp to 0
  assert.equal(calculateProjectTechnicalDelta(60, -25), 15);
  assert.equal(calculateProjectTechnicalDelta(60, Number.NaN), 15);
});

test('calculateSessionTeachingCredits enforces minimum review count and rating bonuses', () => {
  assert.equal(calculateSessionTeachingCredits(0, 5.0), 0);
  assert.equal(calculateSessionTeachingCredits(-1, 5.0), 0);
  assert.equal(calculateSessionTeachingCredits(Number.NaN, 5.0), 0);

  assert.equal(calculateSessionTeachingCredits(1, 0), 5);
  assert.equal(calculateSessionTeachingCredits(1, 3.99), 5);
  assert.equal(calculateSessionTeachingCredits(1, 4.0), 10);
  assert.equal(calculateSessionTeachingCredits(5, 4.49), 10);
  assert.equal(calculateSessionTeachingCredits(2, 4.5), 15);
  assert.equal(calculateSessionTeachingCredits(2, 4.79), 15);
  assert.equal(calculateSessionTeachingCredits(3, 4.8), 20);
  assert.equal(calculateSessionTeachingCredits(10, 5.0), 20);
});

test('getUnlockedRoomMilestones returns exact cumulative tiers at thresholds', () => {
  assert.equal(getUnlockedRoomMilestones(0).length, 0);
  assert.equal(getUnlockedRoomMilestones(49).length, 0);

  const at50 = getUnlockedRoomMilestones(50);
  assert.deepEqual(at50.map((t) => t.threshold), [50]);

  const at199 = getUnlockedRoomMilestones(199);
  assert.deepEqual(at199.map((t) => t.threshold), [50, 100]);

  const at1000 = getUnlockedRoomMilestones(1000);
  assert.equal(at1000.length, ROOM_MILESTONE_TIERS.length);
  assert.deepEqual(at1000.map((t) => t.points), [12, 25, 50, 100, 200]);
});
