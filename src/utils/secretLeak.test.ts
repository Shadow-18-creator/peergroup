import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const SECRET_VALUE_PATTERNS = [
  /pt_live_[a-zA-Z0-9]{16,}/,
  /sk_live_[a-zA-Z0-9]{16,}/,
  /sk_test_[a-zA-Z0-9]{16,}/,
  /whsec_[a-zA-Z0-9]{16,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

const SERVER_ONLY_ENV_NAMES = [
  'SQL_PASSWORD',
  'SESSION_SECRET',
  'ZEGO_SERVER_SECRET',
  'ADAPTION_API_KEY',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'FIREBASE_SERVICE_ACCOUNT',
];

function collectFiles(dir: string, exts: Set<string>): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, exts));
    } else if (exts.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

test('.gitignore excludes env files, keys, service accounts, model weights, and uploads', () => {
  const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  for (const rule of [
    '.env*',
    '!.env.example',
    'adaption-model/',
    '*.pem',
    '*.key',
    '*service-account*.json',
    '*firebase-adminsdk*.json',
    'credentials*.json',
    'secrets/',
    'uploads/',
  ]) {
    assert.ok(gitignore.includes(rule), `.gitignore should include ${rule}`);
  }
});

test('frontend source files contain no hardcoded secrets or server-only env variable names', () => {
  const exts = new Set(['.ts', '.tsx', '.js', '.jsx', '.html']);
  const files = [
    path.join(ROOT, 'index.html'),
    ...collectFiles(path.join(ROOT, 'src', 'components'), exts),
    ...collectFiles(path.join(ROOT, 'src', 'services'), exts),
    ...collectFiles(path.join(ROOT, 'src', 'lib'), exts),
  ].filter((f) => fs.existsSync(f));

  for (const file of files) {
    // Skip server-only firebase-admin.ts helper
    if (file.endsWith('firebase-admin.ts')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const pattern of SECRET_VALUE_PATTERNS) {
      assert.equal(pattern.test(content), false, `Potential secret pattern ${pattern} in ${rel}`);
    }
    for (const envName of SERVER_ONLY_ENV_NAMES) {
      assert.equal(
        content.includes(envName),
        false,
        `Server-only env name ${envName} referenced in frontend file ${rel}`
      );
    }
  }
});

test('server.ts disables x-powered-by fingerprint and keeps /api/health minimal', () => {
  const serverSource = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.ok(serverSource.includes("app.disable('x-powered-by')"));
  assert.ok(!serverSource.includes("res.json({ ok: true, stripeLive:"));
});

test('adaptionVerify client errors do not leak internal env var names or private URLs', () => {
  const verifySource = fs.readFileSync(
    path.join(ROOT, 'src', 'server', 'adaptionVerify.ts'),
    'utf8'
  );
  assert.equal(
    verifySource.includes("throw new Error('ADAPTION_API_KEY is not configured"),
    false
  );
  assert.equal(
    verifySource.includes('Could not reach Adaption AI server at ${params.baseUrl}'),
    false
  );
});

test('production frontend bundle (dist/assets) contains no secrets or server env names', () => {
  const assetsDir = path.join(ROOT, 'dist', 'assets');
  const jsFiles = collectFiles(assetsDir, new Set(['.js']));
  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const pattern of SECRET_VALUE_PATTERNS) {
      assert.equal(pattern.test(content), false, `Secret pattern leaked into ${rel}`);
    }
    for (const envName of SERVER_ONLY_ENV_NAMES) {
      assert.equal(content.includes(envName), false, `Server env ${envName} leaked into ${rel}`);
    }
    assert.equal(
      content.includes('trycloudflare.com'),
      false,
      `Internal tunnel domain leaked into ${rel}`
    );
  }
});
