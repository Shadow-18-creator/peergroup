import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEED_PEERS,
  calculateProfileCompletion,
  createInitialUserProfile,
  getInitials,
} from './phase2';

test('getInitials derives one or two uppercase initials and falls back to PG', () => {
  assert.equal(getInitials('Riya Kapoor'), 'RK');
  assert.equal(getInitials('Maya Lin Chen'), 'MC');
  assert.equal(getInitials('Riya'), 'RI');
  assert.equal(getInitials('Arjun (Peer Host)'), 'AR');
  assert.equal(getInitials(''), 'PG');
  assert.equal(getInitials('   '), 'PG');
});

test('createInitialUserProfile builds a fresh starter profile from the email local part', () => {
  const profile = createInitialUserProfile('alex.rivera@example.com');

  assert.equal(profile.id, 'peer-self');
  assert.equal(profile.email, 'alex.rivera@example.com');
  assert.equal(profile.name, 'Alex Rivera');
  assert.equal(profile.participationFocus, 'both');
  assert.deepEqual(profile.skillsToLearn, []);
  assert.deepEqual(profile.skillsToShare, []);
  assert.equal(profile.skillLevel, 'Beginner');
  assert.equal(profile.sessionsHosted, 0);
  assert.equal(profile.sessionsAttended, 0);
  assert.deepEqual(profile.badges, ['Founding Peer']);
  assert.equal(profile.onboardingCompleted, false);
  assert.equal(calculateProfileCompletion(profile), 44);
});

test('createInitialUserProfile honours participation focus and the returning-demo variant', () => {
  const sharer = createInitialUserProfile('sofia_alvarez@example.com', 'share');
  assert.equal(sharer.name, 'Sofia Alvarez');
  assert.equal(sharer.participationFocus, 'share');

  const nameless = createInitialUserProfile('@example.com');
  assert.equal(nameless.name, 'Peer');

  const returning = createInitialUserProfile('alex@example.com', 'learn', true);
  assert.equal(returning.participationFocus, 'learn');
  assert.equal(returning.onboardingCompleted, true);
  assert.ok(returning.skillsToLearn.length > 0);
  assert.ok(returning.skillsToShare.length > 0);
  assert.equal(returning.sessionsHosted, 3);
  assert.ok(returning.badges.includes('Early Peer'));
  // The demo profile ships without a photo, so 8 of 9 completion checks pass.
  assert.equal(calculateProfileCompletion(returning), 89);
});

test('calculateProfileCompletion weights every profile attribute equally', () => {
  assert.equal(calculateProfileCompletion(SEED_PEERS[0]), 100);

  const withoutPhoto = { ...SEED_PEERS[0], photoUrl: '' };
  assert.equal(calculateProfileCompletion(withoutPhoto), 89);

  const withoutPhotoAndBio = { ...withoutPhoto, bio: 'too short' };
  assert.equal(calculateProfileCompletion(withoutPhotoAndBio), 78);

  const empty = {
    ...SEED_PEERS[0],
    name: '',
    photoUrl: '',
    bio: '',
    skillsToLearn: [],
    skillsToShare: [],
    languages: [],
    availability: '',
  };
  // Only skillLevel and modePreference remain, giving 2/9.
  assert.equal(calculateProfileCompletion(empty), 22);
});
