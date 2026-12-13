# Changelog

All notable changes to PeerGroup are documented in this file. Dates are ISO-8601 and
entries are grouped newest-first. See `README.md` for the platform overview and
`src/utils/*.test.ts` for the executable specification of each module.

---

## [Unreleased] — Documentation & test coverage

### Added

- `CHANGELOG.md` (this file): a single place that records platform features, the
  December 2026 security/reliability work, and the automated test coverage map.
- `src/utils/community.test.ts`: community-group validation and filtering, institute
  vs. normal group rules, institute-only leaderboard visibility, leaderboard ranking,
  and deeper peer-matching coverage.
- `src/utils/paymentProvider.test.ts`: plan commission rates, commission splits,
  mock checkout, refunds, payouts, and plan-spec consistency.
- `src/utils/security.test.ts`: sanitisation, media/profile URL validation, upload
  allowlists, path confinement, rate limiting, verification-report signatures,
  analytics PII stripping, cookie parsing, and admin-email overrides.
- `src/utils/adaptionVerifyBatch.test.ts`: GitHub URL parsing, evaluation
  normalisation edge cases, map-reduce batching, batch-failure tolerance, and
  fallback continuation across batches.
- `src/utils/shareMeeting.test.ts` and `src/utils/profile.test.ts`: meeting-invite
  helpers, initials, and starter-profile helpers.

### Changed

- Extracted the institute leaderboard rules from `buildWorkspaceBootstrap` into pure,
  unit-tested helpers in `src/server/credits.ts`:
  `resolveGroupKindFromCategory`, `canViewInstituteLeaderboard`, and
  `buildCommunityRankings`. Behaviour is unchanged; the rules are now testable
  without a database.

---

## [0.4.0] — 2026-12-13 — Security hardening & AI reliability

### Security

- **Reset-code gating.** `POST /api/auth/forgot-password` always returns the same
  neutral message (`"If an account exists for that email, a password reset code has
  been generated."`) so the endpoint cannot be used to enumerate accounts. The
  `resetCode` field is only included when `ALLOW_PREVIEW_AUTH_CODES=true` or
  `NODE_ENV=test`; production responses never contain the code. Reset tokens are
  single-use, compared case-insensitively, and expire after one hour.
- **Peer email privacy.** `GET /api/bootstrap` returns a peer's email address only to
  that authenticated peer. Every other entry in the `peers` directory receives an
  empty string, so one authenticated member can no longer harvest the whole
  community's email list.
- **Ownership checks.** Destructive and privileged endpoints verify ownership before
  mutating data: only the host can end a session (`403`), only the guest or host can
  cancel or update a booking (`403`), and only group hosts/admins can moderate join
  requests, remove members, change admin roles, or review recordings (`403`).
  Hosting sessions, creating rooms, or uploading projects inside a community
  requires active membership (`403`).
- Existing controls retained: HMAC-signed session tokens, scrypt password hashing,
  CSRF client-header enforcement, per-route sliding-window rate limits, upload MIME
  and size validation, path confinement, and PII-stripped analytics metadata.

### Reliability

- **AI evaluator fallback and timeout.** The primary Adaption model now has an
  explicit 3–5 minute budget (`ADAPTION_PRIMARY_TIMEOUT_MS`, default `180000` ms,
  clamped to 10 s–300 s). If the primary endpoint fails or exceeds that budget, the
  evaluator automatically continues on `glm-5.3-flash` (`ADAPTION_FALLBACK_MODEL_ID`)
  with a 45-second timeout, and the reported `model` field reflects whichever model
  actually produced the report.
- **Mid-run fallback.** In map-reduce mode the fallback decision is shared across
  batches: once any batch trips the fallback, the remaining batches and the
  synthesis call skip the primary endpoint instead of waiting on it again.
- **Batch tolerance.** A single failed batch no longer fails the whole evaluation; it
  is replaced with a neutral batch summary so the remaining files are still scored.
- **Truncated-JSON recovery.** Model output wrapped in `<think>` blocks or markdown
  fences is unwrapped, and partially truncated JSON is repaired before parsing.

---

## [0.3.0] — 2026-12-13 — Institute communities, credit engine & leaderboards

### Added

- Institute vs. normal community groups. A group is an institute when it carries an
  explicit `group_kind` metadata record of `institute`, or when its category is
  `College`; everything else is a normal group.
- Institute-only admin insights (leaderboard, recordings, recent credit events) shown
  only to that community's host/admin.
- Credit engine with three categories — `leadership`, `technical`, `teaching` — stored
  in an idempotent, source-keyed ledger (`community_credit_events`, with an
  `analytics_events` fallback for un-migrated databases).
- Room milestone tiers at 50 / 100 / 200 / 500 / 1,000 members, worth
  12 / 25 / 50 / 100 / 200 leadership points.
- Adaption AI project credits: 0 points below a 40/100 score, then 10 / 15 / 30 / 50
  points at 40 / 60 / 75 / 90+, awarding only the positive delta on re-evaluation.
- Teaching credits: 5 base points once a hosted session has attendance, plus a
  5 / 10 / 15 point bonus at 4.0 / 4.5 / 4.8 average review ratings.
- Community groups with public/private access, posts, pinned resources, group chat,
  join requests, and host/admin moderation.

---

## [0.2.0] — 2026-12-13 — Live sessions, profiles & realtime

### Added

- WebRTC room support: `/api/rtc/config` serves Google STUN servers plus optional
  TURN URLs/credentials from `TURN_URLS`, `TURN_USERNAME`, and `TURN_CREDENTIAL`.
- ZEGOCLOUD Token04 generation at `/api/zego/token` (AES-256-CBC, 2-hour lifetime,
  optional backup server URL), with a graceful `{ configured: false }` response when
  the app ID or server secret is missing.
- Realtime WebSocket channel for notifications, direct messages, group chat, and
  session events.
- Peer profiles with skills to learn/share, languages, availability, session mode,
  certificates, social links, privacy settings, and private 1-on-1 offers.
- Session lifecycle: host a free session, join/leave public sessions, request or
  cancel approval-based seats, and complete a session with notes, rating, and review.
- Learning goals, streaks, reviews, badges, and reputation scoring.

---

## [0.1.0] — 2026-12-12 — Core platform

### Added

- Express + TypeScript server with PostgreSQL/Drizzle schema, seeding, and a full
  workspace bootstrap payload.
- Authentication: registration with email verification tokens, login/logout,
  `GET /api/auth/me`, Firebase ID-token sync, password reset, and account deletion.
  Sessions use an httpOnly `pg_session` cookie (or `Authorization: Bearer`).
- Peer matching engine with reciprocal skill-swap scoring, filters, and reasons.
- Paid masterclasses with seat caps, resources, cancellation policy, and refund
  windows (100% outside the window, 50% inside it, 0% after start).
- Group study rooms with public/approval-based access and room chat.
- Community discussions with categories, comments, replies, likes, and moderation.
- Payments: Stripe Checkout sessions, webhook signature verification on a raw body,
  refunds, payouts, and a server-authoritative test ledger when Stripe is not
  configured. Plan commission is 12% (Free), 8% (Plus), 4% (Pro); subscriptions
  carry no commission.
- Adaption AI project verification: GitHub repository retrieval, file discovery and
  priority ranking, batched map-reduce evaluation for large repositories, JSON
  normalisation, and `verified` / `needs_review` / `flagged` outcomes.
- Landing page, onboarding, dashboard, explore sessions, matching, groups, projects,
  masterclasses, study rooms, messaging, and admin moderation UI.

---

## Platform feature reference

### Authentication & email verification

| Capability | Endpoint / module |
|---|---|
| Register (8+ char password, `learn` / `share` / `both` focus) | `POST /api/auth/register` |
| Login / logout | `POST /api/auth/login`, `POST /api/auth/logout` |
| Current session | `GET /api/auth/me` |
| Email verification + resend | `POST /api/auth/verify-email` |
| Password reset request / completion | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` |
| Firebase Google sync | `POST /api/auth/firebase-sync` |
| Account deletion | `DELETE /api/auth/account` |
| Session signing / hashing / CSRF | `src/server/security.ts`, `src/middleware/auth.ts` |

### Peer matching

`src/utils/matching.ts` scores each candidate from a 46-point baseline using mutual
skill swaps, one-way swaps, shared interests, shared languages, session-mode match,
availability overlap, timezone alignment, and experience-level proximity. Blank or
newly registered profiles are penalised so populated peers rank first. Scores are
clamped into 42–98 and returned with human-readable reasons. `rankMatchingPeers`
supports minimum score, free-text, mode, and language filters.

### 1:1 and group learning sessions

Free public sessions and approval-based sessions share one lifecycle: host, join or
request, leave or cancel, then complete. Completion writes personal notes, a 1–5
rating, a review for the host, a streak increment, and learning-goal progress.
1:1 sessions are driven by private offers (`privateOfferConfig`) with duration and
price, and produce private bookings with a payment reference.

### Masterclasses, study rooms & community groups

Masterclasses are paid sessions ($5–$500, 30–360 minutes, 2–200 seats) with learning
outcomes, resources, and a cancellation policy. Study rooms are live co-working rooms
with public or approval-based access and chat. Community groups span eight categories
(skills, interests, college, location, career goals, projects, exam preparation, study
topics) with posts, pinned resources, chat, join requests, and moderation.

### Credit scoring & milestones

| Source | Points |
|---|---|
| Room milestone 50 / 100 / 200 / 500 / 1,000 members | 12 / 25 / 50 / 100 / 200 leadership |
| Adaption AI project score 40–59 / 60–74 / 75–89 / 90–100 | 10 / 15 / 30 / 50 technical |
| Re-evaluation at a higher score | positive delta only |
| Hosted session with attendance | 5 teaching |
| Average review 4.0–4.4 / 4.5–4.7 / 4.8+ | +5 / +10 / +15 teaching |

Every ledger write is idempotent on
`(groupId, userId, sourceType, sourceId, milestoneKey)`.

### Live sessions, WebRTC & recordings

`GET /api/rtc/config` returns STUN servers and optional TURN credentials.
`POST /api/zego/token` returns a ZEGOCLOUD Token04 payload (`appId`, `userId`,
`serverUrls`, 2-hour `token`). Recordings stored per community carry a
`pending` / `approved` / `flagged` review status, a reviewer, and a review note.

### Payments

`src/services/paymentProvider.ts` exposes the plan table and commission split used by
the UI, and `src/server/payments.ts` performs the server-authoritative checkout. When
`STRIPE_SECRET_KEY` is configured the server creates a real Checkout Session
(`mode: 'stripe'`, status `pending`) and the webhook confirms it; otherwise it writes a
deterministic test ledger entry (`mode: 'test-ledger'`, status `completed`) so the
whole flow remains testable locally. The Stripe webhook route is mounted with
`express.raw()` before `express.json()` and rejects unsigned payloads.

### Adaption AI project verification

`src/server/adaptionVerify.ts` validates GitHub URLs, fetches repository metadata and
the recursive file tree, filters ignored paths and lockfiles, prioritises README /
manifest / entry-point files, and downloads up to 100 files (70,000 characters total).
Small submissions are evaluated in one call; larger ones use map-reduce batches
(capped at six) followed by a synthesis call. The evaluator enforces a 3–5 minute
primary budget, falls back to `glm-5.3-flash` with a 45-second timeout, normalises the
JSON (score clamping, category fallbacks, severity mapping, status derivation), and
returns `verified` / `needs_review` / `flagged` with a per-category breakdown.

---

## Automated test coverage map

| Test file | Covers |
|---|---|
| `src/utils/peergroup.test.ts` | Story progress, beat scroll targets, early-access email validation, modal copy |
| `src/utils/phase2.test.ts` | Auth form validation, profile completion, session filters, host-session validation |
| `src/utils/phase3.test.ts` | Masterclass validation, refunds, reputation, badges, skill progress, earnings |
| `src/utils/phase4.test.ts` | Password hashing, session tokens, sanitisation, uploads, rate limits, payment splits, ZEGOCLOUD tokens |
| `src/utils/matching.test.ts` | Reciprocal matching, ranking, project/group validation and filtering |
| `src/utils/credits.test.ts` | Technical/teaching credits, score deltas, room milestones |
| `src/utils/adaptionVerify.test.ts` | Primary model, fallback model, primary timeout, status derivation |
| `src/utils/community.test.ts` | Community groups, institute-only rules, leaderboard ranking, matching edge cases |
| `src/utils/paymentProvider.test.ts` | Plan rates, commission splits, checkout, refunds, payouts |
| `src/utils/security.test.ts` | Sanitisation, URL/upload validation, rate limiting, report signatures, cookie parsing |
| `src/utils/adaptionVerifyBatch.test.ts` | GitHub parsing, normalisation edges, map-reduce batching, batch failure, cross-batch fallback |
| `src/utils/shareMeeting.test.ts` | Meeting invite URLs and text, clipboard fallback |
| `src/utils/profile.test.ts` | Initials, starter profiles, profile completion boundaries |

Run everything with:

```bash
npx tsx --test src/utils/*.test.ts
npm run lint
```
