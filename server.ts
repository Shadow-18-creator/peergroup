import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db, getSchemaCapabilities } from './src/db/index.ts';
import {
  adminActions,
  analyticsEvents,
  bookings,
  comments,
  communityGroups,
  communityPosts,
  communityRecordings,
  groupMembers,
  groupPosts,
  learningGoals,
  masterclasses,
  messages,
  notifications,
  payments,
  peerProfiles,
  peerRelationships,
  projectComments,
  projects,
  reports,
  reviews,
  sessionParticipants,
  sessions,
  skills,
  studyRoomMembers,
  studyRooms,
  users,
} from './src/db/schema.ts';
import {
  ensureDatabaseSeeded,
  seedStarterExperienceForUser,
} from './src/db/seed.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  requireCsrfProtection,
  SESSION_COOKIE_NAME,
} from './src/middleware/auth.ts';
import {
  createRateLimiter,
  generateOpaqueToken,
  hashAuthToken,
  hashPassword,
  isInitialAdminEmail,
  isSafeMediaUrl,
  MAX_UPLOAD_BYTES,
  normalizeExternalProfileUrl,
  resolveConfinedPath,
  sanitizeAnalyticsMetadata,
  sanitizeText,
  signSessionToken,
  signVerificationReport,
  validateUploadFile,
  verifyPassword,
  verifyVerificationReportSignature,
} from './src/server/security.ts';
import {
  createServerCheckout,
  isStripeLiveConfigured,
  issueServerRefund,
  verifyStripeWebhookSignature,
} from './src/server/payments.ts';
import { attachRealtimeServer } from './src/server/realtime.ts';
import { buildWorkspaceBootstrap } from './src/server/bootstrap.ts';
import { generateZegoToken04, getZegoServerConfig } from './src/server/zegoToken.ts';
import { loadUploadedFile, persistUploadedFile } from './src/server/storage.ts';
import {
  evaluateProjectWithAdaption,
  type VerifyProgressUpdate,
} from './src/server/adaptionVerify.ts';
import { enqueueVerifyJob, getVerifyJob } from './src/server/verifyQueue.ts';
import {
  buildTrainingDataset,
  getLearningStats,
  listLearningSamples,
  optimizeAllMediumSamples,
  processPendingJudgeBatch,
  recordLearningSample,
  recordTrainingRun,
  reviewLearningSample,
} from './src/server/adaptionLearning.ts';
import {
  awardHostedSessionBaseCredits,
  awardProjectTechnicalCredits,
  awardRoomMilestoneCredits,
  awardSessionTeachingCredits,
  getUserInstituteGroupId,
  resolveGroupKind,
} from './src/server/credits.ts';
import { calculateRefundAmount } from './src/utils/phase3.ts';
import type { PlanTierId } from './src/services/paymentProvider.ts';

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const APP_BASE_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(
  /\/+$/,
  ''
);

const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25 });
const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });
const reportLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });
const uploadLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15 });

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function clientKey(req: express.Request): string {
  return req.authUser?.id || req.ip || 'anonymous';
}

function isSecureRequest(req: express.Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || forwardedProto === 'https';
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string
): void {
  const isHttps = isSecureRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = isSecureRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
  });
}

function computeDateBucket(dateStr: string): {
  dateLabel: string;
  dateBucket: 'today' | 'week' | 'upcoming';
} {
  const today = new Date().toISOString().slice(0, 10);
  if (dateStr === today) return { dateLabel: 'Today', dateBucket: 'today' };
  const diffDays = Math.ceil(
    (new Date(dateStr).getTime() - new Date(today).getTime()) / 86400000
  );
  if (diffDays <= 7) return { dateLabel: 'This Week', dateBucket: 'week' };
  return { dateLabel: 'Upcoming', dateBucket: 'upcoming' };
}

async function createAndPushNotification(
  realtime: ReturnType<typeof attachRealtimeServer>,
  params: {
    userId: string;
    category: string;
    title: string;
    text: string;
    emailDispatched?: boolean;
  }
) {
  const id = `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await db.insert(notifications).values({
    id,
    userId: params.userId,
    category: params.category,
    title: sanitizeText(params.title, 120),
    text: sanitizeText(params.text, 500),
    emailDispatched: Boolean(params.emailDispatched),
    read: false,
  });
  realtime.pushNotificationToUser(params.userId, {
    id,
    category: params.category,
    title: params.title,
    text: params.text,
    timestamp: 'Just now',
    read: false,
  });
}

async function logAdminAudit(params: {
  adminUserId: string;
  adminEmail: string;
  actionType: string;
  targetType: string;
  targetId: string;
  details: string;
}) {
  await db.insert(adminActions).values({
    id: `adm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    adminUserId: params.adminUserId,
    adminEmail: params.adminEmail,
    actionType: params.actionType,
    targetType: params.targetType,
    targetId: params.targetId,
    details: sanitizeText(params.details, 500),
  });
}

async function startServer() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);
  const realtime = attachRealtimeServer(httpServer);

  // Basic security headers (iFrame-compatible for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self)');
    next();
  });

  // -------------------------------------------------------------------------
  // 1. Stripe Webhook Route (MUST be mounted with raw body BEFORE express.json)
  // -------------------------------------------------------------------------
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json' }),
    async (req, res) => {
      try {
        const sig = req.headers['stripe-signature'] as string | undefined;
        const event = verifyStripeWebhookSignature(req.body as Buffer, sig);
        if (!event) {
          res.status(400).json({ error: 'Invalid or unconfigured Stripe webhook signature.' });
          return;
        }

        if (event.type === 'checkout.session.completed') {
          const sessionObj = event.data.object;
          const stripeSessionId = sessionObj.id;
          const [payment] = await db
            .select()
            .from(payments)
            .where(eq(payments.stripeSessionId, stripeSessionId))
            .limit(1);

          if (payment) {
            await db
              .update(payments)
              .set({ status: 'completed' })
              .where(eq(payments.id, payment.id));

            if (payment.bookingId) {
              await db
                .update(bookings)
                .set({ status: 'confirmed' })
                .where(eq(bookings.id, payment.bookingId));
            }
            if (payment.itemType === 'Subscription' && sessionObj.metadata?.planTier) {
              await db
                .update(users)
                .set({ planTier: sessionObj.metadata.planTier })
                .where(eq(users.id, payment.payerUserId));
            }
          }
        }

        res.json({ received: true });
      } catch (err) {
        console.error('[Stripe Webhook Error]', err);
        res.status(400).json({ error: 'Webhook signature verification failed.' });
      }
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // Ensure initial community directory exists on first API hit
  app.use('/api', async (_req, res, next) => {
    try {
      await ensureDatabaseSeeded();
      next();
    } catch (err) {
      console.error('[DB Seed Error]', err);
      res.status(503).json({ error: 'Service temporarily unavailable. Please retry.' });
    }
  });

  // CSRF check on state-changing API requests
  app.use('/api', requireCsrfProtection);

  // -------------------------------------------------------------------------
  // 2. Health & Auth Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rtc/config', requireAuth, (_req, res) => {
    const iceServers: Array<{
      urls: string | string[];
      username?: string;
      credential?: string;
    }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];

    const rawTurnUrls = (process.env.TURN_URLS || process.env.TURN_URL || '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);

    if (rawTurnUrls.length > 0) {
      iceServers.push({
        urls: rawTurnUrls.length === 1 ? rawTurnUrls[0] : rawTurnUrls,
        username: process.env.TURN_USERNAME || undefined,
        credential: process.env.TURN_CREDENTIAL || undefined,
      });
    }

    res.json({ iceServers });
  });

  app.post('/api/zego/token', requireAuth, (req, res) => {
    const zegoCfg = getZegoServerConfig();
    if (!zegoCfg.configured) {
      return res.json({ configured: false });
    }

    const rawRoomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
    if (rawRoomId.length > 128) {
      return res.status(400).json({ error: 'Invalid roomId.' });
    }

    const zegoUserId = req.authUser!.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'peer';
    try {
      const token = generateZegoToken04(zegoCfg.appId, zegoUserId, zegoCfg.serverSecret, 7200, '');
      const serverUrls = zegoCfg.backupServerUrl
        ? [zegoCfg.serverUrl, zegoCfg.backupServerUrl]
        : [zegoCfg.serverUrl];
      return res.json({
        configured: true,
        appId: zegoCfg.appId,
        serverUrl: zegoCfg.serverUrl,
        serverUrls,
        userId: zegoUserId,
        token,
      });
    } catch (error) {
      console.error('ZEGOCLOUD token generation failed:', error);
      return res.status(500).json({ error: 'Unable to initialize live video token.' });
    }
  });

  const registerSchema = z.object({
    email: z.string().email().max(180),
    password: z.string().min(8).max(128),
    participationFocus: z.enum(['learn', 'share', 'both']).default('both'),
  });

  app.post('/api/auth/register', async (req, res) => {
    const rate = authLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many attempts. Please wait a moment.' });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and an 8+ character password.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({
        error: 'An account with this email already exists. Try logging in instead.',
      });
      return;
    }

    const userId = `peer-${crypto.randomBytes(6).toString('hex')}`;
    const role: 'peer' | 'admin' = isInitialAdminEmail(email) ? 'admin' : 'peer';
    // The emailed code is the only secret the peer sends back, so the database
    // stores just its SHA-256 hash (see hashAuthToken).
    const verificationToken = generateOpaqueToken(16);
    const verificationCode = verificationToken.slice(0, 8).toUpperCase();
    const prettyName = email
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');

    await db.insert(users).values({
      id: userId,
      email,
      passwordHash: hashPassword(parsed.data.password),
      emailVerified: false,
      verificationToken: hashAuthToken(verificationCode),
      role,
      status: 'active',
      planTier: 'Free',
    });

    await db.insert(peerProfiles).values({
      userId,
      name: prettyName || 'Peer',
      photoUrl: '',
      bio: '',
      participationFocus: parsed.data.participationFocus,
      skillLevel: 'Beginner',
      languages: ['English'],
      onboardingCompleted: false,
    });

    await seedStarterExperienceForUser(userId);
    await db.insert(analyticsEvents).values({
      id: `ev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      eventName: 'account_created',
      category: 'auth',
      metadata: { focus: parsed.data.participationFocus },
    });

    const token = signSessionToken({ sub: userId, email, role });
    setSessionCookie(req, res, token);

    // Never expose a real verification code unless a preview/test environment opts in explicitly.
    const exposeVerificationCode =
      process.env.ALLOW_PREVIEW_AUTH_CODES === 'true' ||
      process.env.NODE_ENV === 'test';

    res.status(201).json({
      token,
      user: {
        id: userId,
        email,
        role,
        emailVerified: false,
        onboardingCompleted: false,
      },
      ...(exposeVerificationCode
        ? { verificationCode }
        : {}),
    });
  });

  const loginSchema = z.object({
    email: z.string().email().max(180),
    password: z.string().min(1).max(128),
  });

  app.post('/api/auth/login', async (req, res) => {
    const rate = authLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many login attempts. Please retry shortly.' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    const dbUser = rows[0];

    if (!dbUser || !dbUser.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (dbUser.status === 'blocked') {
      res.status(403).json({ error: 'This account has been suspended by moderation.' });
      return;
    }
    if (!verifyPassword(parsed.data.password, dbUser.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const role: 'peer' | 'admin' =
      dbUser.role === 'admin' || isInitialAdminEmail(dbUser.email)
        ? 'admin'
        : 'peer';
    if (role === 'admin' && dbUser.role !== 'admin') {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, dbUser.id));
    }

    const [profile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, dbUser.id))
      .limit(1);

    const token = signSessionToken({ sub: dbUser.id, email: dbUser.email, role });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: {
        id: dbUser.id,
        email: dbUser.email,
        role,
        emailVerified: dbUser.emailVerified,
        onboardingCompleted: Boolean(profile?.onboardingCompleted),
      },
    });
  });

  // Sync Firebase Google / Firebase Auth login with PostgreSQL session cookie
  app.post('/api/auth/firebase-sync', requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const [profile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, authUser.id))
      .limit(1);

    const token = signSessionToken({
      sub: authUser.id,
      email: authUser.email,
      role: authUser.role,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: {
        id: authUser.id,
        email: authUser.email,
        role: authUser.role,
        emailVerified: authUser.emailVerified,
        onboardingCompleted: Boolean(profile?.onboardingCompleted),
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', optionalAuth, async (req, res) => {
    if (!req.authUser) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const [profile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, req.authUser.id))
      .limit(1);
    res.json({
      authenticated: true,
      user: {
        ...req.authUser,
        onboardingCompleted: Boolean(profile?.onboardingCompleted),
      },
    });
  });

  app.post('/api/auth/verify-email', requireAuth, async (req, res) => {
    const code = sanitizeText(String(req.body?.code || ''), 64).toUpperCase();
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);

    if (!dbUser) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (dbUser.emailVerified) {
      res.json({ verified: true });
      return;
    }

    if (req.body?.resend) {
      const fresh = generateOpaqueToken(16);
      const freshCode = fresh.slice(0, 8).toUpperCase();
      await db
        .update(users)
        .set({ verificationToken: hashAuthToken(freshCode), updatedAt: new Date() })
        .where(eq(users.id, dbUser.id));
      res.json({
        resent: true,
        verificationCode: freshCode,
      });
      return;
    }

    // Compare the SHA-256 hash of the submitted code — the plaintext is never stored.
    const expectedHash = dbUser.verificationToken || '';
    if (!code || !expectedHash || hashAuthToken(code) !== expectedHash) {
      res.status(400).json({ error: 'Invalid verification code. Please check and try again.' });
      return;
    }

    await db
      .update(users)
      .set({ emailVerified: true, verificationToken: null, updatedAt: new Date() })
      .where(eq(users.id, dbUser.id));

    await createAndPushNotification(realtime, {
      userId: dbUser.id,
      category: 'host-approval',
      title: 'Email verified',
      text: 'Your PeerGroup email address is now verified.',
    });

    res.json({ verified: true });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const rate = authLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
      return;
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let resetCode: string | undefined;
    if (dbUser) {
      const token = generateOpaqueToken(16);
      resetCode = token.slice(0, 8).toUpperCase();
      await db
        .update(users)
        .set({
          // Persist only the SHA-256 hash; the plaintext code is returned to the
          // requester (preview-gated) and never written to the database.
          resetToken: hashAuthToken(resetCode),
          resetTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
          updatedAt: new Date(),
        })
        .where(eq(users.id, dbUser.id));
    }

    // Never expose a real reset code unless a preview/test environment opts in explicitly.
    const exposeResetCode =
      process.env.ALLOW_PREVIEW_AUTH_CODES === 'true' ||
      process.env.NODE_ENV === 'test';

    res.json({
      sent: true,
      message:
        'If an account exists for that email, a password reset code has been generated.',
      ...(exposeResetCode && resetCode ? { resetCode } : {}),
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      code: z.string().min(4).max(64),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide your email, reset code, and a new 8+ character password.',
      });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    // Compare the SHA-256 hash of the submitted code — the plaintext is never stored.
    const submittedResetCode = parsed.data.code.trim().toUpperCase();
    if (
      !dbUser ||
      !dbUser.resetToken ||
      dbUser.resetToken !== hashAuthToken(submittedResetCode) ||
      (dbUser.resetTokenExpiresAt && dbUser.resetTokenExpiresAt < new Date())
    ) {
      res.status(400).json({ error: 'Reset code is invalid or expired.' });
      return;
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        resetToken: null,
        resetTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, dbUser.id));

    res.json({ ok: true, message: 'Password updated. You can now sign in.' });
  });

  app.delete('/api/auth/account', requireAuth, async (req, res) => {
    const userId = req.authUser!.id;
    await db.delete(users).where(eq(users.id, userId));
    clearSessionCookie(req, res);
    res.json({ deleted: true });
  });

  // -------------------------------------------------------------------------
  // 3. Workspace Bootstrap & Peer Profile Management
  // -------------------------------------------------------------------------
  app.get('/api/bootstrap', requireAuth, async (req, res) => {
    const data = await buildWorkspaceBootstrap(req.authUser!.id);
    if (!data) {
      res.status(404).json({ error: 'Peer profile not found.' });
      return;
    }
    res.json(data);
  });

  const profileUpdateSchema = z.object({
    name: z.string().min(2).max(100).optional(),
    photoUrl: z.string().max(500).optional(),
    bio: z.string().max(800).optional(),
    participationFocus: z.enum(['learn', 'share', 'both']).optional(),
    skillLevel: z.enum(['Beginner', 'Intermediate', 'Advanced']).optional(),
    experience: z.string().max(300).optional(),
    languages: z.array(z.string().max(40)).max(12).optional(),
    availability: z.string().max(240).optional(),
    modePreference: z.enum(['Online', 'In-person', 'Both']).optional(),
    skillsToLearn: z.array(z.string().max(60)).max(20).optional(),
    skillsToShare: z.array(z.string().max(60)).max(20).optional(),
    onboardingCompleted: z.boolean().optional(),
    followedTopics: z.array(z.string().max(50)).max(15).optional(),
    privateOfferConfig: z
      .object({
        enabled: z.boolean(),
        topic: z.string().max(140),
        availability: z.string().max(200),
        durationMinutes: z.number().int().min(15).max(180),
        priceUsd: z.number().min(5).max(500),
      })
      .optional(),
    locationTimezone: z.string().max(120).optional(),
    college: z.string().max(140).optional(),
    linkedinUrl: z.string().max(300).optional(),
    githubUrl: z.string().max(300).optional(),
    certificates: z
      .array(
        z.object({
          id: z.string().min(1).max(80),
          title: z.string().min(1).max(120),
          issuer: z.string().max(120).optional().default(''),
          issuedDate: z.string().max(40).optional().default(''),
          credentialUrl: z.string().max(300).optional().default(''),
          fileUrl: z.string().min(1).max(300),
          fileName: z.string().min(1).max(160),
          mimeType: z.string().min(1).max(80),
        })
      )
      .max(20)
      .optional(),
    learningPreferences: z.string().max(240).optional(),
    interests: z.array(z.string().max(50)).max(15).optional(),
    projectInterests: z.array(z.string().max(50)).max(15).optional(),
    privacySettings: z
      .object({
        publicProfile: z.boolean(),
        allowDirectMessages: z.boolean(),
        emailReminders: z.boolean(),
        showOnlineStatus: z.boolean(),
      })
      .optional(),
  });

  app.put('/api/profile', requireAuth, async (req, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update payload.' });
      return;
    }
    const uid = req.authUser!.id;
    const d = parsed.data;

    if (d.photoUrl !== undefined && !isSafeMediaUrl(d.photoUrl)) {
      res.status(400).json({ error: 'Invalid profile image URL.' });
      return;
    }

    const updateFields: Record<string, unknown> = { updatedAt: new Date() };
    if (d.name !== undefined) updateFields.name = sanitizeText(d.name, 100);
    if (d.photoUrl !== undefined) updateFields.photoUrl = d.photoUrl.trim();
    if (d.bio !== undefined) updateFields.bio = sanitizeText(d.bio, 800);
    if (d.participationFocus !== undefined) updateFields.participationFocus = d.participationFocus;
    if (d.skillLevel !== undefined) updateFields.skillLevel = d.skillLevel;
    if (d.experience !== undefined) updateFields.experience = sanitizeText(d.experience, 300);
    if (d.languages !== undefined) updateFields.languages = d.languages.map((l) => sanitizeText(l, 40));
    if (d.availability !== undefined) updateFields.availability = sanitizeText(d.availability, 240);
    if (d.modePreference !== undefined) updateFields.modePreference = d.modePreference;
    if (d.locationTimezone !== undefined) {
      updateFields.locationTimezone = sanitizeText(d.locationTimezone, 120);
    }
    if (d.college !== undefined) {
      updateFields.college = sanitizeText(d.college, 140);
    }
    if (d.linkedinUrl !== undefined) {
      const normalized = normalizeExternalProfileUrl(d.linkedinUrl);
      if (normalized === null) {
        res.status(400).json({ error: 'Invalid LinkedIn URL. Enter a valid http(s) link.' });
        return;
      }
      updateFields.linkedinUrl = normalized;
    }
    if (d.githubUrl !== undefined) {
      const normalized = normalizeExternalProfileUrl(d.githubUrl);
      if (normalized === null) {
        res.status(400).json({ error: 'Invalid GitHub URL. Enter a valid http(s) link.' });
        return;
      }
      updateFields.githubUrl = normalized;
    }
    if (d.certificates !== undefined) {
      const cleanCertificates = [];
      for (const cert of d.certificates) {
        const cleanFileUrl = cert.fileUrl.trim();
        if (!cleanFileUrl || !isSafeMediaUrl(cleanFileUrl)) {
          res.status(400).json({ error: 'Invalid certificate file URL.' });
          return;
        }
        const normalizedCred = normalizeExternalProfileUrl(cert.credentialUrl ?? '');
        if (normalizedCred === null) {
          res.status(400).json({ error: 'Invalid certificate verification URL.' });
          return;
        }
        cleanCertificates.push({
          id: sanitizeText(cert.id, 80),
          title: sanitizeText(cert.title, 120),
          issuer: sanitizeText(cert.issuer ?? '', 120),
          issuedDate: sanitizeText(cert.issuedDate ?? '', 40),
          credentialUrl: normalizedCred,
          fileUrl: cleanFileUrl,
          fileName: sanitizeText(cert.fileName, 160),
          mimeType: sanitizeText(cert.mimeType, 80),
        });
      }
      updateFields.certificates = cleanCertificates;
    }
    if (d.learningPreferences !== undefined) {
      updateFields.learningPreferences = sanitizeText(d.learningPreferences, 240);
    }
    if (d.interests !== undefined) {
      updateFields.interests = d.interests.map((x) => sanitizeText(x, 50)).filter(Boolean);
    }
    if (d.projectInterests !== undefined) {
      updateFields.projectInterests = d.projectInterests
        .map((x) => sanitizeText(x, 50))
        .filter(Boolean);
    }
    if (d.onboardingCompleted !== undefined) updateFields.onboardingCompleted = d.onboardingCompleted;
    if (d.followedTopics !== undefined) updateFields.followedTopics = d.followedTopics;
    if (d.privateOfferConfig !== undefined) {
      updateFields.privateOfferConfig = {
        ...d.privateOfferConfig,
        topic: sanitizeText(d.privateOfferConfig.topic, 140),
        availability: sanitizeText(d.privateOfferConfig.availability, 200),
      };
    }

    await db
      .update(peerProfiles)
      .set(updateFields)
      .where(eq(peerProfiles.userId, uid));

    if (d.privacySettings !== undefined) {
      await db
        .update(users)
        .set({ privacySettings: d.privacySettings, updatedAt: new Date() })
        .where(eq(users.id, uid));
    }

    if (d.skillsToLearn !== undefined || d.skillsToShare !== undefined) {
      if (d.skillsToLearn !== undefined) {
        await db
          .delete(skills)
          .where(and(eq(skills.userId, uid), eq(skills.kind, 'learn')));
        for (let i = 0; i < d.skillsToLearn.length; i++) {
          const clean = sanitizeText(d.skillsToLearn[i], 60);
          if (!clean) continue;
          await db.insert(skills).values({
            id: `sk-${uid}-l-${Date.now()}-${i}`,
            userId: uid,
            name: clean,
            kind: 'learn',
          });
        }
      }
      if (d.skillsToShare !== undefined) {
        await db
          .delete(skills)
          .where(and(eq(skills.userId, uid), eq(skills.kind, 'share')));
        for (let i = 0; i < d.skillsToShare.length; i++) {
          const clean = sanitizeText(d.skillsToShare[i], 60);
          if (!clean) continue;
          await db.insert(skills).values({
            id: `sk-${uid}-s-${Date.now()}-${i}`,
            userId: uid,
            name: clean,
            kind: 'share',
          });
        }
      }
    }

    try {
      const updated = await buildWorkspaceBootstrap(uid);
      res.json({ ok: true, workspace: updated });
    } catch (err) {
      console.error('[Workspace Bootstrap Error]', err instanceof Error ? err.message : err);
      res.status(503).json({ error: 'Database temporarily busy. Please retry.' });
    }
  });

  // -------------------------------------------------------------------------
  // 4. Live Sessions (Host, Join/Request, Complete)
  // -------------------------------------------------------------------------
  const createSessionSchema = z.object({
    title: z.string().min(4).max(140),
    description: z.string().min(15).max(1200),
    topic: z.string().min(2).max(80),
    date: z.string().min(4).max(32),
    time: z.string().min(3).max(20),
    durationMinutes: z.number().int().min(15).max(240),
    skillLevel: z.enum(['Beginner', 'Intermediate', 'Advanced']),
    language: z.string().min(2).max(40),
    maxParticipants: z.number().int().min(2).max(2000),
    mode: z.enum(['Online', 'In-person']),
    accessType: z.enum(['Public', 'Approval-based']),
    groupId: z.string().max(120).optional(),
  });

  app.post('/api/sessions', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required session fields.' });
      return;
    }

    const uid = req.authUser!.id;
    const d = parsed.data;
    if (d.groupId) {
      const [member] = await db
        .select()
        .from(groupMembers)
        .where(
          and(
            eq(groupMembers.groupId, d.groupId),
            eq(groupMembers.userId, uid),
            eq(groupMembers.status, 'member')
          )
        )
        .limit(1);
      if (!member) {
        res.status(403).json({ error: 'Join this community before hosting sessions inside it.' });
        return;
      }
    }
    const { dateLabel, dateBucket } = computeDateBucket(d.date);
    const id = `session-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    await db.insert(sessions).values({
      id,
      hostUserId: uid,
      title: sanitizeText(d.title, 140),
      description: sanitizeText(d.description, 1200),
      topic: sanitizeText(d.topic, 80),
      date: d.date,
      dateLabel,
      dateBucket,
      time: d.time,
      durationMinutes: d.durationMinutes,
      skillLevel: d.skillLevel,
      language: sanitizeText(d.language, 40),
      maxParticipants: d.maxParticipants,
      participantsCount: 1,
      mode: d.mode,
      locationDetail:
        d.mode === 'Online' ? 'Live PeerGroup Video Room' : 'Local Peer Meetup',
      accessType: d.accessType,
      priceType: 'Free',
      priceLabel: 'Free',
      isLiveNow: dateBucket === 'today',
      status: dateBucket === 'today' ? 'live' : 'scheduled',
    });

    if (d.groupId) {
      await db.insert(analyticsEvents).values({
        id: `meta-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        eventName: 'item_group',
        category: 'community_meta',
        metadata: { itemId: id, groupId: d.groupId },
      });
    }

    await db
      .update(peerProfiles)
      .set({ sessionsHosted: sql`${peerProfiles.sessionsHosted} + 1` })
      .where(eq(peerProfiles.userId, uid));

    await createAndPushNotification(realtime, {
      userId: uid,
      category: 'session-booking',
      title: 'Free session published',
      text: `"${d.title}" is now live in Explore sessions.`,
    });

    res.status(201).json({ id, ok: true });
  });

  app.post('/api/sessions/:id/join', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const sessionId = req.params.id;
    const [sessionRow] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .limit(1);

    if (!sessionRow) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (sessionRow.hostUserId === uid) {
      res.status(400).json({ error: 'You are hosting this session.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(sessionParticipants)
      .where(
        and(
          eq(sessionParticipants.sessionId, sessionId),
          eq(sessionParticipants.userId, uid)
        )
      )
      .limit(1);

    if (sessionRow.accessType === 'Public') {
      if (existing) {
        await db
          .delete(sessionParticipants)
          .where(eq(sessionParticipants.id, existing.id));
        await db
          .update(sessions)
          .set({
            participantsCount: Math.max(1, sessionRow.participantsCount - 1),
          })
          .where(eq(sessions.id, sessionId));
        await createAndPushNotification(realtime, {
          userId: uid,
          category: 'session-cancellation',
          title: 'Left session',
          text: `You left "${sessionRow.title}". Your seat was released.`,
        });
        res.json({ status: 'left' });
        return;
      }

      if (sessionRow.participantsCount >= sessionRow.maxParticipants) {
        res.status(400).json({ error: 'This session is currently full.' });
        return;
      }

      await db.insert(sessionParticipants).values({
        id: `sp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        sessionId,
        userId: uid,
        status: 'joined',
      });
      await db
        .update(sessions)
        .set({ participantsCount: sessionRow.participantsCount + 1 })
        .where(eq(sessions.id, sessionId));
      const metaEvs = await db
        .select()
        .from(analyticsEvents)
        .where(eq(analyticsEvents.eventName, 'item_group'));
      const sessionGroupId = metaEvs.find(
        (e) => (e.metadata as Record<string, unknown>).itemId === sessionId
      )?.metadata?.groupId;
      const explicitKind =
        typeof sessionGroupId === 'string' && sessionGroupId
          ? await resolveGroupKind(sessionGroupId)
          : null;
      const creditGroupId =
        explicitKind === 'institute'
          ? (sessionGroupId as string)
          : await getUserInstituteGroupId(sessionRow.hostUserId);
      const nextCount = sessionRow.participantsCount + 1;
      if (creditGroupId && nextCount >= 2) {
        await awardHostedSessionBaseCredits({
          groupId: creditGroupId,
          hostUserId: sessionRow.hostUserId,
          sessionId,
          sessionTitle: sessionRow.title,
        });
        await awardRoomMilestoneCredits({
          groupId: creditGroupId,
          hostUserId: sessionRow.hostUserId,
          sourceId: sessionId,
          title: sessionRow.title,
          participantCount: nextCount,
        });
      }
      await db
        .update(peerProfiles)
        .set({ sessionsAttended: sql`${peerProfiles.sessionsAttended} + 1` })
        .where(eq(peerProfiles.userId, uid));

      await db.insert(analyticsEvents).values({
        id: `ev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        eventName: 'session_joined',
        category: 'learning',
        metadata: { topic: sessionRow.topic },
      });

      await createAndPushNotification(realtime, {
        userId: uid,
        category: 'session-booking',
        title: 'Seat confirmed',
        text: `You joined "${sessionRow.title}".`,
      });
      res.json({ status: 'joined' });
      return;
    }

    // Approval-based
    if (existing) {
      await db
        .delete(sessionParticipants)
        .where(eq(sessionParticipants.id, existing.id));
      res.json({ status: 'cancelled-request' });
      return;
    }

    await db.insert(sessionParticipants).values({
      id: `sp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      sessionId,
      userId: uid,
      status: 'requested',
    });
    await createAndPushNotification(realtime, {
      userId: uid,
      category: 'join-request',
      title: 'Join request sent',
      text: `Your request to join "${sessionRow.title}" was sent to the session host.`,
    });
    res.json({ status: 'requested' });
  });

  app.post('/api/sessions/complete', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const {
      roomId,
      title,
      topic,
      hostPeerId,
      hostName,
      rating,
      reviewComment,
      personalNotes,
    } = req.body || {};

    const cleanNotes = sanitizeText(String(personalNotes || ''), 800);
    const [myProfile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    // If matching a real session, upsert session_participants completion
    if (typeof roomId === 'string') {
      const [sess] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.id, roomId))
        .limit(1);
      if (sess) {
        await db
          .insert(sessionParticipants)
          .values({
            id: `sp-comp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            sessionId: sess.id,
            userId: uid,
            status: 'completed',
            personalNotes: cleanNotes || `Completed live session with ${hostName || 'peer host'}.`,
            ratingGiven: typeof rating === 'number' ? Math.min(5, Math.max(1, Math.round(rating))) : null,
            completedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [sessionParticipants.sessionId, sessionParticipants.userId],
            set: {
              status: 'completed',
              personalNotes: cleanNotes || `Completed live session with ${hostName || 'peer host'}.`,
              ratingGiven: typeof rating === 'number' ? Math.min(5, Math.max(1, Math.round(rating))) : null,
              completedAt: new Date(),
            },
          });
      }
    }

    await db
      .update(peerProfiles)
      .set({
        streakDays: sql`${peerProfiles.streakDays} + 1`,
        sessionsAttended: sql`${peerProfiles.sessionsAttended} + 1`,
      })
      .where(eq(peerProfiles.userId, uid));

    // Increment matching goals
    const userGoals = await db
      .select()
      .from(learningGoals)
      .where(eq(learningGoals.userId, uid));
    const topicLower = String(topic || '').toLowerCase();
    for (const g of userGoals) {
      if (
        topicLower &&
        (topicLower.includes(g.skill.toLowerCase()) ||
          g.skill.toLowerCase().includes(topicLower))
      ) {
        await db
          .update(learningGoals)
          .set({
            completedSessions: Math.min(g.targetSessions, g.completedSessions + 1),
          })
          .where(eq(learningGoals.id, g.id));
      }
    }

    if (
      typeof rating === 'number' &&
      typeof hostPeerId === 'string' &&
      hostPeerId !== uid
    ) {
      const [targetUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, hostPeerId))
        .limit(1);
      if (targetUser) {
        await db.insert(reviews).values({
          id: `rev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          targetUserId: hostPeerId,
          authorUserId: uid,
          authorName: myProfile?.name || 'Peer',
          sessionTitle: sanitizeText(String(title || 'Live Peer Session'), 140),
          rating: Math.min(5, Math.max(1, Math.round(rating))),
          comment:
            sanitizeText(String(reviewComment || ''), 600) ||
            `Helpful session hosted by ${sanitizeText(String(hostName || 'Peer Host'), 80)}.`,
        });

        if (typeof roomId === 'string' && roomId) {
          const [sessRow] = await db
            .select()
            .from(sessions)
            .where(eq(sessions.id, roomId))
            .limit(1);
          const metaEvs = await db
            .select()
            .from(analyticsEvents)
            .where(eq(analyticsEvents.eventName, 'item_group'));
          const sessGroupId = metaEvs.find(
            (e) => (e.metadata as Record<string, unknown>).itemId === roomId
          )?.metadata?.groupId;
          const explicitKind =
            typeof sessGroupId === 'string' && sessGroupId
              ? await resolveGroupKind(sessGroupId)
              : null;
          const creditGroupId =
            explicitKind === 'institute'
              ? (sessGroupId as string)
              : await getUserInstituteGroupId(hostPeerId);
          if (sessRow && creditGroupId) {
            const hostReviews = await db
              .select()
              .from(reviews)
              .where(eq(reviews.targetUserId, hostPeerId));
            const matching = hostReviews.filter(
              (r) => r.sessionTitle === sessRow.title
            );
            const count = Math.max(1, matching.length);
            const avg =
              matching.length > 0
                ? matching.reduce((acc, r) => acc + r.rating, 0) / matching.length
                : Math.min(5, Math.max(1, Math.round(rating)));
            await awardSessionTeachingCredits({
              groupId: creditGroupId,
              hostUserId: hostPeerId,
              sessionId: sessRow.id,
              sessionTitle: sessRow.title,
              reviewCount: count,
              avgRating: avg,
            });
          }
        }
      }
    }

    await db.insert(analyticsEvents).values({
      id: `ev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      eventName: 'session_completed',
      category: 'learning',
      metadata: { topic: sanitizeText(String(topic || 'General'), 60) },
    });

    await createAndPushNotification(realtime, {
      userId: uid,
      category: 'session-reminder',
      title: 'Session completed & logged',
      text: `"${sanitizeText(String(title || 'Live Session'), 100)}" was saved to your learning progress.`,
    });

    res.json({ ok: true });
  });

  app.post('/api/sessions/:id/end', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const sessionId = req.params.id;
    const [sessionRow] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .limit(1);

    if (sessionRow) {
      if (sessionRow.hostUserId !== uid && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'Only the session host can end this session.' });
        return;
      }

      await db
        .update(sessions)
        .set({ isLiveNow: false, status: 'ended' })
        .where(eq(sessions.id, sessionId));
    }

    const [hostProfile] = await db
      .select({ name: peerProfiles.name })
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    realtime.broadcastRoomEvent(sessionId, {
      type: 'room:control',
      roomId: sessionId,
      action: 'end-session',
      fromPeerId: uid,
      fromPeerName: hostProfile?.name || 'Session host',
    });

    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 5. Paid Masterclasses & Server-Side Payments / Refunds
  // -------------------------------------------------------------------------
  const createMasterclassSchema = z.object({
    title: z.string().min(5).max(160),
    description: z.string().min(20).max(1500),
    coverImage: z.string().max(500),
    topic: z.string().min(2).max(80),
    skillLevel: z.enum(['Beginner', 'Intermediate', 'Advanced']),
    learningOutcomes: z.array(z.string().max(200)).min(1).max(12),
    date: z.string().min(4).max(32),
    time: z.string().min(3).max(20),
    durationMinutes: z.number().int().min(30).max(360),
    maxSeats: z.number().int().min(2).max(200),
    priceUsd: z.number().min(5).max(500),
    resources: z.array(z.string().max(240)).max(15),
    cancellationPolicy: z.string().min(10).max(500),
    refundWindowHours: z.number().int().min(1).max(168).default(24),
  });

  app.post('/api/masterclasses', requireAuth, async (req, res) => {
    const parsed = createMasterclassSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid masterclass details.' });
      return;
    }
    const d = parsed.data;
    if (!isSafeMediaUrl(d.coverImage)) {
      res.status(400).json({ error: 'Invalid cover image URL.' });
      return;
    }

    const uid = req.authUser!.id;
    const id = `mc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    await db.insert(masterclasses).values({
      id,
      hostUserId: uid,
      title: sanitizeText(d.title, 160),
      description: sanitizeText(d.description, 1500),
      coverImage: d.coverImage,
      topic: sanitizeText(d.topic, 80),
      skillLevel: d.skillLevel,
      learningOutcomes: d.learningOutcomes.map((o) => sanitizeText(o, 200)),
      date: d.date,
      time: d.time,
      durationMinutes: d.durationMinutes,
      maxSeats: d.maxSeats,
      seatsReserved: 0,
      priceUsd: d.priceUsd,
      resources: d.resources.map((r) => sanitizeText(r, 240)),
      cancellationPolicy: sanitizeText(d.cancellationPolicy, 500),
      refundWindowHours: d.refundWindowHours,
      approvalStatus: 'approved',
    });

    await db
      .update(peerProfiles)
      .set({ sessionsHosted: sql`${peerProfiles.sessionsHosted} + 1` })
      .where(eq(peerProfiles.userId, uid));

    await createAndPushNotification(realtime, {
      userId: uid,
      category: 'masterclass-booking',
      title: 'Masterclass published',
      text: `Your paid masterclass "${d.title}" ($${d.priceUsd}) is now open for bookings.`,
    });

    res.status(201).json({ id, ok: true });
  });

  app.post('/api/masterclasses/:id/book', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many booking attempts.' });
      return;
    }
    const uid = req.authUser!.id;
    const mcId = req.params.id;

    const [mc] = await db
      .select()
      .from(masterclasses)
      .where(eq(masterclasses.id, mcId))
      .limit(1);
    if (!mc) {
      res.status(404).json({ error: 'Masterclass not found.' });
      return;
    }
    if (mc.seatsReserved >= mc.maxSeats) {
      res.status(400).json({ error: 'This masterclass is sold out.' });
      return;
    }

    const [hostUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, mc.hostUserId))
      .limit(1);
    const [payerProfile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const checkout = await createServerCheckout({
      itemType: 'Masterclass',
      itemTitle: mc.title,
      amountUsd: mc.priceUsd,
      hostPlanTier: (hostUser?.planTier as PlanTierId) || 'Free',
      payerEmail: req.authUser!.email,
      metadata: { masterclassId: mc.id, payerUserId: uid },
      successUrl: `${APP_BASE_URL}/?checkout=success&mc=${mc.id}`,
      cancelUrl: `${APP_BASE_URL}/?checkout=cancelled&mc=${mc.id}`,
    });

    const bookingId = `mcb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const paymentId = `pay-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const monthLabel = new Date().toLocaleString('en-US', { month: 'short' });

    await db.insert(bookings).values({
      id: bookingId,
      kind: 'masterclass',
      targetId: mc.id,
      hostUserId: mc.hostUserId,
      guestUserId: uid,
      title: mc.title,
      topic: mc.topic,
      date: mc.date,
      time: mc.time,
      durationMinutes: mc.durationMinutes,
      priceUsd: mc.priceUsd,
      status: 'confirmed',
      paymentRef: checkout.receiptNumber,
    });

    await db.insert(payments).values({
      id: paymentId,
      payerUserId: uid,
      hostUserId: mc.hostUserId,
      bookingId,
      stripeSessionId: checkout.stripeSessionId,
      stripePaymentIntentId: checkout.paymentIntentId,
      itemType: 'Masterclass',
      itemTitle: mc.title,
      peerName: payerProfile?.name || req.authUser!.email,
      grossUsd: checkout.grossUsd,
      commissionUsd: checkout.commissionUsd,
      netUsd: checkout.netUsd,
      status: checkout.status,
      receiptNumber: checkout.receiptNumber,
      monthLabel,
      date: new Date().toISOString().slice(0, 10),
    });

    await db
      .update(masterclasses)
      .set({ seatsReserved: mc.seatsReserved + 1 })
      .where(eq(masterclasses.id, mc.id));

    await db.insert(analyticsEvents).values({
      id: `ev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      eventName: 'masterclass_booked',
      category: 'payments',
      metadata: { topic: mc.topic, amountUsd: mc.priceUsd },
    });

    await createAndPushNotification(realtime, {
      userId: uid,
      category: 'payment-confirmation',
      title: 'Masterclass seat confirmed',
      text: `Payment $${mc.priceUsd.toFixed(2)} confirmed (${checkout.receiptNumber}) for "${mc.title}".`,
      emailDispatched: true,
    });

    if (mc.hostUserId !== uid) {
      await createAndPushNotification(realtime, {
        userId: mc.hostUserId,
        category: 'masterclass-booking',
        title: 'New masterclass enrollment',
        text: `${payerProfile?.name || 'A peer'} reserved a seat in "${mc.title}".`,
        emailDispatched: true,
      });
    }

    res.status(201).json({
      ok: true,
      bookingId,
      paymentId,
      receiptNumber: checkout.receiptNumber,
      checkoutUrl: checkout.checkoutUrl,
      mode: checkout.mode,
      commissionUsd: checkout.commissionUsd,
      netHostUsd: checkout.netUsd,
    });
  });

  app.post('/api/masterclasses/bookings/:bookingId/cancel', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const bookingId = req.params.bookingId;

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.guestUserId !== uid && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Not authorized to cancel this booking.' });
      return;
    }
    if (booking.status === 'cancelled') {
      res.status(400).json({ error: 'Booking is already cancelled.' });
      return;
    }

    const [mc] = await db
      .select()
      .from(masterclasses)
      .where(eq(masterclasses.id, booking.targetId))
      .limit(1);

    const startDate = new Date(`${booking.date}T${booking.time}:00`);
    const hoursUntil = Number.isNaN(startDate.getTime())
      ? 48
      : Math.max(0, (startDate.getTime() - Date.now()) / 3600000);
    const refundCalc = calculateRefundAmount(
      booking.priceUsd,
      hoursUntil,
      mc?.refundWindowHours ?? 24
    );

    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, booking.id))
      .limit(1);

    const refundRes = await issueServerRefund({
      paymentIntentId: payment?.stripePaymentIntentId ?? null,
      refundUsd: refundCalc.refundUsd,
    });

    await db
      .update(bookings)
      .set({ status: 'cancelled', refundedUsd: refundCalc.refundUsd })
      .where(eq(bookings.id, booking.id));

    if (payment) {
      await db
        .update(payments)
        .set({ status: 'refunded' })
        .where(eq(payments.id, payment.id));
    }
    if (mc) {
      await db
        .update(masterclasses)
        .set({ seatsReserved: Math.max(0, mc.seatsReserved - 1) })
        .where(eq(masterclasses.id, mc.id));
    }

    await createAndPushNotification(realtime, {
      userId: booking.guestUserId,
      category: 'refund-update',
      title: 'Refund processed',
      text: `$${refundCalc.refundUsd.toFixed(2)} refunded (${refundRes.refundId}) for "${booking.title}".`,
      emailDispatched: true,
    });

    res.json({
      ok: true,
      refundedUsd: refundCalc.refundUsd,
      refundId: refundRes.refundId,
      note: refundCalc.note,
    });
  });

  // -------------------------------------------------------------------------
  // 6. Private 1-on-1 Sessions & Subscriptions
  // -------------------------------------------------------------------------
  app.post('/api/private-bookings', requireAuth, async (req, res) => {
    const schema = z.object({
      offerId: z.string().min(2).max(120),
      hostPeerId: z.string().min(2).max(120),
      topic: z.string().min(2).max(140),
      date: z.string().min(4).max(32),
      time: z.string().min(3).max(20),
      durationMinutes: z.number().int().min(15).max(180),
      priceUsd: z.number().min(5).max(500),
      notes: z.string().max(600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid 1-on-1 booking details.' });
      return;
    }

    const uid = req.authUser!.id;
    const d = parsed.data;
    const [hostUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, d.hostPeerId))
      .limit(1);
    if (!hostUser) {
      res.status(404).json({ error: 'Selected peer host not found.' });
      return;
    }

    const [guestProfile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);
    const [hostProfile] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, d.hostPeerId))
      .limit(1);

    const checkout = await createServerCheckout({
      itemType: 'Private 1-on-1',
      itemTitle: `1-on-1: ${d.topic}`,
      amountUsd: d.priceUsd,
      hostPlanTier: (hostUser.planTier as PlanTierId) || 'Free',
      payerEmail: req.authUser!.email,
      metadata: { hostPeerId: d.hostPeerId, payerUserId: uid },
      successUrl: `${APP_BASE_URL}/?checkout=success`,
      cancelUrl: `${APP_BASE_URL}/?checkout=cancelled`,
    });

    const bookingId = `pbook-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const paymentId = `pay-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const monthLabel = new Date().toLocaleString('en-US', { month: 'short' });

    await db.insert(bookings).values({
      id: bookingId,
      kind: 'private',
      targetId: d.offerId,
      hostUserId: d.hostPeerId,
      guestUserId: uid,
      title: `1-on-1: ${sanitizeText(d.topic, 120)}`,
      topic: sanitizeText(d.topic, 120),
      date: d.date,
      time: d.time,
      durationMinutes: d.durationMinutes,
      priceUsd: d.priceUsd,
      status: 'pending',
      notes: sanitizeText(d.notes || '', 600),
      paymentRef: checkout.receiptNumber,
    });

    await db.insert(payments).values({
      id: paymentId,
      payerUserId: uid,
      hostUserId: d.hostPeerId,
      bookingId,
      stripeSessionId: checkout.stripeSessionId,
      stripePaymentIntentId: checkout.paymentIntentId,
      itemType: 'Private 1-on-1',
      itemTitle: `1-on-1: ${sanitizeText(d.topic, 120)}`,
      peerName: hostProfile?.name || 'Peer Host',
      grossUsd: checkout.grossUsd,
      commissionUsd: checkout.commissionUsd,
      netUsd: checkout.netUsd,
      status: checkout.status,
      receiptNumber: checkout.receiptNumber,
      monthLabel,
      date: d.date,
    });

    await createAndPushNotification(realtime, {
      userId: uid,
      category: 'payment-confirmation',
      title: '1-on-1 session booked',
      text: `Booked ${d.durationMinutes}m 1-on-1 with ${hostProfile?.name || 'peer'} (${checkout.receiptNumber}).`,
      emailDispatched: true,
    });

    await createAndPushNotification(realtime, {
      userId: d.hostPeerId,
      category: 'join-request',
      title: 'New 1-on-1 booking request',
      text: `${guestProfile?.name || 'A peer'} requested a ${d.durationMinutes}m session on ${d.date} at ${d.time}.`,
      emailDispatched: true,
    });

    res.status(201).json({
      ok: true,
      bookingId,
      receiptNumber: checkout.receiptNumber,
      checkoutUrl: checkout.checkoutUrl,
    });
  });

  app.patch('/api/private-bookings/:id', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const status = req.body?.status;
    if (status !== 'confirmed' && status !== 'cancelled') {
      res.status(400).json({ error: 'Invalid booking status.' });
      return;
    }

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, req.params.id))
      .limit(1);

    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (
      booking.hostUserId !== uid &&
      booking.guestUserId !== uid &&
      req.authUser!.role !== 'admin'
    ) {
      res.status(403).json({ error: 'Not authorized to update this booking.' });
      return;
    }

    await db
      .update(bookings)
      .set({ status })
      .where(eq(bookings.id, booking.id));

    if (status === 'cancelled') {
      const [pay] = await db
        .select()
        .from(payments)
        .where(eq(payments.bookingId, booking.id))
        .limit(1);
      if (pay) {
        await issueServerRefund({
          paymentIntentId: pay.stripePaymentIntentId,
          refundUsd: pay.grossUsd,
        });
        await db
          .update(payments)
          .set({ status: 'refunded' })
          .where(eq(payments.id, pay.id));
      }
    }

    const recipient = booking.hostUserId === uid ? booking.guestUserId : booking.hostUserId;
    await createAndPushNotification(realtime, {
      userId: recipient,
      category: status === 'confirmed' ? 'host-approval' : 'session-cancellation',
      title: status === 'confirmed' ? '1-on-1 booking confirmed' : '1-on-1 booking cancelled',
      text: `"${booking.topic}" on ${booking.date} at ${booking.time} was ${status}.`,
      emailDispatched: true,
    });

    res.json({ ok: true, status });
  });

  app.post('/api/subscriptions/checkout', requireAuth, async (req, res) => {
    const tier = req.body?.tier as PlanTierId;
    const priceMap: Record<PlanTierId, number> = { Free: 0, Plus: 14, Pro: 32 };
    if (!(tier in priceMap)) {
      res.status(400).json({ error: 'Invalid subscription tier.' });
      return;
    }

    const uid = req.authUser!.id;
    const amountUsd = priceMap[tier];

    if (amountUsd > 0) {
      const checkout = await createServerCheckout({
        itemType: 'Subscription',
        itemTitle: `PeerGroup ${tier} Monthly Membership`,
        amountUsd,
        hostPlanTier: tier,
        payerEmail: req.authUser!.email,
        metadata: { planTier: tier, payerUserId: uid },
        successUrl: `${APP_BASE_URL}/?plan=${tier}`,
        cancelUrl: `${APP_BASE_URL}/?plan=cancelled`,
      });

      await db.insert(payments).values({
        id: `pay-sub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        payerUserId: uid,
        hostUserId: null,
        stripeSessionId: checkout.stripeSessionId,
        stripePaymentIntentId: checkout.paymentIntentId,
        itemType: 'Subscription',
        itemTitle: `PeerGroup ${tier} Plan`,
        peerName: req.authUser!.email,
        grossUsd: amountUsd,
        commissionUsd: 0,
        netUsd: amountUsd,
        status: checkout.status,
        receiptNumber: checkout.receiptNumber,
        monthLabel: new Date().toLocaleString('en-US', { month: 'short' }),
        date: new Date().toISOString().slice(0, 10),
      });

      await db
        .update(users)
        .set({ planTier: tier, updatedAt: new Date() })
        .where(eq(users.id, uid));

      await createAndPushNotification(realtime, {
        userId: uid,
        category: 'payment-confirmation',
        title: `Switched to PeerGroup ${tier}`,
        text: `Receipt ${checkout.receiptNumber} · Your PeerGroup ${tier} membership is now active.`,
      });

      res.json({
        ok: true,
        tier,
        receiptNumber: checkout.receiptNumber,
        checkoutUrl: checkout.checkoutUrl,
      });
      return;
    }

    await db
      .update(users)
      .set({ planTier: 'Free', updatedAt: new Date() })
      .where(eq(users.id, uid));

    res.json({ ok: true, tier: 'Free' });
  });

  // -------------------------------------------------------------------------
  // 7. Study Rooms
  // -------------------------------------------------------------------------
  app.post('/api/study-rooms', requireAuth, async (req, res) => {
    const schema = z.object({
      title: z.string().min(4).max(140),
      topic: z.string().min(2).max(80),
      description: z.string().min(10).max(800),
      maxParticipants: z.number().int().min(2).max(2000),
      accessType: z.enum(['Public', 'Approval-based']),
      groupId: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid study room details.' });
      return;
    }
    const uid = req.authUser!.id;
    const d = parsed.data;
    if (d.groupId) {
      const [member] = await db
        .select()
        .from(groupMembers)
        .where(
          and(
            eq(groupMembers.groupId, d.groupId),
            eq(groupMembers.userId, uid),
            eq(groupMembers.status, 'member')
          )
        )
        .limit(1);
      if (!member) {
        res.status(403).json({ error: 'Join this community before creating rooms inside it.' });
        return;
      }
    }
    const roomId = `room-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    await db.insert(studyRooms).values({
      id: roomId,
      hostUserId: uid,
      title: sanitizeText(d.title, 140),
      topic: sanitizeText(d.topic, 80),
      description: sanitizeText(d.description, 800),
      maxParticipants: d.maxParticipants,
      accessType: d.accessType,
    });
    if (d.groupId) {
      await db.insert(analyticsEvents).values({
        id: `meta-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        eventName: 'item_group',
        category: 'community_meta',
        metadata: { itemId: roomId, groupId: d.groupId },
      });
    }
    await db.insert(studyRoomMembers).values({
      id: `srm-${roomId}-${uid}`,
      roomId,
      userId: uid,
      status: 'member',
    });

    res.status(201).json({ ok: true, id: roomId });
  });

  app.post('/api/study-rooms/:id/join', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const roomId = req.params.id;
    const [room] = await db
      .select()
      .from(studyRooms)
      .where(eq(studyRooms.id, roomId))
      .limit(1);
    if (!room) {
      res.status(404).json({ error: 'Study room not found.' });
      return;
    }

    const status = room.accessType === 'Public' ? 'member' : 'pending';
    await db
      .insert(studyRoomMembers)
      .values({
        id: `srm-${roomId}-${uid}`,
        roomId,
        userId: uid,
        status,
      })
      .onConflictDoNothing();

    if (status === 'member') {
      const metaEvs = await db
        .select()
        .from(analyticsEvents)
        .where(eq(analyticsEvents.eventName, 'item_group'));
      const roomGroupId = metaEvs.find(
        (e) => (e.metadata as Record<string, unknown>).itemId === roomId
      )?.metadata?.groupId;
      const explicitKind =
        typeof roomGroupId === 'string' && roomGroupId
          ? await resolveGroupKind(roomGroupId)
          : null;
      const creditGroupId =
        explicitKind === 'institute'
          ? (roomGroupId as string)
          : await getUserInstituteGroupId(room.hostUserId);
      if (creditGroupId) {
        const members = await db
          .select()
          .from(studyRoomMembers)
          .where(
            and(
              eq(studyRoomMembers.roomId, roomId),
              eq(studyRoomMembers.status, 'member')
            )
          );
        await awardRoomMilestoneCredits({
          groupId: creditGroupId,
          hostUserId: room.hostUserId,
          sourceId: roomId,
          title: room.title,
          participantCount: members.length,
        });
      }
    }

    res.json({ ok: true, status });
  });

  app.post('/api/study-rooms/:id/leave', requireAuth, async (req, res) => {
    await db
      .delete(studyRoomMembers)
      .where(
        and(
          eq(studyRoomMembers.roomId, req.params.id),
          eq(studyRoomMembers.userId, req.authUser!.id)
        )
      );
    res.json({ ok: true });
  });

  app.post('/api/study-rooms/:id/messages', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const body = sanitizeText(String(req.body?.body || ''), 1000);
    if (!body) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    const [prof] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const id = `rc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    await db.insert(messages).values({
      id,
      channelType: 'study-room',
      channelId: req.params.id,
      senderUserId: uid,
      senderName: prof?.name || 'Peer',
      senderPhotoUrl: prof?.photoUrl || '',
      body,
    });

    realtime.broadcastRoomEvent(req.params.id, {
      type: 'room:chat',
      roomId: req.params.id,
      id,
      senderId: uid,
      authorName: prof?.name || 'Peer',
      body,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    });

    res.status(201).json({ ok: true, id });
  });

  // -------------------------------------------------------------------------
  // 8. Community Discussions
  // -------------------------------------------------------------------------
  app.post('/api/community/posts', requireAuth, async (req, res) => {
    const schema = z.object({
      category: z.string().min(2).max(50),
      kind: z.enum(['Post', 'Question', 'Resource']),
      title: z.string().min(4).max(180),
      body: z.string().min(10).max(2500),
      resourceLabel: z.string().max(160).optional(),
      attachmentUrl: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid post title and message.' });
      return;
    }
    if (parsed.data.attachmentUrl && !isSafeMediaUrl(parsed.data.attachmentUrl)) {
      res.status(400).json({ error: 'Invalid attachment URL.' });
      return;
    }

    const id = `post-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await db.insert(communityPosts).values({
      id,
      authorUserId: req.authUser!.id,
      category: sanitizeText(parsed.data.category, 50),
      kind: parsed.data.kind,
      title: sanitizeText(parsed.data.title, 180),
      body: sanitizeText(parsed.data.body, 2500),
      resourceLabel: parsed.data.resourceLabel
        ? sanitizeText(parsed.data.resourceLabel, 160)
        : null,
      attachmentUrl: parsed.data.attachmentUrl || null,
      likesCount: 0,
      likedByUserIds: [],
    });

    await db.insert(analyticsEvents).values({
      id: `ev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      eventName: 'community_post_created',
      category: 'community',
      metadata: { category: parsed.data.category, kind: parsed.data.kind },
    });

    res.status(201).json({ ok: true, id });
  });

  app.post('/api/community/posts/:id/like', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const [post] = await db
      .select()
      .from(communityPosts)
      .where(eq(communityPosts.id, req.params.id))
      .limit(1);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const liked = post.likedByUserIds.includes(uid);
    const nextIds = liked
      ? post.likedByUserIds.filter((id) => id !== uid)
      : [...post.likedByUserIds, uid];
    const nextCount = liked
      ? Math.max(0, post.likesCount - 1)
      : post.likesCount + 1;

    await db
      .update(communityPosts)
      .set({ likedByUserIds: nextIds, likesCount: nextCount })
      .where(eq(communityPosts.id, post.id));

    res.json({ ok: true, liked: !liked, likesCount: nextCount });
  });

  app.post('/api/community/posts/:id/comments', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const body = sanitizeText(String(req.body?.body || ''), 1200);
    const parentCommentId =
      typeof req.body?.parentCommentId === 'string'
        ? req.body.parentCommentId
        : null;
    if (!body) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }

    const [post] = await db
      .select()
      .from(communityPosts)
      .where(eq(communityPosts.id, req.params.id))
      .limit(1);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const [prof] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const id = `c-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    await db.insert(comments).values({
      id,
      postId: post.id,
      parentCommentId,
      authorUserId: uid,
      authorName: prof?.name || 'Peer',
      body,
    });

    if (post.authorUserId !== uid) {
      await createAndPushNotification(realtime, {
        userId: post.authorUserId,
        category: 'discussion-reply',
        title: 'New reply on your thread',
        text: `${prof?.name || 'A peer'} replied to "${post.title}".`,
      });
    }

    res.status(201).json({ ok: true, id });
  });

  // -------------------------------------------------------------------------
  // 9. Real-Time 1-on-1 Direct Messaging
  // -------------------------------------------------------------------------
  app.post('/api/messages/dm', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many messages sent.' });
      return;
    }
    const uid = req.authUser!.id;
    const recipientUserId = String(req.body?.recipientUserId || '').trim();
    const body = sanitizeText(String(req.body?.body || ''), 1500);
    const attachmentUrl =
      typeof req.body?.attachmentUrl === 'string'
        ? req.body.attachmentUrl.trim()
        : undefined;

    if (!recipientUserId || (!body && !attachmentUrl)) {
      res.status(400).json({ error: 'Recipient and message text are required.' });
      return;
    }
    if (attachmentUrl && !isSafeMediaUrl(attachmentUrl)) {
      res.status(400).json({ error: 'Invalid attachment URL.' });
      return;
    }

    const [recipient] = await db
      .select()
      .from(users)
      .where(eq(users.id, recipientUserId))
      .limit(1);
    if (!recipient) {
      res.status(404).json({ error: 'Recipient peer not found.' });
      return;
    }
    if (!recipient.privacySettings?.allowDirectMessages) {
      res.status(403).json({
        error: 'This peer has disabled incoming direct messages in privacy settings.',
      });
      return;
    }

    const [senderProf] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const channelId = [uid, recipientUserId].sort().join('__');
    const id = `dm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date();

    await db.insert(messages).values({
      id,
      channelType: 'dm',
      channelId,
      senderUserId: uid,
      recipientUserId,
      senderName: senderProf?.name || 'Peer',
      senderPhotoUrl: senderProf?.photoUrl || '',
      body: body || 'Shared an attachment',
      attachmentUrl: attachmentUrl || null,
    });

    const payload = {
      id,
      channelId,
      senderId: uid,
      recipientId: recipientUserId,
      senderName: senderProf?.name || 'Peer',
      senderPhotoUrl: senderProf?.photoUrl || '',
      body: body || 'Shared an attachment',
      attachmentUrl,
      readAt: null,
      createdAt: now.toISOString(),
      timeLabel: 'Just now',
    };

    realtime.pushDirectMessage(recipientUserId, uid, payload);
    await createAndPushNotification(realtime, {
      userId: recipientUserId,
      category: 'new-message',
      title: `Message from ${senderProf?.name || 'Peer'}`,
      text: body.slice(0, 120) || 'Sent an attachment',
    });

    res.status(201).json({ ok: true, message: payload });
  });

  app.post('/api/messages/read', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const peerId = String(req.body?.peerId || '').trim();
    if (!peerId) {
      res.status(400).json({ error: 'peerId required.' });
      return;
    }

    await db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.channelType, 'dm'),
          eq(messages.senderUserId, peerId),
          eq(messages.recipientUserId, uid),
          isNull(messages.readAt)
        )
      );

    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 10. Notifications, Goals, Reviews & Relationships
  // -------------------------------------------------------------------------
  app.post('/api/notifications/read-all', requireAuth, async (req, res) => {
    await db
      .update(notifications)
      .set({ read: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ ok: true });
  });

  app.post('/api/goals', requireAuth, async (req, res) => {
    const schema = z.object({
      title: z.string().min(3).max(160),
      skill: z.string().min(2).max(80),
      targetSessions: z.number().int().min(1).max(100),
      notes: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid learning goal.' });
      return;
    }

    const id = `goal-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    await db.insert(learningGoals).values({
      id,
      userId: req.authUser!.id,
      title: sanitizeText(parsed.data.title, 160),
      skill: sanitizeText(parsed.data.skill, 80),
      targetSessions: parsed.data.targetSessions,
      completedSessions: 0,
      notes: sanitizeText(parsed.data.notes || '', 400),
    });

    res.status(201).json({ ok: true, id });
  });

  app.post('/api/goals/:id/increment', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const [goal] = await db
      .select()
      .from(learningGoals)
      .where(and(eq(learningGoals.id, req.params.id), eq(learningGoals.userId, uid)))
      .limit(1);
    if (!goal) {
      res.status(404).json({ error: 'Learning goal not found.' });
      return;
    }

    const next = Math.min(goal.targetSessions, goal.completedSessions + 1);
    await db
      .update(learningGoals)
      .set({ completedSessions: next })
      .where(eq(learningGoals.id, goal.id));

    await db
      .update(peerProfiles)
      .set({ streakDays: sql`${peerProfiles.streakDays} + 1` })
      .where(eq(peerProfiles.userId, uid));

    res.json({ ok: true, completedSessions: next });
  });

  app.patch('/api/completed-sessions/:id/notes', requireAuth, async (req, res) => {
    const notes = sanitizeText(String(req.body?.notes || ''), 1000);
    await db
      .update(sessionParticipants)
      .set({ personalNotes: notes })
      .where(
        and(
          eq(sessionParticipants.id, req.params.id),
          eq(sessionParticipants.userId, req.authUser!.id)
        )
      );
    res.json({ ok: true });
  });

  app.post('/api/peers/:id/relationship', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const targetId = req.params.id;
    const relationType = req.body?.relationType;
    if (!['follow', 'connect', 'block', 'mute'].includes(relationType)) {
      res.status(400).json({ error: 'Invalid relationship type.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(peerRelationships)
      .where(
        and(
          eq(peerRelationships.actorUserId, uid),
          eq(peerRelationships.targetUserId, targetId),
          eq(peerRelationships.relationType, relationType)
        )
      )
      .limit(1);

    if (existing) {
      await db
        .delete(peerRelationships)
        .where(eq(peerRelationships.id, existing.id));
      res.json({ active: false });
      return;
    }

    await db.insert(peerRelationships).values({
      id: `rel-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      actorUserId: uid,
      targetUserId: targetId,
      relationType,
    });

    if (relationType === 'follow' || relationType === 'connect') {
      const [me] = await db
        .select()
        .from(peerProfiles)
        .where(eq(peerProfiles.userId, uid))
        .limit(1);
      await createAndPushNotification(realtime, {
        userId: targetId,
        category: relationType === 'connect' ? 'new-match' : 'new-follower',
        title: relationType === 'connect' ? 'New peer connection' : 'New follower',
        text:
          relationType === 'connect'
            ? `${me?.name || 'A peer'} connected with you to learn and share skills.`
            : `${me?.name || 'A peer'} started following your Peer profile.`,
      });
    }

    res.json({ active: true });
  });

  // -------------------------------------------------------------------------
  // 10B. Project Showcase Routes
  // -------------------------------------------------------------------------
  const createProjectSchema = z.object({
    title: z.string().min(4).max(140),
    description: z.string().min(16).max(1500),
    skillsUsed: z.array(z.string().min(1).max(60)).min(1).max(12),
    coverImage: z.string().max(400).optional(),
    screenshots: z.array(z.string().max(400)).max(6).optional(),
    demoVideoUrl: z.string().max(300).optional(),
    githubUrl: z.string().max(300).optional(),
    liveDemoUrl: z.string().max(300).optional(),
    status: z.enum(['Idea', 'In progress', 'Completed']),
    collaborators: z.array(z.string().max(80)).max(12).optional(),
    learningJourney: z.string().min(12).max(1200),
    relatedSessionTitle: z.string().max(140).optional(),
    groupId: z.string().max(120).optional(),
    aiVerificationReport: z.any().optional(),
  });

  app.post('/api/projects', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required project fields.' });
      return;
    }
    const d = parsed.data;
    if (d.coverImage && !isSafeMediaUrl(d.coverImage)) {
      res.status(400).json({ error: 'Invalid cover image URL.' });
      return;
    }

    const uid = req.authUser!.id;
    if (d.groupId) {
      const [member] = await db
        .select()
        .from(groupMembers)
        .where(
          and(
            eq(groupMembers.groupId, d.groupId),
            eq(groupMembers.userId, uid),
            eq(groupMembers.status, 'member')
          )
        )
        .limit(1);
      if (!member) {
        res.status(403).json({ error: 'Join this community before uploading projects to it.' });
        return;
      }
    }
    const id = `proj-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const safeCover =
      d.coverImage?.trim() ||
      '/assets/images/project_design_system_1796954431270.jpg';
    const report =
      d.aiVerificationReport && typeof d.aiVerificationReport === 'object'
        ? d.aiVerificationReport
        : null;

    await db.insert(projects).values({
      id,
      creatorUserId: uid,
      title: sanitizeText(d.title, 140),
      description: sanitizeText(d.description, 1500),
      skillsUsed: d.skillsUsed.map((s) => sanitizeText(s, 60)).filter(Boolean),
      coverImage: safeCover,
      screenshots: (d.screenshots ?? [safeCover]).filter((u) => isSafeMediaUrl(u)),
      demoVideoUrl: sanitizeText(d.demoVideoUrl || '', 300),
      githubUrl: sanitizeText(d.githubUrl || '', 300),
      liveDemoUrl: sanitizeText(d.liveDemoUrl || '', 300),
      status: d.status,
      collaborators: (d.collaborators ?? []).map((c) => sanitizeText(c, 80)).filter(Boolean),
      learningJourney: sanitizeText(d.learningJourney, 1200),
      relatedSessionTitle: sanitizeText(d.relatedSessionTitle || '', 140),
      featured: false,
      likesCount: 1,
      likedByUserIds: [uid],
    });

    try {
      if (d.groupId) {
        await db.insert(analyticsEvents).values({
          id: `meta-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          eventName: 'item_group',
          category: 'community_meta',
          metadata: { itemId: id, groupId: d.groupId },
        });
      }
      if (report) {
        await db.insert(analyticsEvents).values({
          id: `rep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          eventName: 'project_ai_report',
          category: 'community_meta',
          metadata: { projectId: id, report } as unknown as Record<string, string | number>,
        });
      }

      if (
        report &&
        typeof report.overallScore === 'number' &&
        verifyVerificationReportSignature(
          uid,
          report.overallScore,
          String(report.verifiedAt || ''),
          typeof report.reportSignature === 'string'
            ? report.reportSignature
            : undefined
        )
      ) {
        const explicitKind = d.groupId ? await resolveGroupKind(d.groupId) : null;
        const creditGroupId =
          explicitKind === 'institute'
            ? d.groupId!
            : await getUserInstituteGroupId(uid);
        if (creditGroupId) {
          await awardProjectTechnicalCredits({
            groupId: creditGroupId,
            creatorUserId: uid,
            projectId: id,
            projectTitle: sanitizeText(d.title, 140),
            overallScore: report.overallScore,
          });
        }
      }
    } catch (metaErr) {
      console.error('[Project Meta/Credit Error]', metaErr);
    }

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, id, workspace });
  });

  const verifySchema = z.object({
    projectId: z.string().max(120).optional(),
    githubUrl: z.string().max(400).optional(),
    code: z.string().max(25_000).optional(),
    title: z.string().max(140).optional(),
    description: z.string().max(1500).optional(),
  });

  const executeProjectVerification = async (
    authUser: { id: string; role: 'peer' | 'admin' },
    data: z.infer<typeof verifySchema>,
    onProgress?: (update: VerifyProgressUpdate) => void
  ) => {
    const { projectId, githubUrl, code, title, description } = data;
    let usedFallback = false;
    const report = await evaluateProjectWithAdaption({
      githubUrl: githubUrl?.trim() || undefined,
      code: code?.trim() || undefined,
      title: title ? sanitizeText(title, 140) : undefined,
      description: description ? sanitizeText(description, 1500) : undefined,
      onProgress: (update) => {
        if (update.usedFallback) usedFallback = true;
        onProgress?.(update);
      },
    });
    report.reportSignature = signVerificationReport(
      authUser.id,
      report.overallScore,
      report.verifiedAt
    );
    // Fire-and-forget continuous learning tracker (redacts secrets/PII, segregates good/medium/bad)
    void recordLearningSample({
      projectId,
      githubUrl: githubUrl?.trim() || undefined,
      title: title ? sanitizeText(title, 140) : undefined,
      description: description ? sanitizeText(description, 1500) : undefined,
      codeExcerpt: code?.trim() || undefined,
      report,
      usedFallback,
    });
    let savedToProject = false;
    let pointsAwardedDelta = 0;
    if (projectId) {
      const [proj] = await db
        .select({
          id: projects.id,
          creatorUserId: projects.creatorUserId,
          title: projects.title,
        })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      const canOverwrite =
        Boolean(proj) &&
        (proj.creatorUserId === authUser.id || authUser.role === 'admin');
      if (proj && canOverwrite) {
        await db.insert(analyticsEvents).values({
          id: `rep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          eventName: 'project_ai_report',
          category: 'community_meta',
          metadata: { projectId: proj.id, report } as unknown as Record<string, string | number>,
        });
        savedToProject = true;
        const metaEvs = await db
          .select()
          .from(analyticsEvents)
          .where(eq(analyticsEvents.eventName, 'item_group'));
        const projGroupId = metaEvs.find(
          (e) => (e.metadata as Record<string, unknown>).itemId === proj.id
        )?.metadata?.groupId;
        const explicitKind =
          typeof projGroupId === 'string' && projGroupId
            ? await resolveGroupKind(projGroupId)
            : null;
        const creditGroupId =
          explicitKind === 'institute'
            ? (projGroupId as string)
            : await getUserInstituteGroupId(proj.creatorUserId);
        if (creditGroupId) {
          pointsAwardedDelta = await awardProjectTechnicalCredits({
            groupId: creditGroupId,
            creatorUserId: proj.creatorUserId,
            projectId: proj.id,
            projectTitle: proj.title,
            overallScore: report.overallScore,
          });
        }
      }
    }
    return { ok: true as const, report, savedToProject, pointsAwardedDelta };
  };

  // Async job queue endpoint (avoids reverse-proxy 502 timeouts on large 200+ file repos)
  app.post('/api/projects/verify/async', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded. Please retry shortly.' });
      return;
    }

    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project verification request.' });
      return;
    }
    if (!parsed.data.githubUrl?.trim() && !parsed.data.code?.trim()) {
      res.status(400).json({ error: 'Provide a GitHub repository URL or code snippet to verify.' });
      return;
    }

    const authUser = req.authUser!;
    const job = enqueueVerifyJob({
      userId: authUser.id,
      runner: (onProgress) => executeProjectVerification(authUser, parsed.data, onProgress),
    });

    res.status(202).json({ ok: true, jobId: job.id, job });
  });

  app.get('/api/projects/verify/jobs/:jobId', requireAuth, (req, res) => {
    const job = getVerifyJob(
      req.params.jobId,
      req.authUser!.id,
      req.authUser!.role === 'admin'
    );
    if (!job) {
      res.status(404).json({ error: 'Verification job not found.' });
      return;
    }
    res.json({ ok: true, job });
  });

  app.post('/api/projects/verify', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded. Please retry shortly.' });
      return;
    }

    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project verification request.' });
      return;
    }

    if (!parsed.data.githubUrl?.trim() && !parsed.data.code?.trim()) {
      res.status(400).json({ error: 'Provide a GitHub repository URL or code snippet to verify.' });
      return;
    }

    try {
      const result = await executeProjectVerification(req.authUser!, parsed.data);
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to verify project with Adaption AI.';
      res.status(400).json({ error: message });
    }
  });

  // Admin-only Adaption AI continuous learning tracker, triage & dataset export
  app.get('/api/admin/adaption/learning/stats', requireAdmin, async (_req, res) => {
    try {
      const stats = await getLearningStats();
      res.json({ ok: true, ...stats });
    } catch {
      res.status(500).json({ error: 'Unable to load Adaption learning stats.' });
    }
  });

  app.get('/api/admin/adaption/learning/samples', requireAdmin, async (req, res) => {
    const rawTier = typeof req.query.tier === 'string' ? req.query.tier : undefined;
    const tier =
      rawTier === 'good' ||
      rawTier === 'silver_unverified' ||
      rawTier === 'medium' ||
      rawTier === 'bad'
        ? rawTier
        : undefined;
    const limit = Number(req.query.limit) || 100;
    try {
      const samples = await listLearningSamples({ tier, limit });
      res.json({ ok: true, count: samples.length, samples });
    } catch {
      res.status(500).json({ error: 'Unable to load learning samples.' });
    }
  });

  app.post('/api/admin/adaption/learning/samples/:id/review', requireAdmin, async (req, res) => {
    const reviewSchema = z.object({
      verdict: z.enum(['pending', 'approved', 'rejected', 'needs_optimization']),
    });
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid review verdict.' });
      return;
    }
    try {
      const updated = await reviewLearningSample(req.params.id, parsed.data.verdict);
      if (!updated) {
        res.status(404).json({ error: 'Learning sample not found.' });
        return;
      }
      res.json({ ok: true, sample: updated });
    } catch {
      res.status(500).json({ error: 'Unable to update learning sample verdict.' });
    }
  });

  app.post('/api/admin/adaption/learning/optimize', requireAdmin, async (_req, res) => {
    try {
      const summary = await optimizeAllMediumSamples();
      res.json({ ok: true, ...summary });
    } catch {
      res.status(500).json({ error: 'Unable to optimize medium samples.' });
    }
  });

  app.post('/api/admin/adaption/learning/judge', requireAdmin, async (req, res) => {
    const batchSchema = z.object({
      batchSize: z.number().int().min(1).max(50).optional(),
    });
    const parsed = batchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid judge batch request.' });
      return;
    }
    try {
      const result = await processPendingJudgeBatch({ batchSize: parsed.data.batchSize });
      res.json({ ok: true, ...result });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to process pending judge batch.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/admin/adaption/learning/export', requireAdmin, async (req, res) => {
    const format = req.query.format === 'dpo' ? 'dpo' : 'sft';
    const rawRatio = Number(req.query.trainRatio);
    const trainRatio = Number.isFinite(rawRatio) ? rawRatio : 0.85;
    const stripMeta = req.query.stripMeta === 'true';
    try {
      const samples = await listLearningSamples({ limit: 500 });
      const dataset = buildTrainingDataset(samples, { format, trainRatio, stripMeta });
      res.json({ ok: true, ...dataset });
    } catch {
      res.status(500).json({ error: 'Unable to export training dataset.' });
    }
  });

  app.post('/api/admin/adaption/learning/runs', requireAdmin, async (req, res) => {
    const metricsSchema = z.object({
      jsonValidityRate: z.number().finite().min(0).max(1),
      holdoutScoreMAE: z.number().finite().min(0),
      hallucinatedFileRate: z.number().finite().min(0).max(1),
      adversarialInjectionPassRate: z.number().finite().min(0).max(1),
    });
    const runSchema = z.object({
      baseModel: z.string().min(1).max(160),
      candidateModel: z.string().min(1).max(160),
      datasetFormat: z.enum(['sft', 'dpo']).default('sft'),
      trainSamplesCount: z.number().int().min(0),
      holdoutSamplesCount: z.number().int().min(0),
      baseline: metricsSchema.optional(),
      candidate: metricsSchema.optional(),
      notes: z.string().max(1000).optional(),
    });
    const parsed = runSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid training run payload.' });
      return;
    }
    try {
      const run = await recordTrainingRun(parsed.data);
      res.status(201).json({ ok: true, run });
    } catch {
      res.status(500).json({ error: 'Unable to record training run.' });
    }
  });

  app.post('/api/projects/:id/like', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const [proj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, req.params.id))
      .limit(1);
    if (!proj) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const existing = proj.likedByUserIds ?? [];
    const alreadyLiked = existing.includes(uid);
    const nextLiked = alreadyLiked
      ? existing.filter((x) => x !== uid)
      : [...existing, uid];
    const nextCount = Math.max(0, proj.likesCount + (alreadyLiked ? -1 : 1));

    await db
      .update(projects)
      .set({ likesCount: nextCount, likedByUserIds: nextLiked })
      .where(eq(projects.id, proj.id));

    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, liked: !alreadyLiked, likesCount: nextCount, workspace });
  });

  app.post('/api/projects/:id/comments', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const schema = z.object({
      body: z.string().min(2).max(1000),
      kind: z.enum(['comment', 'feedback']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please write a comment or feedback note.' });
      return;
    }

    const uid = req.authUser!.id;
    const [proj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, req.params.id))
      .limit(1);
    if (!proj) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const [author] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const id = `pc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await db.insert(projectComments).values({
      id,
      projectId: proj.id,
      authorUserId: uid,
      authorName: author?.name || 'Peer Builder',
      authorPhotoUrl: author?.photoUrl || '',
      kind: parsed.data.kind ?? 'comment',
      body: sanitizeText(parsed.data.body, 1000),
    });

    if (proj.creatorUserId !== uid) {
      await createAndPushNotification(realtime, {
        userId: proj.creatorUserId,
        category: 'project-comment',
        title:
          parsed.data.kind === 'feedback'
            ? 'New feedback on your project'
            : 'New comment on your project',
        text: `${author?.name || 'A peer'} commented on "${proj.title}".`,
      });
    }

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, id, workspace });
  });


  // -------------------------------------------------------------------------
  // 10C. Community Groups Routes
  // -------------------------------------------------------------------------
  const createGroupSchema = z.object({
    name: z.string().min(4).max(120),
    category: z.enum([
      'Skills',
      'Interests',
      'College',
      'Location',
      'Career goals',
      'Projects',
      'Exam preparation',
      'Study topics',
    ]),
    description: z.string().min(14).max(1000),
    accessType: z.enum(['Public', 'Private']),
    groupKind: z.enum(['normal', 'institute']).optional(),
    locationOrCollege: z.string().max(120).optional(),
  });

  app.post('/api/groups', requireAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required group fields.' });
      return;
    }
    const uid = req.authUser!.id;
    const d = parsed.data;
    const groupKind: 'normal' | 'institute' =
      d.groupKind ?? (d.category === 'College' ? 'institute' : 'normal');
    if (groupKind === 'institute') {
      const existingInst = await getUserInstituteGroupId(uid);
      if (existingInst) {
        res.status(400).json({
          error:
            'You can only belong to one Institute-level group at a time. Leave your current institute group first.',
        });
        return;
      }
    }
    const id = `grp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    await db.insert(communityGroups).values({
      id,
      creatorUserId: uid,
      name: sanitizeText(d.name, 120),
      category: d.category,
      description: sanitizeText(d.description, 1000),
      accessType: groupKind === 'institute' ? 'Private' : d.accessType,
      locationOrCollege: sanitizeText(d.locationOrCollege || 'Online · Global', 120),
      pinnedResources: [],
    });

    await db.insert(analyticsEvents).values({
      id: `gkind-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      eventName: 'group_kind',
      category: 'community_meta',
      metadata: { groupId: id, groupKind },
    });

    await db.insert(groupMembers).values({
      id: `gm-${id}-${uid}`,
      groupId: id,
      userId: uid,
      role: 'host',
      status: 'member',
    });

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, id, workspace });
  });


  app.post('/api/groups/:id/join', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, grp.id), eq(groupMembers.userId, uid)))
      .limit(1);

    if (!existing) {
      const targetKind = await resolveGroupKind(grp.id, grp.category);
      if (targetKind === 'institute') {
        const existingInst = await getUserInstituteGroupId(uid);
        if (existingInst && existingInst !== grp.id) {
          res.status(400).json({
            error:
              'You can only belong to one Institute-level group at a time. Leave your current institute group first.',
          });
          return;
        }
      }
      const nextStatus =
        targetKind === 'institute' || grp.accessType === 'Private'
          ? 'pending'
          : 'member';
      await db.insert(groupMembers).values({
        id: `gm-${grp.id}-${uid}`,
        groupId: grp.id,
        userId: uid,
        role: 'member',
        status: nextStatus,
      });

      const [me] = await db
        .select()
        .from(peerProfiles)
        .where(eq(peerProfiles.userId, uid))
        .limit(1);

      if (grp.creatorUserId !== uid) {
        await createAndPushNotification(realtime, {
          userId: grp.creatorUserId,
          category: nextStatus === 'pending' ? 'join-request' : 'group-activity',
          title:
            nextStatus === 'pending'
              ? `Join request for ${grp.name}`
              : `New member in ${grp.name}`,
          text:
            nextStatus === 'pending'
              ? `${me?.name || 'A peer'} requested to join your private group.`
              : `${me?.name || 'A peer'} joined ${grp.name}.`,
        });
      }
    }

    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, workspace });
  });

  app.post('/api/groups/:id/leave', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    await db
      .delete(groupMembers)
      .where(
        and(eq(groupMembers.groupId, req.params.id), eq(groupMembers.userId, uid))
      );
    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, workspace });
  });

  async function isCommunityAdmin(
    groupId: string,
    userId: string,
    platformRole: 'peer' | 'admin'
  ): Promise<boolean> {
    if (platformRole === 'admin') return true;
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, groupId))
      .limit(1);
    if (!grp) return false;
    if (grp.creatorUserId === userId) return true;
    const [member] = await db
      .select()
      .from(groupMembers)
      .where(
        and(
          eq(groupMembers.groupId, groupId),
          eq(groupMembers.userId, userId),
          eq(groupMembers.status, 'member')
        )
      )
      .limit(1);
    return member?.role === 'host' || member?.role === 'admin';
  }

  app.post('/api/groups/:id/requests/:userId', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const canAdmin = await isCommunityAdmin(grp.id, uid, req.authUser!.role);
    if (!canAdmin) {
      res.status(403).json({ error: 'Only community admins can moderate join requests.' });
      return;
    }

    const decision = req.body?.decision === 'approve' ? 'approve' : 'decline';
    const targetUserId = req.params.userId;

    if (decision === 'approve') {
      const targetKind = await resolveGroupKind(grp.id, grp.category);
      if (targetKind === 'institute') {
        const existingInst = await getUserInstituteGroupId(targetUserId);
        if (existingInst && existingInst !== grp.id) {
          res.status(400).json({
            error:
              'This student is already a member of another Institute-level group.',
          });
          return;
        }
      }
      await db
        .update(groupMembers)
        .set({ status: 'member' })
        .where(
          and(
            eq(groupMembers.groupId, grp.id),
            eq(groupMembers.userId, targetUserId)
          )
        );
      await createAndPushNotification(realtime, {
        userId: targetUserId,
        category: 'host-approval',
        title: `Approved for ${grp.name}`,
        text: `Your request to join "${grp.name}" was approved.`,
      });
    } else {
      await db
        .delete(groupMembers)
        .where(
          and(
            eq(groupMembers.groupId, grp.id),
            eq(groupMembers.userId, targetUserId)
          )
        );
    }

    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, workspace });
  });

  app.delete('/api/groups/:id/members/:userId', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const canAdmin = await isCommunityAdmin(grp.id, uid, req.authUser!.role);
    if (!canAdmin) {
      res.status(403).json({ error: 'Only community admins can remove members.' });
      return;
    }
    if (req.params.userId === grp.creatorUserId) {
      res.status(400).json({ error: 'Cannot remove the group host.' });
      return;
    }
    await db
      .delete(groupMembers)
      .where(
        and(
          eq(groupMembers.groupId, grp.id),
          eq(groupMembers.userId, req.params.userId)
        )
      );
    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, workspace });
  });

  // Promote or demote a community member to/from Admin
  app.post('/api/groups/:id/admins', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const targetUserId = String(req.body?.userId || '').trim();
    const nextRole = req.body?.role === 'admin' ? 'admin' : 'member';
    if (!targetUserId) {
      res.status(400).json({ error: 'Target userId is required.' });
      return;
    }

    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Community not found.' });
      return;
    }
    const canAdmin = await isCommunityAdmin(grp.id, uid, req.authUser!.role);
    if (!canAdmin) {
      res.status(403).json({ error: 'Only community admins can manage admin roles.' });
      return;
    }
    if (targetUserId === grp.creatorUserId) {
      res.status(400).json({ error: 'Cannot change the primary creator role.' });
      return;
    }

    await db
      .update(groupMembers)
      .set({ role: nextRole })
      .where(
        and(
          eq(groupMembers.groupId, grp.id),
          eq(groupMembers.userId, targetUserId),
          eq(groupMembers.status, 'member')
        )
      );

    await createAndPushNotification(realtime, {
      userId: targetUserId,
      category: 'group-activity',
      title: nextRole === 'admin' ? `Admin role in ${grp.name}` : `Role updated in ${grp.name}`,
      text:
        nextRole === 'admin'
          ? `You were promoted to Community Admin in "${grp.name}".`
          : `Your role in "${grp.name}" was updated to Member.`,
    });

    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, workspace });
  });

  // Save a recorded community session video for admin review
  app.post('/api/groups/:id/recordings', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const schema = z.object({
      title: z.string().min(2).max(160),
      recordingUrl: z.string().min(4).max(400),
      sessionId: z.string().max(120).optional(),
      durationSeconds: z.number().int().min(0).max(36000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafeMediaUrl(parsed.data.recordingUrl)) {
      res.status(400).json({ error: 'Invalid community recording payload.' });
      return;
    }

    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Community not found.' });
      return;
    }

    const id = `rec-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const caps = await getSchemaCapabilities();
    if (caps.hasCommunityRecordingsTable) {
      await db.insert(communityRecordings).values({
        id,
        groupId: grp.id,
        sessionId: parsed.data.sessionId || null,
        hostUserId: uid,
        title: sanitizeText(parsed.data.title, 160),
        recordingUrl: parsed.data.recordingUrl.trim(),
        durationSeconds: parsed.data.durationSeconds ?? 0,
        reviewStatus: 'pending',
        reviewNote: '',
      });
    } else {
      await db.insert(analyticsEvents).values({
        id,
        eventName: 'community_recording',
        category: 'community_recording',
        metadata: {
          groupId: grp.id,
          sessionId: parsed.data.sessionId || '',
          hostUserId: uid,
          title: sanitizeText(parsed.data.title, 160),
          recordingUrl: parsed.data.recordingUrl.trim(),
          durationSeconds: parsed.data.durationSeconds ?? 0,
          reviewStatus: 'pending',
          reviewNote: '',
        },
      });
    }

    const adminRows = await db
      .select()
      .from(groupMembers)
      .where(
        and(eq(groupMembers.groupId, grp.id), eq(groupMembers.status, 'member'))
      );
    for (const m of adminRows) {
      if ((m.role === 'host' || m.role === 'admin') && m.userId !== uid) {
        await createAndPushNotification(realtime, {
          userId: m.userId,
          category: 'group-activity',
          title: `New session recording in ${grp.name}`,
          text: `"${sanitizeText(parsed.data.title, 100)}" is ready for admin review.`,
        });
      }
    }

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, id, workspace });
  });

  // Community Admin review of a session recording
  app.put('/api/groups/:id/recordings/:recordingId/review', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const canAdmin = await isCommunityAdmin(req.params.id, uid, req.authUser!.role);
    if (!canAdmin) {
      res.status(403).json({ error: 'Only community admins can review recordings.' });
      return;
    }
    const reviewStatus = req.body?.reviewStatus === 'flagged' ? 'flagged' : 'approved';
    const reviewNote = sanitizeText(String(req.body?.reviewNote || ''), 500);
    const caps = await getSchemaCapabilities();

    if (caps.hasCommunityRecordingsTable) {
      await db
        .update(communityRecordings)
        .set({
          reviewStatus,
          reviewNote,
          reviewedByAdminId: uid,
        })
        .where(
          and(
            eq(communityRecordings.id, req.params.recordingId),
            eq(communityRecordings.groupId, req.params.id)
          )
        );
    } else {
      const [rec] = await db
        .select()
        .from(analyticsEvents)
        .where(eq(analyticsEvents.id, req.params.recordingId))
        .limit(1);
      if (rec) {
        await db
          .update(analyticsEvents)
          .set({
            metadata: {
              ...(rec.metadata as Record<string, string | number>),
              reviewStatus,
              reviewNote,
              reviewedByAdminId: uid,
            },
          })
          .where(eq(analyticsEvents.id, rec.id));
      }
    }

    const workspace = await buildWorkspaceBootstrap(uid);
    res.json({ ok: true, workspace });
  });

  app.post('/api/groups/:id/posts', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const body = sanitizeText(String(req.body?.body || ''), 1200);
    if (body.length < 3) {
      res.status(400).json({ error: 'Write a post of at least 3 characters.' });
      return;
    }
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const [author] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    await db.insert(groupPosts).values({
      id: `gp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      groupId: grp.id,
      authorUserId: uid,
      authorName: author?.name || 'Peer Member',
      authorPhotoUrl: author?.photoUrl || '',
      body,
      pinned: Boolean(req.body?.pinned) && grp.creatorUserId === uid,
    });

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, workspace });
  });

  app.post('/api/groups/:id/resources', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const title = sanitizeText(String(req.body?.title || ''), 120);
    const url = String(req.body?.url || '').trim();
    if (title.length < 3 || !/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: 'Provide a resource title and valid http(s) link.' });
      return;
    }
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const [author] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const nextResources = [
      ...(grp.pinnedResources ?? []),
      {
        id: `res-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        title,
        url,
        addedBy: author?.name || 'Peer Member',
      },
    ];
    await db
      .update(communityGroups)
      .set({ pinnedResources: nextResources })
      .where(eq(communityGroups.id, grp.id));

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, workspace });
  });

  app.post('/api/groups/:id/chat', requireAuth, async (req, res) => {
    const uid = req.authUser!.id;
    const body = sanitizeText(String(req.body?.body || ''), 800);
    if (!body) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    const [grp] = await db
      .select()
      .from(communityGroups)
      .where(eq(communityGroups.id, req.params.id))
      .limit(1);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const [author] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    await db.insert(messages).values({
      id: `gc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      channelType: 'group',
      channelId: grp.id,
      senderUserId: uid,
      senderName: author?.name || 'Peer Member',
      senderPhotoUrl: author?.photoUrl || '',
      body,
    });

    const workspace = await buildWorkspaceBootstrap(uid);
    res.status(201).json({ ok: true, workspace });
  });

  app.post('/api/moderation/report', requireAuth, async (req, res) => {
    const rate = reportLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many reports submitted. Please wait.' });
      return;
    }

    const schema = z.object({
      targetType: z.enum(['user', 'post', 'project', 'group', 'session']),
      targetId: z.string().min(1).max(120),
      targetLabel: z.string().min(1).max(200),
      reason: z.string().min(2).max(120),
      details: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid safety report payload.' });
      return;
    }

    const uid = req.authUser!.id;
    const [prof] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, uid))
      .limit(1);

    const id = `rep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await db.insert(reports).values({
      id,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      targetLabel: sanitizeText(parsed.data.targetLabel, 200),
      reporterUserId: uid,
      reporterName: prof?.name || req.authUser!.email,
      reason: sanitizeText(parsed.data.reason, 120),
      details: sanitizeText(parsed.data.details || '', 1000),
      status: 'pending',
    });

    res.status(201).json({ ok: true, id });
  });

  // -------------------------------------------------------------------------
  // 11. Secure File & Media Uploads (Type/Size Validation + Path Confinement)
  // -------------------------------------------------------------------------
  app.post(
    '/api/uploads',
    requireAuth,
    uploadMiddleware.single('file'),
    async (req, res) => {
      const rate = uploadLimiter.check(clientKey(req));
      if (!rate.allowed) {
        res.status(429).json({ error: 'Upload limit reached. Please wait a minute.' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }

      const kindRaw = String(req.body?.kind || 'attachment');
      const kind = (['avatar', 'cover', 'resource', 'attachment', 'certificate'].includes(
        kindRaw
      )
        ? kindRaw
        : 'attachment') as 'avatar' | 'cover' | 'resource' | 'attachment' | 'certificate';

      const check = validateUploadFile({
        kind,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        originalName: file.originalname,
      });

      if (!check.valid || !check.safeExt) {
        res.status(400).json({ error: check.error || 'Invalid file.' });
        return;
      }

      const filename = `${kind}-${Date.now()}-${crypto
        .randomBytes(6)
        .toString('hex')}${check.safeExt}`;
      const safePath = resolveConfinedPath(UPLOADS_DIR, filename);
      if (!safePath) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }

      const safeOriginalName = sanitizeText(file.originalname, 120);
      await persistUploadedFile({
        uploadsDir: UPLOADS_DIR,
        filename,
        uploaderUserId: req.authUser!.id,
        kind,
        mimeType: file.mimetype,
        originalName: safeOriginalName,
        sizeBytes: file.size,
        buffer: file.buffer,
      });

      res.status(201).json({
        ok: true,
        url: `/uploads/${filename}`,
        name: safeOriginalName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
      });
    }
  );

  app.get('/uploads/:filename', async (req, res) => {
    const safePath = resolveConfinedPath(UPLOADS_DIR, req.params.filename);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    try {
      const found = await loadUploadedFile({
        uploadsDir: UPLOADS_DIR,
        filename: req.params.filename,
      });
      if (!found) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      if ('localPath' in found) {
        res.sendFile(found.localPath);
      } else {
        if (found.mimeType) {
          res.type(found.mimeType);
        }
        res.send(found.buffer);
      }
    } catch {
      res.status(404).json({ error: 'File not found.' });
    }
  });

  // -------------------------------------------------------------------------
  // 12. Privacy-Conscious Analytics & Public Shareable Profiles/Masterclasses
  // -------------------------------------------------------------------------
  app.post('/api/analytics/event', optionalAuth, async (req, res) => {
    const rate = writeLimiter.check(clientKey(req));
    if (!rate.allowed) {
      res.status(429).json({ ok: false });
      return;
    }
    const eventName = sanitizeText(String(req.body?.eventName || ''), 60);
    if (!eventName) {
      res.status(400).json({ error: 'eventName required.' });
      return;
    }
    const category = sanitizeText(String(req.body?.category || 'engagement'), 40);
    const metadata = sanitizeAnalyticsMetadata(req.body?.metadata);

    try {
      await db.insert(analyticsEvents).values({
        id: `ev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        eventName,
        category,
        metadata,
      });
    } catch (err) {
      console.warn('[Analytics Insert Error]', err instanceof Error ? err.message : err);
    }

    res.status(202).json({ ok: true });
  });

  app.get('/api/public/peers/:id', async (req, res) => {
    const peerId = req.params.id;
    const [u] = await db
      .select()
      .from(users)
      .where(eq(users.id, peerId))
      .limit(1);
    const [p] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, peerId))
      .limit(1);

    if (!u || !p || u.status === 'blocked' || !u.privacySettings?.publicProfile) {
      res.status(404).json({ error: 'Public peer profile not available.' });
      return;
    }

    const [peerSkills, peerReviews, hostedSessions, hostedMasterclasses] =
      await Promise.all([
        db.select().from(skills).where(eq(skills.userId, peerId)),
        db
          .select()
          .from(reviews)
          .where(eq(reviews.targetUserId, peerId))
          .orderBy(desc(reviews.createdAt)),
        db.select().from(sessions).where(eq(sessions.hostUserId, peerId)),
        db
          .select()
          .from(masterclasses)
          .where(
            and(
              eq(masterclasses.hostUserId, peerId),
              eq(masterclasses.approvalStatus, 'approved')
            )
          ),
      ]);

    res.json({
      id: u.id,
      name: p.name,
      photoUrl: p.photoUrl,
      bio: p.bio,
      skillLevel: p.skillLevel,
      experience: p.experience,
      languages: p.languages,
      locationTimezone: p.locationTimezone,
      college: p.college ?? '',
      linkedinUrl: p.linkedinUrl ?? '',
      githubUrl: p.githubUrl ?? '',
      certificates: Array.isArray(p.certificates) ? p.certificates : [],
      verified: p.verified,
      sessionsHosted: p.sessionsHosted,
      sessionsAttended: p.sessionsAttended,
      skillsToLearn: peerSkills.filter((s) => s.kind === 'learn').map((s) => s.name),
      skillsToShare: peerSkills.filter((s) => s.kind === 'share').map((s) => s.name),
      reviews: peerReviews.map((r) => ({
        id: r.id,
        authorName: r.authorName,
        sessionTitle: r.sessionTitle,
        rating: r.rating,
        comment: r.comment,
      })),
      hostedSessionsCount: hostedSessions.length,
      masterclasses: hostedMasterclasses.map((mc) => ({
        id: mc.id,
        title: mc.title,
        topic: mc.topic,
        priceUsd: mc.priceUsd,
        date: mc.date,
        time: mc.time,
      })),
    });
  });

  app.get('/api/public/masterclasses/:id', async (req, res) => {
    const [mc] = await db
      .select()
      .from(masterclasses)
      .where(eq(masterclasses.id, req.params.id))
      .limit(1);

    if (!mc || mc.approvalStatus === 'rejected') {
      res.status(404).json({ error: 'Masterclass not found.' });
      return;
    }

    const [host] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, mc.hostUserId))
      .limit(1);

    res.json({
      id: mc.id,
      title: mc.title,
      description: mc.description,
      coverImage: mc.coverImage,
      topic: mc.topic,
      skillLevel: mc.skillLevel,
      learningOutcomes: mc.learningOutcomes,
      date: mc.date,
      time: mc.time,
      durationMinutes: mc.durationMinutes,
      maxSeats: mc.maxSeats,
      seatsReserved: mc.seatsReserved,
      priceUsd: mc.priceUsd,
      cancellationPolicy: mc.cancellationPolicy,
      hostPeerId: mc.hostUserId,
      hostName: host?.name ?? 'Peer Host',
      hostPhotoUrl: host?.photoUrl ?? '',
      hostVerified: Boolean(host?.verified),
    });
  });

  app.get('/api/public/rooms/:id', async (req, res) => {
    try {
      const roomId = req.params.id;
      const [session] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.id, roomId))
        .limit(1);

      if (session) {
        const [host] = await db
          .select()
          .from(peerProfiles)
          .where(eq(peerProfiles.userId, session.hostUserId))
          .limit(1);
        res.json({
          id: session.id,
          kind: 'Public Session',
          title: session.title,
          topic: session.topic,
          description: session.description,
          date: session.date,
          time: session.time,
          durationMinutes: session.durationMinutes,
          maxParticipants: session.maxParticipants,
          accessType: session.accessType,
          hostPeerId: session.hostUserId,
          hostName: host?.name ?? 'Peer Host',
          hostPhotoUrl: host?.photoUrl ?? '',
          hostVerified: Boolean(host?.verified),
        });
        return;
      }

      const [studyRoom] = await db
        .select()
        .from(studyRooms)
        .where(eq(studyRooms.id, roomId))
        .limit(1);

      if (studyRoom) {
        const [host] = await db
          .select()
          .from(peerProfiles)
          .where(eq(peerProfiles.userId, studyRoom.hostUserId))
          .limit(1);
        res.json({
          id: studyRoom.id,
          kind: 'Group Study Room',
          title: studyRoom.title,
          topic: studyRoom.topic,
          description: studyRoom.description,
          date: 'Live now',
          time: 'Drop-in',
          durationMinutes: 60,
          maxParticipants: studyRoom.maxParticipants,
          accessType: studyRoom.accessType,
          hostPeerId: studyRoom.hostUserId,
          hostName: host?.name ?? 'Peer Host',
          hostPhotoUrl: host?.photoUrl ?? '',
          hostVerified: Boolean(host?.verified),
        });
        return;
      }

      const [mc] = await db
        .select()
        .from(masterclasses)
        .where(eq(masterclasses.id, roomId))
        .limit(1);

      if (mc && mc.approvalStatus !== 'rejected') {
        const [host] = await db
          .select()
          .from(peerProfiles)
          .where(eq(peerProfiles.userId, mc.hostUserId))
          .limit(1);
        res.json({
          id: mc.id,
          kind: 'Paid Masterclass',
          title: mc.title,
          topic: mc.topic,
          description: mc.description,
          date: mc.date,
          time: mc.time,
          durationMinutes: mc.durationMinutes,
          maxParticipants: mc.maxSeats,
          accessType: 'Public',
          hostPeerId: mc.hostUserId,
          hostName: host?.name ?? 'Peer Host',
          hostPhotoUrl: host?.photoUrl ?? '',
          hostVerified: Boolean(host?.verified),
        });
        return;
      }

      const [booking] = await db
        .select({
          id: bookings.id,
          hostUserId: bookings.hostUserId,
          topic: bookings.topic,
          date: bookings.date,
          time: bookings.time,
          durationMinutes: bookings.durationMinutes,
        })
        .from(bookings)
        .where(eq(bookings.id, roomId))
        .limit(1);

      if (booking) {
        const [host] = await db
          .select()
          .from(peerProfiles)
          .where(eq(peerProfiles.userId, booking.hostUserId))
          .limit(1);
        res.json({
          id: booking.id,
          kind: 'Private 1-on-1',
          title: `1-on-1: ${booking.topic}`,
          topic: booking.topic,
          description: 'Join this live 1-on-1 peer session on PeerGroup.',
          date: booking.date,
          time: booking.time,
          durationMinutes: booking.durationMinutes,
          maxParticipants: 2,
          accessType: 'Invite',
          hostPeerId: booking.hostUserId,
          hostName: host?.name ?? 'Peer Host',
          hostPhotoUrl: host?.photoUrl ?? '',
          hostVerified: Boolean(host?.verified),
        });
        return;
      }

      res.status(404).json({ error: 'Meeting room not found.' });
    } catch (err) {
      console.error('[Public Room Lookup Error]', err instanceof Error ? err.message : err);
      res.status(503).json({ error: 'Unable to load meeting details right now.' });
    }
  });

  // -------------------------------------------------------------------------
  // 13. Admin & Moderation Operations (Strict RBAC + Audit History)
  // -------------------------------------------------------------------------
  app.post('/api/admin/reports/:id', requireAuth, requireAdmin, async (req, res) => {
    const status = req.body?.status;
    if (!['resolved', 'dismissed', 'reviewed'].includes(status)) {
      res.status(400).json({ error: 'Invalid report resolution status.' });
      return;
    }
    await db
      .update(reports)
      .set({ status })
      .where(eq(reports.id, req.params.id));

    await logAdminAudit({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      actionType: `report_${status}`,
      targetType: 'report',
      targetId: req.params.id,
      details: `Marked safety report ${req.params.id} as ${status}.`,
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/peers/:id/verify', requireAuth, requireAdmin, async (req, res) => {
    const [prof] = await db
      .select()
      .from(peerProfiles)
      .where(eq(peerProfiles.userId, req.params.id))
      .limit(1);
    if (!prof) {
      res.status(404).json({ error: 'Peer not found.' });
      return;
    }
    const nextVerified = !prof.verified;

    await db
      .update(peerProfiles)
      .set({ verified: nextVerified })
      .where(eq(peerProfiles.userId, req.params.id));

    await logAdminAudit({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      actionType: nextVerified ? 'peer_verified' : 'peer_unverified',
      targetType: 'user',
      targetId: req.params.id,
      details: `${nextVerified ? 'Verified' : 'Removed verification from'} peer ${prof.name}.`,
    });
    res.json({ ok: true, verified: nextVerified });
  });

  app.post('/api/admin/peers/:id/status', requireAuth, requireAdmin, async (req, res) => {
    const status = req.body?.status;
    if (!['active', 'flagged', 'blocked'].includes(status)) {
      res.status(400).json({ error: 'Invalid peer account status.' });
      return;
    }
    await db
      .update(users)
      .set({ status, updatedAt: new Date() })
      .where(eq(users.id, req.params.id));

    await logAdminAudit({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      actionType: `peer_status_${status}`,
      targetType: 'user',
      targetId: req.params.id,
      details: `Updated peer ${req.params.id} status to ${status}.`,
    });
    res.json({ ok: true, status });
  });

  app.post('/api/admin/posts/:id/remove', requireAuth, requireAdmin, async (req, res) => {
    const [post] = await db
      .select()
      .from(communityPosts)
      .where(eq(communityPosts.id, req.params.id))
      .limit(1);
    if (!post) {
      res.status(404).json({ error: 'Community post not found.' });
      return;
    }
    const nextRemoved = !post.removedByMod;
    await db
      .update(communityPosts)
      .set({ removedByMod: nextRemoved })
      .where(eq(communityPosts.id, post.id));

    await logAdminAudit({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      actionType: nextRemoved ? 'post_removed' : 'post_restored',
      targetType: 'post',
      targetId: post.id,
      details: `${nextRemoved ? 'Removed' : 'Restored'} community post "${post.title}".`,
    });
    res.json({ ok: true, removedByMod: nextRemoved });
  });

  app.post(
    '/api/admin/masterclasses/:id/approval',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      const approvalStatus = req.body?.approvalStatus;
      if (!['approved', 'pending', 'rejected'].includes(approvalStatus)) {
        res.status(400).json({ error: 'Invalid approval status.' });
        return;
      }
      const [mc] = await db
        .select()
        .from(masterclasses)
        .where(eq(masterclasses.id, req.params.id))
        .limit(1);
      if (!mc) {
        res.status(404).json({ error: 'Masterclass not found.' });
        return;
      }
      await db
        .update(masterclasses)
        .set({ approvalStatus })
        .where(eq(masterclasses.id, mc.id));

      await logAdminAudit({
        adminUserId: req.authUser!.id,
        adminEmail: req.authUser!.email,
        actionType: `masterclass_${approvalStatus}`,
        targetType: 'masterclass',
        targetId: mc.id,
        details: `Set masterclass "${mc.title}" approval to ${approvalStatus}.`,
      });
      res.json({ ok: true, approvalStatus });
    }
  );

  app.post('/api/admin/payments/:id/refund', requireAuth, requireAdmin, async (req, res) => {
    const [pay] = await db
      .select()
      .from(payments)
      .where(eq(payments.id, req.params.id))
      .limit(1);
    if (!pay) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const refundRes = await issueServerRefund({
      paymentIntentId: pay.stripePaymentIntentId,
      refundUsd: pay.grossUsd,
    });
    await db
      .update(payments)
      .set({ status: 'refunded' })
      .where(eq(payments.id, pay.id));
    if (pay.bookingId) {
      await db
        .update(bookings)
        .set({ status: 'cancelled', refundedUsd: pay.grossUsd })
        .where(eq(bookings.id, pay.bookingId));
    }

    await logAdminAudit({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      actionType: 'payment_refunded',
      targetType: 'payment',
      targetId: pay.id,
      details: `Issued $${pay.grossUsd.toFixed(2)} refund (${refundRes.refundId}) for "${pay.itemTitle}".`,
    });

    await createAndPushNotification(realtime, {
      userId: pay.payerUserId,
      category: 'refund-update',
      title: 'Refund issued by support',
      text: `$${pay.grossUsd.toFixed(2)} refunded (${refundRes.refundId}) for "${pay.itemTitle}".`,
    });

    res.json({ ok: true, refundId: refundRes.refundId });
  });

  // -------------------------------------------------------------------------
  // 14. Dynamic SEO (robots.txt & sitemap.xml)
  // -------------------------------------------------------------------------
  const getSeoBaseUrl = (req: express.Request): string => {
    const envBase = (
      process.env.APP_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (envBase && !envBase.includes('localhost') && !envBase.includes('127.0.0.1')) {
      return envBase;
    }
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    return host ? `${proto}://${host}` : APP_BASE_URL;
  };

  const escapeXml = (val: string): string =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  app.get('/robots.txt', (req, res) => {
    const baseUrl = getSeoBaseUrl(req);
    res
      .type('text/plain')
      .set('Cache-Control', 'public, max-age=3600')
      .send(
        [
          'User-agent: *',
          'Allow: /',
          'Disallow: /api/',
          'Disallow: /uploads/',
          `Sitemap: ${baseUrl}/sitemap.xml`,
        ].join('\n')
      );
  });

  app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = getSeoBaseUrl(req);
    const today = new Date().toISOString().slice(0, 10);
    try {
      await ensureDatabaseSeeded();
      const [publicMcs, publicPeers, publicProjects] = await Promise.all([
        db
          .select({ id: masterclasses.id })
          .from(masterclasses)
          .where(eq(masterclasses.approvalStatus, 'approved')),
        db.select({ id: users.id }).from(users).where(eq(users.status, 'active')),
        db.select({ id: projects.id }).from(projects),
      ]);

      const entries: Array<{ loc: string; changefreq: string; priority: string }> = [
        { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0' },
        ...publicMcs.slice(0, 100).map((m) => ({
          loc: `${baseUrl}/?masterclass=${encodeURIComponent(m.id)}`,
          changefreq: 'weekly',
          priority: '0.8',
        })),
        ...publicProjects.slice(0, 100).map((pr) => ({
          loc: `${baseUrl}/?project=${encodeURIComponent(pr.id)}`,
          changefreq: 'weekly',
          priority: '0.7',
        })),
        ...publicPeers.slice(0, 50).map((p) => ({
          loc: `${baseUrl}/?peer=${encodeURIComponent(p.id)}`,
          changefreq: 'weekly',
          priority: '0.6',
        })),
      ];

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (e) =>
      `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`
  )
  .join('\n')}
</urlset>`;
      res
        .type('application/xml')
        .set('Cache-Control', 'public, max-age=3600')
        .send(xml);
    } catch {
      res.type('application/xml').send(
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${escapeXml(baseUrl)}/</loc><lastmod>${today}</lastmod></url></urlset>`
      );
    }
  });

  // Legacy compatibility: rows saved before the images moved to public/ still
  // reference /src/assets/... — serve those from the public asset directory so
  // existing avatars, covers, and gallery images never 404 in dev or production.
  app.use((req, _res, next) => {
    if (req.url.startsWith('/src/assets/')) {
      req.url = req.url.replace('/src/assets/', '/assets/');
    }
    next();
  });

  // -------------------------------------------------------------------------
  // 15. Vite Dev Middleware / Production Static Assets
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PeerGroup full-stack server running on http://0.0.0.0:${PORT}`);

    // Lightweight keep-alive ping against the public URL in production to reduce cold sleeps.
    const publicAppUrl = (
      process.env.APP_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    const isPublicHttps =
      publicAppUrl.startsWith('https://') &&
      !publicAppUrl.includes('localhost') &&
      !publicAppUrl.includes('127.0.0.1');
    if (
      process.env.NODE_ENV === 'production' &&
      isPublicHttps &&
      process.env.KEEP_ALIVE_ENABLED !== 'false'
    ) {
      const intervalMs = 4 * 60 * 1000;
      const timer = setInterval(() => {
        fetch(`${publicAppUrl}/api/health`, {
          signal: AbortSignal.timeout(15_000),
        }).catch(() => {
          // Ignore transient network errors during keep-alive pings
        });
      }, intervalMs);
      timer.unref();
    }
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Server Unhandled Rejection]', reason instanceof Error ? reason.message : reason);
});

startServer().catch((err) => {
  console.error('Failed to start PeerGroup server:', err);
  process.exit(1);
});
