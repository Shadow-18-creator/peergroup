import crypto from 'node:crypto';
import path from 'node:path';

// Initial admin emails are configuration, never a hardcoded personal address:
// ADMIN_EMAILS (comma-separated) wins, and the community default applies only
// when ADMIN_EMAILS is unset or empty.
const DEFAULT_ADMIN_EMAILS = ['admin@peergroup.community'];

export function isInitialAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const envAdmins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const all = envAdmins.length > 0 ? envAdmins : DEFAULT_ADMIN_EMAILS;
  return all.includes(normalized);
}

// ---------------------------------------------------------------------------
// Password Hashing (scrypt + per-user random salt + timingSafeEqual)
// ---------------------------------------------------------------------------
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Signed Session Tokens (HMAC-SHA256, stateless verification, httpOnly cookie + Bearer)
// ---------------------------------------------------------------------------
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto
    .createHash('sha256')
    .update(
      `${process.env.SQL_PASSWORD || 'peergroup'}:${process.env.APP_URL || 'local'}:pg-v4`
    )
    .digest('hex');

export interface SessionTokenPayload {
  sub: string; // user.id
  email: string;
  role: 'peer' | 'admin';
  exp: number; // unix ms
}

export function signSessionToken(
  payload: Omit<SessionTokenPayload, 'exp'>,
  ttlMs = 7 * 24 * 60 * 60 * 1000
): string {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `pg.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token || !token.startsWith('pg.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (!decoded.sub || !decoded.email || typeof decoded.exp !== 'number') {
      return null;
    }
    if (decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

// ---------------------------------------------------------------------------
// Auth Token Hashing (email verification / password reset codes at rest)
// ---------------------------------------------------------------------------
export function hashAuthToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

export function signVerificationReport(
  userId: string,
  overallScore: number,
  verifiedAt: string
): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`ai-report:${userId}:${overallScore}:${verifiedAt}`)
    .digest('base64url');
}

export function verifyVerificationReportSignature(
  userId: string,
  overallScore: number,
  verifiedAt: string,
  signature?: string
): boolean {
  if (!signature || !userId || !verifiedAt) return false;
  const expected = signVerificationReport(userId, overallScore, verifiedAt);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Input Sanitization & Safe URL Validation
// ---------------------------------------------------------------------------
export function sanitizeText(value: string, maxLength = 2000): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/[<>]/g, (ch) => (ch === '<' ? '‹' : '›'))
    .trim()
    .slice(0, maxLength);
}

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeExternalProfileUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return '';
  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString().slice(0, 300);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// File Upload Validation & Path Confinement
// ---------------------------------------------------------------------------
const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_CERTIFICATE_MIME = new Set([
  ...ALLOWED_IMAGE_MIME,
  'application/pdf',
]);

const ALLOWED_RESOURCE_MIME = new Set([
  ...ALLOWED_IMAGE_MIME,
  'application/pdf',
  'text/plain',
  'text/markdown',
]);

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateUploadFile(params: {
  kind: 'avatar' | 'cover' | 'resource' | 'attachment' | 'certificate';
  mimeType: string;
  sizeBytes: number;
  originalName: string;
}): { valid: boolean; error?: string; safeExt?: string } {
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }
  if (params.sizeBytes > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'File exceeds the 5 MB maximum upload limit.' };
  }

  const allowedSet =
    params.kind === 'avatar' || params.kind === 'cover'
      ? ALLOWED_IMAGE_MIME
      : params.kind === 'certificate'
      ? ALLOWED_CERTIFICATE_MIME
      : ALLOWED_RESOURCE_MIME;

  if (!allowedSet.has(params.mimeType)) {
    return {
      valid: false,
      error:
        params.kind === 'avatar' || params.kind === 'cover'
          ? 'Only JPEG, PNG, WebP, or GIF images are allowed.'
          : params.kind === 'certificate'
          ? 'Certificates must be PDF, JPEG, PNG, WebP, or GIF files.'
          : 'Unsupported file type. Allowed: JPEG, PNG, WebP, GIF, PDF, TXT, or Markdown.',
    };
  }

  const mimeToExt: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'application/pdf': '.pdf',
    'text/plain': '.txt',
    'text/markdown': '.md',
  };

  return {
    valid: true,
    safeExt: mimeToExt[params.mimeType] || '.bin',
  };
}

export function resolveConfinedPath(baseDir: string, filename: string): string | null {
  const safeBase = path.resolve(baseDir);
  const basename = path.basename(filename);
  if (!basename || basename !== filename || basename.includes('..')) {
    return null;
  }
  const resolved = path.resolve(safeBase, basename);
  if (!resolved.startsWith(safeBase + path.sep)) {
    return null;
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Sliding-Window In-Memory Rate Limiter (Abuse, Auth, Reports, Uploads, Admin)
// ---------------------------------------------------------------------------
export interface RateLimiter {
  check: (key: string) => { allowed: boolean; remaining: number; retryAfterSec: number };
  reset: () => void;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
}): RateLimiter {
  const hits = new Map<string, number[]>();

  return {
    check(key: string) {
      const now = Date.now();
      const cutoff = now - options.windowMs;
      const existing = (hits.get(key) || []).filter((ts) => ts > cutoff);

      if (existing.length >= options.maxRequests) {
        hits.set(key, existing);
        const oldest = existing[0] ?? now;
        const retryAfterSec = Math.max(
          1,
          Math.ceil((oldest + options.windowMs - now) / 1000)
        );
        return { allowed: false, remaining: 0, retryAfterSec };
      }

      existing.push(now);
      hits.set(key, existing);
      return {
        allowed: true,
        remaining: Math.max(0, options.maxRequests - existing.length),
        retryAfterSec: 0,
      };
    },
    reset() {
      hits.clear();
    },
  };
}

// ---------------------------------------------------------------------------
// Privacy-Conscious Analytics Filter (Strips any accidental PII keys)
// ---------------------------------------------------------------------------
const BLOCKED_ANALYTICS_KEYS = new Set([
  'email',
  'password',
  'token',
  'ip',
  'phone',
  'address',
  'name',
  'userId',
]);

export function sanitizeAnalyticsMetadata(
  raw: Record<string, unknown> | undefined
): Record<string, string | number> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (BLOCKED_ANALYTICS_KEYS.has(k) || k.toLowerCase().includes('email')) {
      continue;
    }
    if (typeof v === 'string') {
      clean[k.slice(0, 40)] = sanitizeText(v, 80);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      clean[k.slice(0, 40)] = v;
    }
  }
  return clean;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}
