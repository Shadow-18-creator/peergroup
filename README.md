# PeerGroup
### A Peer-to-Peer Learning, Collaboration & AI-Powered Project Evaluation Platform

PeerGroup is a dual-layer collaborative learning platform combining an **open peer-to-peer learning network** with **college/institute-level groups, credit ledgers, and admin-only leaderboards**. Its key differentiator is **Adaption AI**, an asynchronous GitHub repository evaluator powered by the custom-trained `fullstack_eval` model with automatic `glm-5.3-flash` fallback.

---

## Platform Scale at a Glance

| Metric | Verified Value | Source |
|---|---|---|
| **Database Tables** | **29** PostgreSQL tables (Drizzle ORM) | `src/db/schema.ts` |
| **Backend REST API** | **72** Express endpoints + WebSocket (`/ws`) | `server.ts`, `src/server/realtime.ts` |
| **Tracked Repository Files** | **122** files (including docs & tests) | `git ls-files` |
| **Automated Unit & Security Tests** | **109 / 109 passing** across **18** test files | `npm test` (`src/utils/*.test.ts`) |
| **TypeScript & Production Build** | **0 errors** (`tsc --noEmit`, `1,729` Vite modules) | `npm run lint`, `npm run build` |
| **Audit & Reliability Report** | Full gaps, security findings & roadmap | [`COMPREHENSIVE_TEST_GAP_AUDIT.md`](./COMPREHENSIVE_TEST_GAP_AUDIT.md) |

---

## 1. Project Overview & Dual-Layer Architecture

Traditional learning platforms focus mainly on passive content delivery. PeerGroup emphasizes building, peer teaching, live collaboration, and automated code evaluation across two integrated layers:

1. **Open Social Layer (Global):**
   - Anyone can sign up, match with peers worldwide, host or attend 1:1 and group study sessions, book or monetize masterclasses, upload projects for Adaption AI verification, and maintain a portable public profile.
2. **Three Group Tiers (Institute Integration):**
   - **Public & Open to All:** Any peer can join immediately.
   - **Public & Authorized Only:** Discoverable on the platform; requires host/admin approval to join.
   - **College / Institute (Authorized Only):** Restricted to verified students of an institution; **each student can join only one institute-level group at a time**.
3. **Institute-Scoped Credit Engine & Admin-Only Leaderboards:**
   - **Leadership credits:** Room milestones at `50 / 100 / 200 / 500 / 1,000` unique members (`12 / 25 / 50 / 100 / 200` pts).
   - **Technical credits:** Adaption AI project scores (`0` pts below `40/100`; `10 / 15 / 30 / 50` pts at `40 / 60 / 75 / 90+`). Re-evaluations award **only the positive delta** (e.g., `15 → 30` awards `+15`).
   - **Teaching credits:** `5` base pts for hosted sessions with attendance + `5 / 10 / 15` bonus pts at `4.0 / 4.5 / 4.8` average review ratings.
   - **Admin-Only Oversight:** Only institute hosts/admins can view domain-wise and overall student **leaderboards** and review recorded community sessions (`pending` / `approved` / `flagged`).

---

## 2. Key Features

### Adaption AI — Intelligent Project Evaluation
- **Async Job Queue (`src/server/verifyQueue.ts`):** `POST /api/projects/verify/async` returns `202 Accepted` with a `jobId`; UI polls `GET /api/projects/verify/jobs/:jobId` with live progress bars so Render's reverse proxy never times out. (Sync `POST /api/projects/verify` remains available for backward compatibility.)
- **200+ File Repository Ingestion:** Validates GitHub URLs and fetches source, config, script, and extensionless files with `12×` concurrency and automatic retry on transient `429`/`5xx`, plus full `README*` injection into final synthesis.
- **Bounded Map-Reduce & Adaptive Concurrency:** Splits large repos into `<= 12` batches. An adaptive worker pool runs `2` concurrent batches on direct single-GPU endpoints and `6` on cloud endpoints.
- **Incremental SHA-256 Batch Cache:** Caches batch summaries by SHA-256 hash of file paths and contents (`6h` TTL, `500`-entry cap) so re-evaluations skip unchanged batches.
- **Primary + Fallback Inference:** Primary custom model (`fullstack_eval`) runs within `ADAPTION_PRIMARY_TIMEOUT_MS` (Render-safe default `55s`; configurable `3–5 min` for direct GPU), then automatically continues on `glm-5.3-flash` (`45s` per-request timeout), including mid-run batch fallback.
- **Structured Output:** Produces `overallScore` (`0–100`), `verificationStatus` (`verified` / `needs_review` / `flagged`), `categoryScores` (`codeQuality`, `architecture`, `security`, `documentation`, `completeness`), `criticalIssues`, and HMAC-signed `reportSignature`.

### Evaluation Pipeline

```text
Student Project Submission (GitHub URL / Code)
          |
          v
  Async Job Queue (POST /api/projects/verify/async -> 202 jobId)
          |
          v
  GitHub Source Fetch (200+ files, 12x concurrency + retry)
          |
          v
  SHA-256 Batch Cache ---> [Hit: reuse summary]
          |
     [Miss: changed/new]
          v
  Adaptive Worker Pool (2x direct GPU / 6x cloud)
          |
          +--- Primary Model (fullstack_eval, vLLM FP8/AWQ + prefix caching)
          |
          +--- [Timeout / Error] ---> Fallback Model (glm-5.3-flash, 45s)
          |
          v
  Synthesis -> Normalize Report -> Award Credit Delta -> Complete
```

### Model Training & Dataset (`fullstack_eval`)
- **Dataset:** `fullstack_code_evaluation (augmented)` — multi-file full-stack snippets and architectures spanning Python, JavaScript, TypeScript, Java, React, and backend APIs.
- **Optimization:** Trained via Adaption Labs AutoScientist, achieving a **61.5% quality gain** over baseline.

### Engineering Workflow with OxCode
- **OxCode (`oxloai.oxcode-ai`)** was used alongside Adaption AI for security fixes (reset-code gating, peer email privacy, SHA-256 auth token hashing, TLS CA support, moving static images to `public/assets/images/`), unit test expansion, and co-authored commits (`Co-authored-by: OxCode`).

### Peer Matching, Sessions, Payments & Live Video
- **Peer Matching:** Reciprocal `0–99` scores (clamped `42–98`) from mutual skill swaps, interests, languages, mode, availability, timezone, and level.
- **Sessions & Masterclasses:** Free public sessions, approval-based sessions, 1:1 private offers, paid masterclasses with seat caps and refund windows (`100%` outside window, `50%` inside, `0%` once started), and group study rooms.
- **Live Video & Realtime:** Browser WebRTC (`GET /api/rtc/config`), ZEGOCLOUD Token04 (`GET /api/zego/token`, AES-256-CBC, 2h TTL), WebSocket channel (`/ws`) for notifications/DMs/chat, and recorded community sessions with admin review states.
- **Payments:** Stripe integration with raw-body webhook signature verification and a server-authoritative test ledger when `STRIPE_SECRET_KEY` is unset. Plan commissions: `12%` (Free), `8%` (Plus), `4%` (Pro).

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8 |
| **Backend** | Node.js, Express REST (**72** endpoints), WebSocket (`ws`) |
| **Database** | PostgreSQL + Drizzle ORM (**29** tables) |
| **AI Evaluation** | Adaption AI (`fullstack_eval` + `glm-5.3-flash` fallback, async queue, SHA-256 cache) |
| **Model Serving** | Configurable OpenAI-compatible endpoint (including Modal vLLM FP8/AWQ + prefix caching) |
| **Payments** | Stripe + local test ledger fallback |
| **Live Media** | WebRTC (STUN/TURN) + ZEGOCLOUD Token04 |
| **Testing** | Node `node:test` via `tsx` (**109** tests, **18** files) + `tsc --noEmit` + `k6 v2.4.0` |
| **Hosting & Uptime** | Render + UptimeRobot (5m monitor) + `RENDER_EXTERNAL_URL` (4m self-ping) + GitHub Actions backup |

---

## 4. Project Structure

```text
peergroup/
├── public/                        # robots.txt, sitemap.xml, site.webmanifest, static images
├── src/
│   ├── components/                # React 19 views (GroupsView, ProjectsView, LiveVideoRoom, etc.)
│   ├── db/                        # Drizzle ORM schema (29 tables), DB pool & seed script
│   ├── lib/                       # Firebase client & Admin SDK helpers
│   ├── middleware/                # Auth & admin middleware (auth.ts)
│   ├── server/                    # adaptionVerify, verifyQueue, credits, bootstrap, payments, realtime, security, storage, zegoToken
│   ├── services/                  # apiClient, paymentProvider, realtimeClient, videoProvider, zegoClient
│   └── utils/                     # Pure domain helpers + 18 test files (109 tests)
├── .github/workflows/             # keep-alive.yml backup ping workflow
├── server.ts                      # Express + WebSocket entrypoint (72 REST routes)
├── COMPREHENSIVE_TEST_GAP_AUDIT.md# Full QA, security, k6 & reliability audit report
├── CHANGELOG.md                   # Feature history & release notes
├── render.yaml                    # Render deployment configuration
├── .env.example                   # Environment variable template (never commit .env)
└── package.json
```

---

## 5. Getting Started

### Clone & Install

```bash
git clone https://github.com/Shadow-18-creator/peergroup.git
cd peergroup
npm install
```

### Configure Environment Variables

```bash
cp .env.example .env
# Windows PowerShell: Copy-Item .env.example .env
```

Key variable groups documented in `.env.example`:
- **Database:** `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_SSL`, `SQL_SSL_CA`, `SQL_SSL_REJECT_UNAUTHORIZED`
- **Auth & Security:** `SESSION_SECRET`, `ADMIN_EMAILS`, `ALLOW_PREVIEW_AUTH_CODES` (keep unset/false in production)
- **Adaption AI & Fallback:** `ADAPTION_API_KEY`, `ADAPTION_API_BASE_URL`, `ADAPTION_MODEL_ID`, `ADAPTION_FALLBACK_BASE_URL`, `ADAPTION_FALLBACK_MODEL_ID`, `ADAPTION_PRIMARY_TIMEOUT_MS`
- **Payments:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VITE_STRIPE_PUBLISHABLE_KEY`
- **Live Media:** `ZEGO_APP_ID`, `ZEGO_SERVER_SECRET`, `ZEGO_SERVER_URL`, `ZEGO_BACKUP_SERVER_URL`, optional `TURN_*`

Never commit `.env`, API keys, or local `adaption-model/` training artifacts.

### Run Locally

```bash
npm run dev
```

---

## 6. Verification, Testing & Benchmarks

### Automated Checks (Verified 2027-01-01)

```bash
npm run lint     # tsc --noEmit
npm test         # tsx --test src/utils/*.test.ts
npm run build    # vite build
```

| Suite | Command | Status | Result | Duration |
|---|---|---|---|---|
| **TypeScript static check** | `npm run lint` | **PASS** | `0` errors | `2.41 s` |
| **Unit, boundary & security tests** | `npm test` | **PASS** | **109 passed / 0 failed** (`18` files) | `1.67 s` |
| **Production Vite build** | `npm run build` | **PASS** | `0` errors (`1,729` modules) | `2.92 s` (`889 ms` Vite) |

### Performance & Load Capacity (`k6 v2.4.0`, Local Production Build)

Benchmarked locally against `http://127.0.0.1:3100` (`NODE_ENV=production`, **1 Node.js worker**, Windows 11, Snapdragon X 8 cores / 8 threads, `15.61 GB RAM`, Node `v26.13.0`). **Production Render was never stress-tested.**

| Test | Scenario | Requests | Peak VUs | Throughput | Error Rate | Avg | p(95) | Max |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline** | Ramp `20→400` VUs (1s sleep) | 8,702 | 397 | 114.49 req/s | **0.00%** | 0.99 ms | **2.65 ms** | 39.53 ms |
| **Spike** | `0→200` VUs in 10s (1s sleep) | 8,080 | 200 | 159.93 req/s | **0.00%** | 1.23 ms | **2.93 ms** | 26.44 ms |
| **Heavy / Volume** | `80` VUs, 0s sleep (`shared-iterations`) | 12,000 | 80 | **7,180.02 req/s** | **0.00%** | 9.04 ms | **20.43 ms** | 173.25 ms |
| **High-Load Ramp** | `/api/health` `100→1,500` VUs (0s sleep) | **414,963** | **1,474** | **6,898.67 req/s** | **0.00%** | 74.45 ms | **230.18 ms** | 1,305.30 ms |
| **Soak (60s accel.)** | Constant `50` VUs (0.1s sleep) | 29,232 | 50 | 486.49 req/s | **0.00%** | 1.17 ms | **3.23 ms** | 46.48 ms |
| **DB Read (Supabase)** | `GET /sitemap.xml` (`10` VUs, 60 iters) | 60 | 10 | 27.47 req/s | **0.00%** | 140.31 ms | **431.22 ms** | 504.16 ms |

- **Raw 1-Worker Express (`GET /api/health`, `100` VUs, `20,000` reqs):** `26,921.59 req/s`, `0.00%` err, avg `3.36 ms`, p(95) `5.65 ms`.
- **Auth Hot-Path (`scrypt` + HMAC sign/verify, 40 runs):** `16.51 logins/s` single-thread, avg `60.55 ms`, p(95) `81.78 ms`, max `123.89 ms`.
- **Memory Stability:** Settled at `133.5 MB` after `443,745` requests; 60s soak stayed flat (`172.2 MB → 163.3 MB`).
- **Benchmark Caveat:** `1,474` peak VUs hit `0.00%` errors and is therefore the **highest stable tested load**, not a confirmed breaking point. Multi-worker `node:cluster`, concurrent DB-write floods, open-model arrival-rate tests, and 30–60m endurance soaks require a Linux staging environment. See [`COMPREHENSIVE_TEST_GAP_AUDIT.md`](./COMPREHENSIVE_TEST_GAP_AUDIT.md) for complete methodology and limitations.

---

## 7. Security Status & Known Open Issues

### Implemented Controls
- `scrypt` password hashing with per-user salts + `timingSafeEqual` verification.
- SHA-256 `hashAuthToken` storage for verification and password-reset tokens.
- `register` and `forgot-password` preview codes gated behind `ALLOW_PREVIEW_AUTH_CODES=true` or `NODE_ENV=test`.
- Peer emails scoped exclusively to the authenticated owner in `GET /api/bootstrap`.
- Host/admin ownership checks across sessions, bookings, groups, roles, and recording reviews.
- `app.disable('x-powered-by')`, minimal `/api/health` (`{ ok: true }`), sanitized client-facing AI error messages, and `src/utils/secretLeak.test.ts`.
- Optional TLS CA verification via `SQL_SSL_CA` / `SQL_SSL_REJECT_UNAUTHORIZED`.

### Known Open Findings (Tracked in Audit Report)
The audit identified **three confirmed open code defects** requiring developer-approved fixes before untrusted public production:
1. **Critical (`SEC-01`):** `/ws` `auth:identify` in `src/server/realtime.ts:99-120` trusts client-supplied `msg.userId` without verifying a session token.
2. **High (`SEC-02`):** `POST /api/auth/verify-email` (`{ resend: true }`) in `server.ts:598-609` returns `verificationCode` unconditionally without `authLimiter`.
3. **Medium (`SEC-03`):** `parseCookieHeader` in `src/server/security.ts:363` calls `decodeURIComponent` without `try/catch` (throws `URIError` on malformed percent-encoding).

See [`COMPREHENSIVE_TEST_GAP_AUDIT.md`](./COMPREHENSIVE_TEST_GAP_AUDIT.md) for full details and the P0–P3 remediation roadmap.

---

## 8. SEO, Deployment & Always-On Readiness

- **SEO:** Static and dynamic [`public/robots.txt`](./public/robots.txt), [`public/sitemap.xml`](./public/sitemap.xml) (dynamic masterclasses, projects, and active peer profiles), [`public/site.webmanifest`](./public/site.webmanifest), canonical URL, Open Graph / Twitter metadata, and JSON-LD `WebApplication` schema in [`index.html`](./index.html).
- **Deployment:** Configured via `render.yaml` with separate optional serving for Adaption AI (`fullstack_eval`).
- **Keep-Alive:** Primary **UptimeRobot** 5-minute external monitor (verified `181 ms`, `100%` uptime) + production `RENDER_EXTERNAL_URL` 4-minute self-ping (`server.ts`) + backup GitHub Actions workflow ([`.github/workflows/keep-alive.yml`](./.github/workflows/keep-alive.yml) — note: GitHub Actions throttles `*/5` crons to `4–8h`).

---

## 9. Contributing & License

Contributions are welcome via feature branches and pull requests. Never commit `.env`, credentials, model checkpoints, or `adaption-model/`. Run `npm run lint`, `npm test`, and `npm run build` before submitting changes.

A license has not yet been specified for this repository.

---

**PeerGroup — Learn Together. Build Together. Grow Together.**
