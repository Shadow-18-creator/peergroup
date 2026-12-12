# PeerGroup Production Deployment Guide

This guide covers everything required to deploy PeerGroup (React + Vite + Express + WebSocket + PostgreSQL/Cloud SQL + Firebase Auth + Stripe) cleanly to production.

---

## 1. Environment Variables

Copy `.env.example` and configure all secrets in your hosting provider's secret manager (never commit real secrets to version control).

| Variable | Required | Description |
| --- | --- | --- |
| `APP_URL` | Yes | Public origin URL of the deployed app (e.g. `https://peergroup.app`) used for Stripe redirects, `robots.txt`, and `sitemap.xml`. |
| `SQL_HOST` | Yes | PostgreSQL / Cloud SQL host IP or Unix socket path. |
| `SQL_PORT` | Yes | PostgreSQL port (`5432`). |
| `SQL_USER` / `SQL_PASSWORD` / `SQL_DB_NAME` | Yes | Application database credentials. |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | Migration | Privileged credentials used by `drizzle-kit` migrations. |
| `SESSION_SECRET` | Yes | 32+ byte high-entropy secret used to sign `HttpOnly` session cookies (`pg_session`). |
| `ADMIN_EMAILS` | Recommended | Comma-separated list of admin emails granted RBAC access to `/api/admin/*`. |
| `STRIPE_SECRET_KEY` | Payments | Live or test Stripe secret key (`sk_live_...` / `sk_test_...`). When omitted, checkout runs in server-side test ledger mode. |
| `STRIPE_WEBHOOK_SECRET` | Payments | Stripe webhook signing secret (`whsec_...`) verified on `POST /api/webhooks/stripe`. |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Optional | Public Stripe publishable key for client-side integrations. |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | Optional | Optional SFU/TURN credentials for scaling WebRTC video rooms beyond peer-to-peer mesh. |
| `SENTRY_DSN` | Optional | Error monitoring DSN for production exception tracking. |

---

## 2. Database Schema & Migrations

PeerGroup uses **Drizzle ORM** targeting PostgreSQL (`src/db/schema.ts` and `src/db/drizzle.config.ts`), covering 21 normalized tables:
`users`, `peer_profiles`, `skills`, `sessions`, `session_participants`, `masterclasses`, `bookings`, `payments`, `messages`, `notifications`, `community_posts`, `comments`, `reviews`, `badges`, `learning_goals`, `reports`, `admin_actions`, `study_rooms`, `study_room_members`, `peer_relationships`, and `analytics_events`.

Push schema updates to PostgreSQL:
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

Founding sample peers, sessions, masterclasses, study rooms, and community threads are seeded idempotently on first API traffic via `ensureDatabaseSeeded()`.

---

## 3. Authentication & Access Control

- **Google Sign-In**: Verified server-side via Firebase Admin (`verifyIdToken`) using `/firebase-applet-config.json`.
- **Email & Password**: Passwords are hashed using Node `crypto.scryptSync` with per-user random 16-byte salts and constant-time `timingSafeEqual` verification.
- **Sessions**: Issued as `HttpOnly`, `SameSite=Lax` (or `SameSite=None; Secure` in cross-site HTTPS iframes) HMAC-SHA256 signed tokens. No raw tokens are stored in `localStorage`.
- **Admin RBAC**: All `/api/admin/*` endpoints enforce both `requireAuth` and `requireAdmin`, and every administrative action is appended to the immutable `admin_actions` audit table.

---

## 4. Stripe Payments & Webhooks

1. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in your environment.
2. Register the webhook endpoint in the Stripe Dashboard:
   - URL: `https://<your-domain>/api/webhooks/stripe`
   - Events: `checkout.session.completed`, `charge.refunded`
3. Note: `server.ts` mounts `express.raw({ type: 'application/json' })` specifically on `/api/webhooks/stripe` before `express.json()` so Stripe signature verification always receives the exact raw request bytes.

---

## 5. Live Video & Real-Time WebSockets

- Real-time direct messaging, typing indicators, live notifications, room chat, and WebRTC signaling (`rtc:offer`, `rtc:answer`, `rtc:ice-candidate`) are served over WebSockets at `/ws`.
- Ensure your reverse proxy (Nginx / Cloud Run / Load Balancer) forwards `Upgrade: websocket` and `Connection: upgrade` headers for `/ws`.
- Browser WebRTC requires HTTPS in production (`localhost` works over HTTP in development). For restrictive corporate NATs, add a TURN server or configure LiveKit credentials.

---

## 6. Build, Test & Run in Production

1. **Run unit tests**:
   ```bash
   npx tsx --test src/utils/peergroup.test.ts src/utils/phase2.test.ts src/utils/phase3.test.ts src/utils/phase4.test.ts
   ```
2. **Type-check and build frontend assets**:
   ```bash
   npm run lint
   npm run build
   ```
3. **Start the production server** (serves compiled `/dist` assets, `/api/*`, `/uploads/*`, `/ws`, `/robots.txt`, and `/sitemap.xml` on port `3000`):
   ```bash
   NODE_ENV=production npm start
   ```

---

## 7. Pre-Launch Security Checklist

- [ ] `SESSION_SECRET` rotated to a unique 32+ byte random string.
- [ ] HTTPS enforced with HSTS enabled behind your edge proxy.
- [ ] `STRIPE_WEBHOOK_SECRET` configured and verified against live Stripe events.
- [ ] Persistent object storage (e.g. GCS or S3) mounted or synced for `/uploads` if running multiple stateless container replicas.
- [ ] Database automated daily backups enabled in Cloud SQL.
- [ ] Error monitoring (`SENTRY_DSN`) and uptime checks configured on `/api/health`.
