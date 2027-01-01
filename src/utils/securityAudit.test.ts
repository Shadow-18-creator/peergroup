import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hashAuthToken,
  isSafeMediaUrl,
  normalizeExternalProfileUrl,
  parseCookieHeader,
  signSessionToken,
  verifySessionToken,
} from '../server/security.ts';

test('verifySessionToken rejects tampered, malformed, and expired tokens', () => {
  const valid = signSessionToken({
    sub: 'user-abc',
    email: 'student@example.edu',
    role: 'peer',
  });
  const parsed = verifySessionToken(valid);
  assert.ok(parsed);
  assert.equal(parsed.sub, 'user-abc');
  assert.equal(parsed.role, 'peer');

  // Tampered payload with original signature
  const [prefix, payloadB64, sig] = valid.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ sub: 'user-abc', email: 'student@example.edu', role: 'admin', exp: Date.now() + 60_000 })
  ).toString('base64url');
  assert.equal(verifySessionToken(`${prefix}.${forgedPayload}.${sig}`), null);

  // Tampered signature
  assert.equal(verifySessionToken(`${prefix}.${payloadB64}.${sig}x`), null);

  // Wrong prefix or malformed structure
  assert.equal(verifySessionToken(''), null);
  assert.equal(verifySessionToken(`jwt.${payloadB64}.${sig}`), null);
  assert.equal(verifySessionToken('pg.onlytwo'), null);
  assert.equal(verifySessionToken('pg..'), null);

  // Expired token
  const expired = signSessionToken(
    { sub: 'user-abc', email: 'student@example.edu', role: 'peer' },
    -1000
  );
  assert.equal(verifySessionToken(expired), null);
});

test('hashAuthToken produces deterministic irreversible SHA-256 hex digests', () => {
  const raw = '123456';
  const digest = hashAuthToken(raw);
  assert.equal(digest.length, 64);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.notEqual(digest, raw);
  assert.equal(hashAuthToken(`  ${raw}  `), digest);
  assert.notEqual(hashAuthToken('123457'), digest);
});

test('isSafeMediaUrl and normalizeExternalProfileUrl block dangerous schemes and traversal', () => {
  // Safe URLs
  assert.equal(isSafeMediaUrl(''), true);
  assert.equal(isSafeMediaUrl('/uploads/avatar.png'), true);
  assert.equal(isSafeMediaUrl('/assets/images/hero.webp'), true);
  assert.equal(isSafeMediaUrl('https://cdn.example.com/pic.jpg'), true);

  // Unsafe URLs
  assert.equal(isSafeMediaUrl('/uploads/../../etc/passwd'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMediaUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeMediaUrl('file:///etc/passwd'), false);

  // External profile URL normalization
  assert.equal(normalizeExternalProfileUrl(''), '');
  assert.equal(normalizeExternalProfileUrl('github.com/dev'), 'https://github.com/dev');
  assert.equal(normalizeExternalProfileUrl('javascript:alert(1)'), null);
  assert.equal(normalizeExternalProfileUrl('data:text/html,hi'), null);
  assert.equal(normalizeExternalProfileUrl('ftp://example.com/file'), null);
});

test('parseCookieHeader parses valid cookies and reproduces unguarded URIError on malformed percent-encoding', () => {
  assert.deepEqual(parseCookieHeader(undefined), {});
  assert.deepEqual(parseCookieHeader(''), {});
  assert.deepEqual(parseCookieHeader('pg_session=abc%2E123; theme=dark'), {
    pg_session: 'abc.123',
    theme: 'dark',
  });
  assert.deepEqual(parseCookieHeader('=novalue; badpair; key=val=ue'), {
    key: 'val=ue',
  });

  // CONFIRMED DEFECT (SEC-03): parseCookieHeader calls decodeURIComponent without try/catch.
  // A malformed cookie value throws URIError instead of safely ignoring/returning raw value.
  assert.throws(() => parseCookieHeader('pg_session=%E0%A4%A'), URIError);
});
