import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORY_BEATS,
  HOW_IT_WORKS_STEPS,
  SESSION_TYPES,
  PARTICIPATION_OPTIONS,
  computeStoryProgress,
  computeBeatTargetScrollY,
  validateEarlyAccessEmail,
  getModalContextCopy,
  getParticipationLabel,
} from './peergroup';

test('computeStoryProgress clamps at bounds and maps to three story beats', () => {
  const before = computeStoryProgress(0, 900, 2700, 900);
  assert.equal(before.progress, 0);
  assert.equal(before.activeBeat, 0);

  const mid = computeStoryProgress(1800, 900, 2700, 900);
  assert.equal(mid.progress, 0.5);
  assert.equal(mid.activeBeat, 1);

  const nearEnd = computeStoryProgress(2600, 900, 2700, 900);
  assert.equal(nearEnd.activeBeat, 2);

  const past = computeStoryProgress(4500, 900, 2700, 900);
  assert.equal(past.progress, 1);
  assert.equal(past.activeBeat, 2);
});

test('computeBeatTargetScrollY returns scroll coordinates that map back to the requested beat', () => {
  const sectionTop = 900;
  const sectionHeight = 2700;
  const viewportHeight = 900;

  for (const beat of [0, 1, 2] as const) {
    const targetY = computeBeatTargetScrollY(beat, sectionTop, sectionHeight, viewportHeight);
    const result = computeStoryProgress(targetY, sectionTop, sectionHeight, viewportHeight);
    assert.equal(result.activeBeat, beat);
  }
});

test('validateEarlyAccessEmail rejects empty and malformed emails and normalizes valid ones', () => {
  const empty = validateEarlyAccessEmail('   ');
  assert.equal(empty.valid, false);
  assert.ok(empty.error);

  const malformed = validateEarlyAccessEmail('not-an-email');
  assert.equal(malformed.valid, false);
  assert.ok(malformed.error);

  const valid = validateEarlyAccessEmail('  Arjun.Mehta@PeerGroup.io  ');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedEmail, 'arjun.mehta@peergroup.io');
  assert.equal(valid.error, undefined);
});

test('getModalContextCopy uses flexible peer participation defaults without Teacher/Student roles', () => {
  assert.equal(getModalContextCopy('share').defaultFocus, 'share');
  assert.equal(getModalContextCopy('share').title, 'Share what you know');
  assert.equal(getModalContextCopy('live-session').title, 'JavaScript for Beginners');
  assert.equal(getModalContextCopy('login').defaultFocus, 'both');
  assert.equal(getModalContextCopy('signup').defaultFocus, 'both');
  assert.equal(getParticipationLabel('learn'), 'Learn from peers');
  assert.equal(getParticipationLabel('share'), 'Share what I know');
  assert.equal(getParticipationLabel('both'), 'Both');
});

test('domain content collections have exact expected counts and peer-to-peer copy', () => {
  assert.equal(STORY_BEATS.length, 3);
  assert.equal(HOW_IT_WORKS_STEPS.length, 3);
  assert.equal(SESSION_TYPES.length, 4);
  assert.equal(PARTICIPATION_OPTIONS.length, 3);
  for (const opt of PARTICIPATION_OPTIONS) {
    assert.equal(/\b(teacher|student)\b/i.test(opt.label), false);
    assert.equal(/\b(teacher|student)\b/i.test(opt.description), false);
  }
});
