import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEED_PEERS,
  SEED_SESSIONS,
  validateAuthForm,
  calculateProfileCompletion,
  filterSessions,
  validateHostSessionForm,
  createInitialUserProfile,
} from './phase2';

test('validateAuthForm validates login and signup email, password length, and confirmation', () => {
  const badLogin = validateAuthForm('login', { email: 'bad', password: '123' });
  assert.equal(badLogin.valid, false);
  assert.ok(badLogin.errors.email);
  assert.ok(badLogin.errors.password);

  const okLogin = validateAuthForm('login', {
    email: 'peer@example.com',
    password: 'password123',
  });
  assert.equal(okLogin.valid, true);

  const mismatchSignup = validateAuthForm('signup', {
    email: 'peer@example.com',
    password: 'password123',
    confirmPassword: 'different123',
  });
  assert.equal(mismatchSignup.valid, false);
  assert.ok(mismatchSignup.errors.confirmPassword);

  const okSignup = validateAuthForm('signup', {
    email: 'peer@example.com',
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(okSignup.valid, true);
});

test('calculateProfileCompletion returns accurate percentage for partial and complete profiles', () => {
  const starter = createInitialUserProfile('alex@example.com', 'both', false);
  const starterPct = calculateProfileCompletion(starter);
  assert.ok(starterPct > 0 && starterPct < 100);

  const fullPeer = SEED_PEERS[0];
  assert.equal(calculateProfileCompletion(fullPeer), 100);
});

test('filterSessions filters by topic query, price, level, language, and date bucket', () => {
  const jsResults = filterSessions(SEED_SESSIONS, {
    query: 'javascript',
    priceType: 'all',
    skillLevel: 'all',
    language: 'all',
    dateBucket: 'all',
  });
  assert.equal(jsResults.length, 1);
  assert.equal(jsResults[0].id, 'session-js-beginners');

  const paidResults = filterSessions(SEED_SESSIONS, {
    query: '',
    priceType: 'Paid',
    skillLevel: 'all',
    language: 'all',
    dateBucket: 'all',
  });
  assert.equal(paidResults.length, 1);

  const spanishResults = filterSessions(SEED_SESSIONS, {
    query: '',
    priceType: 'Free',
    skillLevel: 'Beginner',
    language: 'Spanish',
    dateBucket: 'week',
  });
  assert.equal(spanishResults.length, 1);
  assert.equal(spanishResults[0].hostName, 'Sofia Alvarez');
});

test('validateHostSessionForm rejects incomplete fields and accepts valid free session payload', () => {
  const invalid = validateHostSessionForm({
    title: 'Hi',
    description: 'Too short',
    topic: '',
    date: '',
    time: '',
    durationMinutes: 5,
    skillLevel: 'Beginner',
    language: 'English',
    maxParticipants: 1,
    mode: 'Online',
    accessType: 'Public',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.description);
  assert.ok(invalid.errors.topic);
  assert.ok(invalid.errors.maxParticipants);

  const valid = validateHostSessionForm({
    title: 'CSS Grid Layout Clinic',
    description: 'Hands-on session unpacking responsive CSS grid patterns together.',
    topic: 'CSS & Layout',
    date: '2026-12-15',
    time: '18:30',
    durationMinutes: 60,
    skillLevel: 'Beginner',
    language: 'English',
    maxParticipants: 15,
    mode: 'Online',
    accessType: 'Public',
  });
  assert.equal(valid.valid, true);
});
