import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_UPLOAD_BYTES,
  createRateLimiter,
  generateOpaqueToken,
  hashAuthToken,
  isInitialAdminEmail,
  isSafeMediaUrl,
  normalizeExternalProfileUrl,
  parseCookieHeader,
  resolveConfinedPath,
  sanitizeAnalyticsMetadata,
  sanitizeText,
  signVerificationReport,
  validateUploadFile,
  verifyVerificationReportSignature,
} from '../server/security.ts';

test('sanitizeText strips control characters, neutralises angle brackets, and truncates', () => {
  assert.equal(sanitizeText('a\u0000b\u0007c'), 'abc');
  assert.equal(sanitizeText('<b>hi</b>'), '‹b›hi‹/b›');
  assert.equal(sanitizeText('<script>alert(1)</script>safe'), 'safe');
  assert.equal(sanitizeText('   padded   '), 'padded');
  assert.equal(sanitizeText('x'.repeat(50), 10), 'x'.repeat(10));
  assert.equal(sanitizeText('keep < this > text'), 'keep ‹ this › text');
});

test('isSafeMediaUrl allows local assets and http(s) URLs but blocks traversal and scripts', () => {
  assert.equal(isSafeMediaUrl(''), true);
  assert.equal(isSafeMediaUrl('   '), true);
  assert.equal(isSafeMediaUrl('/uploads/avatar-123.png'), true);
  assert.equal(isSafeMediaUrl('/assets/images/peer_riya.jpg'), true);
  assert.equal(isSafeMediaUrl('/src/assets/images/peer_riya.jpg'), true);
  assert.equal(isSafeMediaUrl('/uploads/../../etc/passwd'), false);
  assert.equal(isSafeMediaUrl('/assets/../secrets.png'), false);
  assert.equal(isSafeMediaUrl('/src/assets/../secrets.png'), false);
  assert.equal(isSafeMediaUrl('https://cdn.example.com/photo.png'), true);
  assert.equal(isSafeMediaUrl('http://cdn.example.com/photo.png'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:image/png;base64,AAAA'), false);
  assert.equal(isSafeMediaUrl('not a url'), false);
});

test('normalizeExternalProfileUrl adds a scheme, keeps http(s), and rejects unsafe schemes', () => {
  assert.equal(normalizeExternalProfileUrl(''), '');
  assert.equal(normalizeExternalProfileUrl('   '), '');
  assert.equal(normalizeExternalProfileUrl('  github.com/peer-builder  '), 'https://github.com/peer-builder');
  assert.equal(
    normalizeExternalProfileUrl('https://www.linkedin.com/in/peer-builder'),
    'https://www.linkedin.com/in/peer-builder'
  );
  assert.equal(
    normalizeExternalProfileUrl('http://example.com/peer'),
    'http://example.com/peer'
  );
  assert.equal(normalizeExternalProfileUrl('javascript:alert(1)'), null);
  assert.equal(normalizeExternalProfileUrl('mailto:peer@example.com'), null);
  assert.equal(normalizeExternalProfileUrl('ftp://example.com/file.txt'), null);

  const longUrl = normalizeExternalProfileUrl(`https://example.com/${'a'.repeat(400)}`);
  assert.ok(longUrl);
  assert.equal(longUrl.length, 300);
  assert.equal(longUrl.startsWith('https://example.com/'), true);
});

test('validateUploadFile enforces per-kind MIME allowlists and the 5 MB cap', () => {
  assert.equal(MAX_UPLOAD_BYTES, 5 * 1024 * 1024);

  const validAvatar = validateUploadFile({
    kind: 'avatar',
    mimeType: 'image/png',
    sizeBytes: 120_000,
    originalName: 'avatar.png',
  });
  assert.deepEqual(validAvatar, { valid: true, safeExt: '.png' });

  assert.equal(
    validateUploadFile({
      kind: 'avatar',
      mimeType: 'image/gif',
      sizeBytes: 1,
      originalName: 'a.gif',
    }).safeExt,
    '.gif'
  );
  assert.equal(
    validateUploadFile({
      kind: 'cover',
      mimeType: 'image/webp',
      sizeBytes: 1,
      originalName: 'cover.webp',
    }).safeExt,
    '.webp'
  );
  assert.equal(
    validateUploadFile({
      kind: 'cover',
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      originalName: 'cover.jpg',
    }).safeExt,
    '.jpg'
  );

  const avatarPdf = validateUploadFile({
    kind: 'avatar',
    mimeType: 'application/pdf',
    sizeBytes: 1000,
    originalName: 'resume.pdf',
  });
  assert.equal(avatarPdf.valid, false);
  assert.match(avatarPdf.error ?? '', /Only JPEG, PNG, WebP, or GIF images are allowed\./);

  assert.equal(
    validateUploadFile({
      kind: 'resource',
      mimeType: 'text/plain',
      sizeBytes: 10,
      originalName: 'notes.txt',
    }).safeExt,
    '.txt'
  );
  assert.equal(
    validateUploadFile({
      kind: 'resource',
      mimeType: 'text/markdown',
      sizeBytes: 10,
      originalName: 'notes.md',
    }).safeExt,
    '.md'
  );
  assert.equal(
    validateUploadFile({
      kind: 'attachment',
      mimeType: 'application/pdf',
      sizeBytes: 10,
      originalName: 'slides.pdf',
    }).safeExt,
    '.pdf'
  );

  const zipResource = validateUploadFile({
    kind: 'resource',
    mimeType: 'application/zip',
    sizeBytes: 10,
    originalName: 'bundle.zip',
  });
  assert.equal(zipResource.valid, false);
  assert.match(zipResource.error ?? '', /Unsupported file type/);

  assert.equal(
    validateUploadFile({
      kind: 'certificate',
      mimeType: 'image/webp',
      sizeBytes: 10,
      originalName: 'cert.webp',
    }).safeExt,
    '.webp'
  );

  const certificateText = validateUploadFile({
    kind: 'certificate',
    mimeType: 'text/plain',
    sizeBytes: 10,
    originalName: 'cert.txt',
  });
  assert.equal(certificateText.valid, false);
  assert.match(certificateText.error ?? '', /Certificates must be/);

  const empty = validateUploadFile({
    kind: 'avatar',
    mimeType: 'image/png',
    sizeBytes: 0,
    originalName: 'empty.png',
  });
  assert.equal(empty.valid, false);
  assert.equal(empty.error, 'Uploaded file is empty.');

  assert.equal(
    validateUploadFile({
      kind: 'avatar',
      mimeType: 'image/png',
      sizeBytes: Number.NaN,
      originalName: 'nan.png',
    }).valid,
    false
  );

  const oversized = validateUploadFile({
    kind: 'avatar',
    mimeType: 'image/png',
    sizeBytes: MAX_UPLOAD_BYTES + 1,
    originalName: 'huge.png',
  });
  assert.equal(oversized.valid, false);
  assert.match(oversized.error ?? '', /5 MB/);

  assert.equal(
    validateUploadFile({
      kind: 'avatar',
      mimeType: 'image/png',
      sizeBytes: MAX_UPLOAD_BYTES,
      originalName: 'exact.png',
    }).valid,
    true
  );
});

test('resolveConfinedPath blocks traversal and nested paths', () => {
  const safe = resolveConfinedPath('uploads', 'avatar-123.png');
  assert.ok(safe);
  assert.equal(safe.endsWith('avatar-123.png'), true);

  assert.equal(resolveConfinedPath('uploads', '../secret.env'), null);
  assert.equal(resolveConfinedPath('uploads', 'nested/avatar.png'), null);
  assert.equal(resolveConfinedPath('uploads', '..'), null);
  assert.equal(resolveConfinedPath('uploads', ''), null);
});

test('createRateLimiter tracks remaining quota per key and reset clears state', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 2 });

  const first = limiter.check('peer-1');
  assert.deepEqual(first, { allowed: true, remaining: 1, retryAfterSec: 0 });

  const second = limiter.check('peer-1');
  assert.deepEqual(second, { allowed: true, remaining: 0, retryAfterSec: 0 });

  const blocked = limiter.check('peer-1');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSec >= 1);

  assert.equal(limiter.check('peer-2').allowed, true);

  limiter.reset();
  assert.equal(limiter.check('peer-1').allowed, true);
});

test('verification report signatures are HMAC-bound to user, score, and timestamp', () => {
  const verifiedAt = '2026-12-13T00:00:00.000Z';
  const signature = signVerificationReport('user-1', 88, verifiedAt);

  assert.equal(signVerificationReport('user-1', 88, verifiedAt), signature);
  assert.equal(verifyVerificationReportSignature('user-1', 88, verifiedAt, signature), true);
  assert.equal(verifyVerificationReportSignature('user-2', 88, verifiedAt, signature), false);
  assert.equal(verifyVerificationReportSignature('user-1', 89, verifiedAt, signature), false);
  assert.equal(
    verifyVerificationReportSignature('user-1', 88, '2026-12-14T00:00:00.000Z', signature),
    false
  );
  assert.equal(verifyVerificationReportSignature('user-1', 88, verifiedAt, undefined), false);
  assert.equal(verifyVerificationReportSignature('user-1', 88, verifiedAt, ''), false);
  assert.equal(verifyVerificationReportSignature('', 88, verifiedAt, signature), false);
  assert.equal(verifyVerificationReportSignature('user-1', 88, '', signature), false);

  const tampered = signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A');
  assert.equal(verifyVerificationReportSignature('user-1', 88, verifiedAt, tampered), false);
});

test('sanitizeAnalyticsMetadata drops PII keys and non-primitive values', () => {
  assert.deepEqual(sanitizeAnalyticsMetadata(undefined), {});

  const clean = sanitizeAnalyticsMetadata({
    topic: 'React',
    email: 'secret@example.com',
    userEmail: 'also-secret@example.com',
    userId: 'user-99',
    ip: '127.0.0.1',
    phone: '+15550000',
    address: '1 Peer Street',
    name: 'Alex Rivera',
    token: 'opaque-token',
    password: 'hunter2',
    amountUsd: 45,
    count: 0,
    ok: true,
    nested: { groupId: 'grp-1' },
    nan: Number.NaN,
    longText: 'x'.repeat(200),
    ['k'.repeat(50)]: 1,
  });

  assert.deepEqual(clean, {
    topic: 'React',
    amountUsd: 45,
    count: 0,
    longText: 'x'.repeat(80),
    ['k'.repeat(40)]: 1,
  });
  assert.equal('email' in clean, false);
  assert.equal('userId' in clean, false);
});

test('parseCookieHeader ignores malformed pairs and decodes URI components', () => {
  assert.deepEqual(parseCookieHeader(undefined), {});
  assert.deepEqual(parseCookieHeader(''), {});
  assert.deepEqual(parseCookieHeader('pg_session=abc.123; theme=dark'), {
    pg_session: 'abc.123',
    theme: 'dark',
  });
  assert.deepEqual(parseCookieHeader('broken; =nokey; c=%20x'), { c: ' x' });
  assert.deepEqual(parseCookieHeader('k=v=w'), { k: 'v=w' });
  assert.deepEqual(parseCookieHeader(' spaced = value '), { spaced: 'value' });
});

test('generateOpaqueToken returns unique hex tokens of the requested length', () => {
  const tokenA = generateOpaqueToken(16);
  const tokenB = generateOpaqueToken(16);
  assert.equal(tokenA.length, 32);
  assert.match(tokenA, /^[0-9a-f]{32}$/);
  assert.notEqual(tokenA, tokenB);
  assert.equal(generateOpaqueToken().length, 48);
});

test('isInitialAdminEmail honours ADMIN_EMAILS overrides and normalizes input', () => {
  const previous = process.env.ADMIN_EMAILS;
  try {
    process.env.ADMIN_EMAILS = ' Ops@Example.com , second@example.com ,,';
    assert.equal(isInitialAdminEmail('ops@example.com'), true);
    assert.equal(isInitialAdminEmail('  SECOND@example.com  '), true);
    assert.equal(isInitialAdminEmail('nobody@example.com'), false);
    // Admins come from configuration only — no hardcoded personal address.
    assert.equal(isInitialAdminEmail('yuvrajsinghsolankiq@gmail.com'), false);

    // With ADMIN_EMAILS unset (or empty) the community default applies.
    delete process.env.ADMIN_EMAILS;
    assert.equal(isInitialAdminEmail('Admin@PeerGroup.Community'), true);
    assert.equal(isInitialAdminEmail('ops@example.com'), false);

    process.env.ADMIN_EMAILS = '   ';
    assert.equal(isInitialAdminEmail('admin@peergroup.community'), true);
    assert.equal(isInitialAdminEmail('regular.peer@example.com'), false);
  } finally {
    if (previous === undefined) {
      delete process.env.ADMIN_EMAILS;
    } else {
      process.env.ADMIN_EMAILS = previous;
    }
  }
});

test('hashAuthToken returns a stable SHA-256 hex digest that never equals the token', () => {
  const token = 'A1B2C3D4';
  const digest = hashAuthToken(token);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(digest, hashAuthToken('  A1B2C3D4  '));
  assert.notEqual(digest, token);
  assert.notEqual(digest, hashAuthToken('A1B2C3D5'));
});
