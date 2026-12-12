import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { peerProfiles, users } from '../db/schema.ts';
import { seedStarterExperienceForUser } from '../db/seed.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  isInitialAdminEmail,
  parseCookieHeader,
  verifySessionToken,
} from '../server/security.ts';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: 'peer' | 'admin';
  emailVerified: boolean;
  planTier: 'Free' | 'Plus' | 'Pro';
  status: 'active' | 'flagged' | 'blocked';
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export const SESSION_COOKIE_NAME = 'pg_session';

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

async function resolveUserFromToken(token: string): Promise<AuthenticatedUser | null> {
  // 1. Check PeerGroup HMAC session token
  const pgPayload = verifySessionToken(token);
  if (pgPayload) {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, pgPayload.sub))
      .limit(1);
    const dbUser = rows[0];
    if (!dbUser || dbUser.status === 'blocked') return null;

    // Auto-elevate initial admin email if needed
    const effectiveRole: 'peer' | 'admin' =
      dbUser.role === 'admin' || isInitialAdminEmail(dbUser.email)
        ? 'admin'
        : 'peer';
    if (effectiveRole === 'admin' && dbUser.role !== 'admin') {
      await db
        .update(users)
        .set({ role: 'admin' })
        .where(eq(users.id, dbUser.id));
    }

    return {
      id: dbUser.id,
      email: dbUser.email,
      role: effectiveRole,
      emailVerified: dbUser.emailVerified,
      planTier: (dbUser.planTier as 'Free' | 'Plus' | 'Pro') || 'Free',
      status: (dbUser.status as 'active' | 'flagged' | 'blocked') || 'active',
    };
  }

  // 2. Check Firebase ID Token (Google Sign-In or Firebase Email/Password)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email) return null;

    let rows = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, decoded.uid))
      .limit(1);

    if (!rows[0]) {
      rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
    }

    let dbUser = rows[0];
    const role: 'peer' | 'admin' = isInitialAdminEmail(email) ? 'admin' : 'peer';

    if (!dbUser) {
      const userId = `peer-${decoded.uid.slice(0, 14)}`;
      await db.insert(users).values({
        id: userId,
        firebaseUid: decoded.uid,
        email,
        emailVerified: Boolean(decoded.email_verified),
        role,
        status: 'active',
        planTier: 'Free',
      });

      const displayName =
        decoded.name ||
        email
          .split('@')[0]
          .replace(/[._-]+/g, ' ')
          .replace(/\b\w/g, (c: string) => c.toUpperCase());

      await db.insert(peerProfiles).values({
        userId,
        name: displayName,
        photoUrl: decoded.picture || '',
        bio: '',
        participationFocus: 'both',
        skillLevel: 'Beginner',
        languages: ['English'],
        onboardingCompleted: false,
      });

      await seedStarterExperienceForUser(userId);

      const created = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      dbUser = created[0];
    } else if (!dbUser.firebaseUid || (role === 'admin' && dbUser.role !== 'admin')) {
      await db
        .update(users)
        .set({
          firebaseUid: decoded.uid,
          emailVerified: dbUser.emailVerified || Boolean(decoded.email_verified),
          role: dbUser.role === 'admin' || role === 'admin' ? 'admin' : 'peer',
          updatedAt: new Date(),
        })
        .where(eq(users.id, dbUser.id));
    }

    if (!dbUser || dbUser.status === 'blocked') return null;

    return {
      id: dbUser.id,
      email: dbUser.email,
      role:
        dbUser.role === 'admin' || isInitialAdminEmail(dbUser.email)
          ? 'admin'
          : 'peer',
      emailVerified: dbUser.emailVerified || Boolean(decoded.email_verified),
      planTier: (dbUser.planTier as 'Free' | 'Plus' | 'Pro') || 'Free',
      status: (dbUser.status as 'active' | 'flagged' | 'blocked') || 'active',
    };
  } catch {
    return null;
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractToken(req);
  if (token) {
    try {
      const user = await resolveUserFromToken(token);
      if (user) {
        req.authUser = user;
      }
    } catch {
      // Treat invalid optional auth as anonymous
    }
  }
  next();
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      res.status(401).json({ error: 'Session expired or account unavailable.' });
      return;
    }
    req.authUser = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid authentication credentials.' });
  }
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({
      error: 'Admin access required for moderation and platform operations.',
    });
    return;
  }
  next();
}

/**
 * CSRF protection for state-changing requests: verifies custom X-PeerGroup-Client
 * header or Authorization Bearer token (blocks cross-site form submissions).
 */
export function requireCsrfProtection(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path.startsWith('/api/webhooks/')) {
    next();
    return;
  }
  const hasCustomHeader = req.headers['x-peergroup-client'] === 'web';
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasCustomHeader && !hasBearer) {
    res.status(403).json({ error: 'Missing required client security header.' });
    return;
  }
  next();
}
