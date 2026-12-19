# PeerGroup
### A Peer-to-Peer Learning, Collaboration & AI-Powered Project Evaluation Platform

PeerGroup is a collaborative learning platform designed to help students learn from one another, work on projects, share knowledge, raise concerns, and improve their technical skills through community-driven collaboration.

Its key differentiator is **Adaption AI**, an AI-powered project evaluation system designed to analyze GitHub repositories, assess code quality, identify potential security issues, and provide structured feedback on student projects.

---

## 1. Project Overview

Traditional learning platforms primarily focus on delivering educational content. PeerGroup takes a different approach by emphasizing collaborative learning, practical project development, peer interaction, and automated project assessment.

The platform brings students, collaboration tools, project submissions, and AI-assisted evaluation together in one ecosystem.

### Our Vision

To create an environment where students do not just learn concepts but apply them, collaborate with others, receive meaningful feedback, and continuously improve their technical abilities.

---

### Platform Scale at a Glance

- **Database:** 29 PostgreSQL tables managed via Drizzle ORM (`src/db/schema.ts`).
- **Backend API:** 72 REST API endpoints (`server.ts`) plus a real-time WebSocket server (`src/server/realtime.ts`).
- **Codebase:** 111 tracked files across React 19 UI views, Express API routes, Drizzle schema, and server modules.
- **Automated Verification:** 88 passing unit tests across 11 test files (`src/utils/*.test.ts`) + TypeScript static checking (`npm run lint`).

---

## 2. Key Features

### Collaborative Learning
- Peer-to-peer learning and knowledge sharing.
- Student collaboration and community interaction.
- Project-based learning opportunities.
- A shared environment for student engagement.

### Adaption AI — Intelligent Project Evaluation

Adaption AI is the platform's AI-powered project evaluation component.

It is designed to analyze submitted GitHub repositories and generate structured assessments.

**Core evaluation capabilities:**
- GitHub repository URL processing.
- Full-repository source-code discovery and retrieval with **no file size or file-count limits** (processes every source file across unlimited map-reduce batches, splitting oversized files into labeled chunks).
- Full **`README*` documentation ingestion** injected directly into the final synthesis & scoring step.
- Code quality assessment.
- Software architecture evaluation.
- Security analysis.
- Documentation assessment.
- Project completeness evaluation.
- Identification of potential issues.
- Structured evaluation reports, category ratings (`0–100`), and recommendations.

**Evaluation Categories**

| Category | Purpose |
|---|---|
| Code Quality | Reviews code structure, readability and maintainability. |
| Architecture | Evaluates organization and architectural decisions. |
| Security | Identifies potential security weaknesses. |
| Documentation | Assesses project documentation. |
| Completeness | Evaluates implementation coverage and project readiness. |

Adaption AI is designed to support three evaluation outcomes:

- `verified`
- `needs_review`
- `flagged`

*Note: Evaluation outcomes are automated assessments and should not be treated as guarantees of correctness or security.*

### Project Management
- Project submissions.
- GitHub repository integration.
- Project evaluation workflow.
- Feedback-oriented project development.

### Authentication and User Management
- User registration and login.
- Email verification.
- User account management.

### Payments and Integrations
- Stripe payment integration.
- Webhook-based payment processing.
- Subscription-related functionality.
- Server-authoritative **test ledger** when `STRIPE_SECRET_KEY` is not configured, so checkout, refunds, and payouts stay testable locally.
- Plan-based commission: 12% (Free), 8% (Plus), 4% (Pro). Plan subscriptions carry no commission.
- Stripe webhook signature verification runs on a raw request body mounted before `express.json()`.

### Dual-Layer Architecture: Open Peer Network + Institute Integration

PeerGroup serves both **open peer-to-peer learners** and **colleges / institutes** in one unified ecosystem:

- **Open Social Layer (Global):** Anyone can sign up, match with peers worldwide, host or attend 1:1 and group sessions, book or monetize masterclasses, upload projects for Adaption AI verification, and build a universal profile with followers that persist across the platform.
- **Three Group Tiers:**
  1. **Public & Open to All:** Any peer can join immediately and collaborate.
  2. **Public & Authorized Only:** Discoverable on the platform, but requires host/admin approval to join.
  3. **College / Institute (Authorized Only):** Restricted to verified students of an institution; **each student can join only one institute-level group at a time**.
- **Institute-Scoped Credit Engine & Admin-Only Leaderboards:**
  - Inside an institute group, student activity is scored across three domains in an idempotent, source-keyed ledger:
    - **Leadership credits:** room milestones at 50 / 100 / 200 / 500 / 1,000 members (12 / 25 / 50 / 100 / 200 points).
    - **Technical credits:** Adaption AI project scores (0 points below 40/100; 10 / 15 / 30 / 50 points at 40 / 60 / 75 / 90+, awarding only positive deltas on re-evaluation).
    - **Teaching credits:** 5 base points for hosted sessions with attendance, plus 5 / 10 / 15 bonus points at 4.0 / 4.5 / 4.8 average review ratings.
  - **Admin-Only Rankings & Recording Oversight:** Only institute admins (faculty/coordinators) can view the internal domain-wise and overall student **leaderboards** and review **recorded community sessions** (`pending` / `approved` / `flagged`) to evaluate and reward top contributors.
  - **Public Profile Portability:** A student's profile continues to reflect their open-platform projects, sessions, followers, and community contribution totals.

### Peer Matching, 1:1 & Group Learning
- Reciprocal peer matching scores 0–99 (clamped to 42–98) from mutual skill swaps, shared interests, languages, session mode, availability overlap, timezone, and experience level.
- Filters for minimum score, free-text search, session mode, and spoken language.
- Free public sessions, approval-based sessions, and 1:1 private offers with configurable price, duration, and availability.
- Paid masterclasses with learning outcomes, seat caps, resources, and refund windows (100% outside the window, 50% inside it, 0% once the session has started).
- Group study rooms with public or approval-based access, participant caps, and room chat.
- Session completion records personal notes, ratings, reviews, streaks, and learning-goal progress.

### Live Sessions — WebRTC, ZEGOCLOUD & Recordings
- Browser WebRTC rooms with STUN defaults and optional TURN credentials served from `/api/rtc/config`.
- ZEGOCLOUD Token04 generation (`/api/zego/token`) with AES-256-CBC payloads, a 2-hour token lifetime, and optional backup server URLs.
- Realtime WebSocket channel for notifications, direct messages, group chat, and room events.
- Session hosts can end their own live sessions; recorded community sessions carry `pending` / `approved` / `flagged` review states with reviewer notes.

---

### Recent Security & Reliability Improvements (December 2026)

- **Reset-code gating:** `POST /api/auth/forgot-password` returns the same neutral message for every address and only includes `resetCode` when `ALLOW_PREVIEW_AUTH_CODES=true` or `NODE_ENV=test`.
- **Peer email privacy:** `GET /api/bootstrap` returns each peer's email only to that authenticated peer; every other peer entry receives an empty string.
- **Ownership checks:** ending a session, cancelling or updating a booking, moderating join requests, removing members, changing admin roles, and reviewing recordings all verify host/admin ownership before mutating data.
- **AI evaluator fallback and timeout:** the primary Adaption model gets a 3–5 minute budget (`ADAPTION_PRIMARY_TIMEOUT_MS`, default 180000 ms), then evaluation continues automatically on `glm-5.3-flash` with a 45-second timeout, including mid-run batch fallback.

See [`CHANGELOG.md`](./CHANGELOG.md) for the full feature history and the automated test coverage map.

---

## 3. Technology Stack

The project uses a modern full-stack development architecture.

| Layer | Technologies |
|---|---|
| Frontend | React and TypeScript |
| Backend | Node.js and TypeScript |
| Server | Express REST (72 endpoints) + WebSocket |
| AI Evaluation | Adaption AI (`fullstack_eval` + `glm-5.3-flash` fallback) |
| Model Serving | Configurable API endpoint, including Modal-compatible inference |
| Repository Integration | GitHub API |
| Payments | Stripe |
| Database | PostgreSQL + Drizzle ORM (29 tables) |
| Developer Agent | OxCode AI (security fixes, 86 unit tests, co-authored commits) |
| Deployment | Render configuration |

Refer to `package.json` and `.env.example` for the exact dependency and environment configuration.

---

## 4. Adaption AI Architecture

Adaption AI is intended to connect repository analysis with AI-powered assessment.

### Evaluation Workflow

1. A student submits a GitHub repository URL or code snippet.
2. The backend validates the GitHub URL (`parseGithubRepoUrl`) and fetches up to 80+ source files (`fetchGithubRepoFiles`).
3. For larger repositories, files are split into Map-Reduce batches and summarized before a final synthesis pass.
4. **Primary + Fallback Inference:** The evaluator calls your custom primary model (`ADAPTION_MODEL_ID` at `ADAPTION_API_BASE_URL`) with a shared **3–5 minute budget** (`ADAPTION_PRIMARY_TIMEOUT_MS`, default `180000` ms, capped at `300000` ms). If the primary endpoint is unreachable, fails, or exceeds the timeout budget, evaluation automatically continues on `ADAPTION_FALLBACK_MODEL_ID` (`glm-5.3-flash` at `ADAPTION_FALLBACK_BASE_URL`) with a 45-second per-request timeout.
5. Results are normalized into a `ProjectVerificationReport` (`overallScore`, `verificationStatus`, `categoryScores`, `criticalIssues`), and positive score improvements award incremental technical credits.

### Evaluation Pipeline

```text
Student Project Submission (GitHub URL / Code)
          |
          v
  GitHub Source Fetch & Map-Reduce Batching
          |
          v
  Primary Model (ADAPTION_MODEL_ID, 3-5 min budget)
          |
          +--- [Success within budget] ---> Normalize Report & Award Credit Delta
          |
          +--- [Timeout / Error] ---------> Fallback Model (glm-5.3-flash, 45s) ---> Normalize Report & Award Credit Delta
```

### Model Training & Dataset (`fullstack_eval`)

- **Dataset:** `fullstack_code_evaluation (augmented)` — multi-file full-stack web development code snippets and project architectures spanning Python, JavaScript, TypeScript, Java, React, and backend APIs.
- **AutoScientist Optimization:** Trained via Adaption Labs AutoScientist, achieving a **61.5% quality gain** over baseline.
- **Inference & Resilience:** Served from a dedicated `fullstack_eval` endpoint with a **3–5 minute primary budget** (`ADAPTION_PRIMARY_TIMEOUT_MS`), automatically continuing on `glm-5.3-flash` (`ADAPTION_FALLBACK_MODEL_ID`) if the primary endpoint is unreachable or times out.

### Engineering & Testing Workflow with OxCode

PeerGroup uses **OxCode (`oxloai.oxcode-ai`)** in VS Code / CLI alongside Adaption AI for verification, security hardening, and release readiness:
- **Security Auditing & Fixes:** Identified and patched password-reset code exposure (`POST /api/auth/forgot-password` in `server.ts`) and peer email privacy (`toPeerProfile` in `src/server/bootstrap.ts`).
- **Test-Driven Verification:** Generated and verified unit tests for community leaderboards, payment plans/commissions, security helpers, profile initialization, meeting invites, and Adaption AI batch/fallback edge cases (**86/86 tests passing**).
- **Traceable Attribution:** Commits generated with OxCode carry the `Co-authored-by: OxCode` trailer and are verified against `npm run lint` before pushing.

---

## 5. Project Structure

```text
peergroup/
│
├── public/
│   └── assets/
│       └── aistudio/
│
├── src/
│   ├── components/          # React views (AppWorkspace, GroupsView, ProjectsView, AdminDashboardView, LiveVideoRoom, etc.)
│   ├── db/                  # Drizzle ORM schema, DB connection, and seed script (schema.ts, index.ts, seed.ts)
│   ├── lib/                 # Firebase client and Firebase Admin helpers
│   ├── middleware/          # Auth & admin middleware (auth.ts)
│   ├── server/              # Backend services: adaptionVerify.ts, bootstrap.ts, credits.ts, payments.ts, realtime.ts, security.ts, storage.ts, zegoToken.ts
│   ├── services/            # Client/provider wrappers (apiClient.ts, paymentProvider.ts, realtimeClient.ts, videoProvider.ts, zegoClient.ts)
│   └── utils/               # Domain logic & 86 automated tests (*.ts, *.test.ts)
│
├── server.ts                # Express + WebSocket entrypoint and REST API routes
├── CHANGELOG.md             # Feature reference, security changelog, and test coverage map
├── package.json
├── package-lock.json
├── render.yaml
├── .env.example
├── .gitignore
└── README.md
```

The project also maintains separate model development and training artifacts, which are not necessarily included in the public repository.

---

## 6. Getting Started

### Prerequisites

Before running PeerGroup, ensure that you have:

- Node.js installed.
- npm installed.
- Git installed.
- Access to the required database.
- Required API credentials.
- Environment variables configured.

### Clone the Repository

```bash
git clone https://github.com/Shadow-18-creator/peergroup.git

cd peergroup
```

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create a `.env` file using the provided example:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the required credentials and service endpoints according to `.env.example`.

These may include:
- Database configuration (`SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_SSL`).
- Authentication secrets (`SESSION_SECRET`, `ADMIN_EMAILS`).
- AI inference & fallback configuration (`ADAPTION_API_KEY`, `ADAPTION_API_BASE_URL`, `ADAPTION_MODEL_ID`, `ADAPTION_FALLBACK_BASE_URL`, `ADAPTION_FALLBACK_MODEL_ID`, `ADAPTION_PRIMARY_TIMEOUT_MS`).
- Live video credentials (`ZEGO_APP_ID`, `ZEGO_SERVER_SECRET`, `ZEGO_SERVER_URL`, `ZEGO_BACKUP_SERVER_URL`, optional `TURN_*` / `LIVEKIT_*`).
- Stripe credentials (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VITE_STRIPE_PUBLISHABLE_KEY`).

Never commit your actual `.env` file or private credentials.

### Run the Application

Check `package.json` for the available scripts.

For a project with a development script:

```bash
npm run dev
```

For a production build, use the scripts defined in `package.json`.

### Run the Automated Test Suite

Unit and integration tests use Node's built-in test runner through `tsx`:

```bash
npx tsx --test src/utils/*.test.ts
```

Static type checking (the `lint` script) runs:

```bash
npm run lint
```

The tests cover matching, community groups, institute credits and leaderboards,
payments, security helpers, session validation, masterclasses, study rooms, and the
Adaption AI evaluator (including batch/map-reduce and fallback behaviour). The
feature-by-feature coverage map lives in [`CHANGELOG.md`](./CHANGELOG.md).

---

## 7. Deployment

PeerGroup includes a `render.yaml` deployment configuration.

Deployment requires:
1. Connecting the GitHub repository to the deployment service.
2. Configuring production environment variables.
3. Provisioning the required database and external services.
4. Configuring payment and authentication integrations.
5. Configuring the AI inference endpoint if AI evaluation is enabled.
6. Deploying and testing the application.

The AI model-serving infrastructure can be deployed separately from the main PeerGroup application.

---

## 8. Security Considerations

Security is an important part of a platform handling student accounts, project repositories, and payments.

Important areas include:

- Secure authentication and session management.
- Protected environment variables.
- Proper email verification.
- Stripe webhook signature validation.
- Input validation and API authorization.
- Rate limiting and abuse prevention.
- Secure GitHub repository access.
- Protection against malicious repository content.
- Safe handling of AI-generated evaluation results.

Repository analysis should also treat external source code as untrusted input.

---

## 9. Future Development Roadmap

PeerGroup is designed to evolve into a more comprehensive collaborative learning ecosystem.

Planned development areas include:

- Improved AI-based repository understanding.
- More comprehensive whole-project analysis.
- Better vulnerability detection and validation.
- Custom-trained model integration.
- Evaluation history and comparison.
- More detailed AI-generated reports.
- Improved project verification.
- Enhanced student collaboration.
- Scalable model-serving infrastructure.

---

## 10. Why PeerGroup?

PeerGroup combines collaborative learning with practical project development and AI-assisted assessment.

Instead of limiting students to consuming educational material, it encourages them to build, collaborate, submit, evaluate, and improve.

**The goal is simple: make learning more collaborative, practical, measurable, and intelligent.**

---

## 11. Contributing

Contributions, suggestions, and improvements are welcome.

If you want to contribute:

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Test your implementation.
5. Submit a pull request.

Please ensure that sensitive credentials, model checkpoints, and private configuration files are not committed.

---

## 12. License

A license has not yet been specified. Please check the repository for licensing terms before redistributing or using this project.

---

**PeerGroup — Learn Together. Build Together. Grow Together.**
