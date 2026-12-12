import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateProjectTechnicalCredits,
  calculateProjectTechnicalDelta,
  calculateSessionTeachingCredits,
  getUnlockedRoomMilestones,
} from '../server/credits.ts';

test('calculateProjectTechnicalCredits enforces anti-spam threshold and tiers', () => {
  assert.equal(calculateProjectTechnicalCredits(0), 0);
  assert.equal(calculateProjectTechnicalCredits(39), 0);
  assert.equal(calculateProjectTechnicalCredits(40), 10);
  assert.equal(calculateProjectTechnicalCredits(59), 10);
  assert.equal(calculateProjectTechnicalCredits(60), 15);
  assert.equal(calculateProjectTechnicalCredits(74), 15);
  assert.equal(calculateProjectTechnicalCredits(75), 30);
  assert.equal(calculateProjectTechnicalCredits(89), 30);
  assert.equal(calculateProjectTechnicalCredits(90), 50);
  assert.equal(calculateProjectTechnicalCredits(100), 50);
});

test('calculateProjectTechnicalDelta awards only positive upgrade difference on re-evaluation', () => {
  assert.equal(calculateProjectTechnicalDelta(49, 0), 10);
  assert.equal(calculateProjectTechnicalDelta(70, 10), 5);
  assert.equal(calculateProjectTechnicalDelta(75, 15), 15);
  assert.equal(calculateProjectTechnicalDelta(92, 30), 20);
  assert.equal(calculateProjectTechnicalDelta(50, 30), 0);
  assert.equal(calculateProjectTechnicalDelta(70, 15), 0);
});

test('calculateSessionTeachingCredits requires reviews and scales with rating', () => {
  assert.equal(calculateSessionTeachingCredits(0, 5.0), 0);
  assert.equal(calculateSessionTeachingCredits(2, 3.5), 5);
  assert.equal(calculateSessionTeachingCredits(2, 4.0), 10);
  assert.equal(calculateSessionTeachingCredits(3, 4.5), 15);
  assert.equal(calculateSessionTeachingCredits(5, 4.9), 20);
});

test('getUnlockedRoomMilestones unlocks 50/100/200/500/1000 tiers accurately', () => {
  assert.equal(getUnlockedRoomMilestones(49).length, 0);
  assert.deepEqual(
    getUnlockedRoomMilestones(50).map((m) => m.threshold),
    [50]
  );
  assert.deepEqual(
    getUnlockedRoomMilestones(250).map((m) => m.threshold),
    [50, 100, 200]
  );
  assert.deepEqual(
    getUnlockedRoomMilestones(1000).map((m) => m.threshold),
    [50, 100, 200, 500, 1000]
  );
});
