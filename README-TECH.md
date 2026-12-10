# DriveHub LK: technical guide

This guide is for developers working on DriveHub LK. For a product overview, see [README.md](README.md).

DriveHub LK is a multi-tenant SaaS for Sri Lankan driving schools. It has a public marketplace for learners, plus apps for students (and guardians), school staff (owner, front desk, accountant), instructors and the platform admin.

| | |
|---|---|
| **Frontend** | `frontend/`: Next.js 16, React 19, TypeScript, Tailwind v4 with FlyonUI, zustand |
| **Backend** | `backend/`: Node 24, NestJS 12 (Express 5), Prisma 7, PostgreSQL 18 |
| **Package manager** | pnpm 10 (`corepack enable`) |
| **Business time zone** | Asia/Colombo, currency LKR, languages en, si and ta |

---

## Contents

1. [Architecture](#architecture)
2. [Getting started](#getting-started)
3. [Configuration](#configuration)
4. [Backend](#backend)
5. [Frontend](#frontend)
6. [Testing](#testing)
7. [Deployment](#deployment)
8. [Known gaps](#known-gaps)

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    P[Public pages<br/>marketplace, enrol]
    A[Portals<br/>student, school, instructor, admin]
  end
  subgraph Next["Next.js (frontend/)"]
    S[Server components<br/>lib/data/public.ts]
    Z[zustand store<br/>lib/store.ts]
  end
  subgraph API["drivehub-api (backend/)"]
    MW[Express pipeline<br/>request id, rate limit, firewall, CORS, JWT]
    MOD[Feature modules]
    J[Cron jobs]
    O[SMS outbox]
  end
  DB[(PostgreSQL 18)]
  PH[PayHere]

  P --> S --> MW
  A --> Z --> MW
  MW --> MOD --> DB
  J --> DB
  O --> DB
  MOD <--> PH
```

- The **frontend** has two data modes, chosen at build time: a self-contained in-browser demo (`mock`) and the real API (`api`). See [Frontend → data modes](#data-modes).
- The **backend** is a modular monolith. Each feature module exposes a public `api.ts`, keeps its implementation in `internal/`, and a test enforces those boundaries.
- **Reads for portals** come from one snapshot endpoint per area, already filtered to what the caller may see. **Writes** go to small task endpoints, and the frontend reloads the snapshot afterwards.

### Repository layout

```
backend/                NestJS API (drivehub-api)
  src/                  modules (see Backend → Modules)
  migrations/           V1…V8 SQL migrations, applied at start-up
  prisma/schema.prisma  generated from the database; never edited by hand
  resources/            SMS templates (en/si/ta), demo catalogue, OpenAPI document
  test/                 Vitest + Testcontainers integration tests
  tools/                prisma-names.mjs, parity/ (differential test against the old Java API)
frontend/               Next.js app (drivehub-lk)
  src/app/(public)      marketing site, school search/profile, enrol flow, licence guide, login
  src/app/student       student / guardian portal
  src/app/school        school office portal (owner, front desk, accountant)
  src/app/instructor    instructor portal
  src/app/admin         platform admin
  src/components        ui/, domain/, layout/, charts/, home/, hero/, splash/, lottie/, motion/
  src/lib               types, rules, seed, store, i18n, formatting, data/ (API client)
  public/photos         Unsplash photos as WebP (+ 480 px variants)
.github/assets/         images used by README.md
```

---

## Getting started

### Requirements

- Node **24** for the backend (Node 20.9+ is enough for the frontend alone)
- pnpm **10**
- Docker (local PostgreSQL, and the backend tests)

### Option A: frontend only (demo data, no backend)

```bash
cd frontend
pnpm install
pnpm dev            # http://localhost:3000
```

Everything runs in the browser, with seeded data stored in `localStorage`. Switch roles from the **Demo** menu in the header. Footer → **Reset demo data** restores the seed.

### Option B: full stack

```bash
# 1. API: starts PostgreSQL (Docker, host port 5433), applies migrations, builds, serves :8080
cd backend
pnpm install
pnpm dev

# 2. Web app against the API
cd ../frontend
pnpm install
pnpm dev:api        # http://localhost:3000, with NEXT_PUBLIC_DATA_SOURCE=api
```

The API has no watch mode: after changing backend code, stop it and run `pnpm dev` again.

| URL | What |
|---|---|
| http://localhost:8080/api/v1/meta | API name, version, server time (Asia/Colombo) |
| http://localhost:8080/swagger-ui.html | API docs (OpenAPI at `/v3/api-docs`) |
| http://localhost:8080/actuator/health | Health, with liveness and readiness groups |
| http://localhost:8080/api/v1/dev/outbox | SMS messages the API would have sent (local only) |
| http://localhost:8080/api/v1/dev/jobs | List the scheduled jobs and run one now (local only) |
| http://localhost:8081 | Adminer: server `postgres`, user `drivehub_app`, password `drivehub_local` |

### Demo accounts (local profile)

Every SMS code is **246810** locally. The login page also has one-tap demo buttons.

| Role | Sign in with |
|---|---|
| Student (Dilini Fernando) | `072 564 8768` |
| School owner (Pradeep Rodrigo, Lanka Drive Academy) | `077 100 0001` |
| Instructor (Chandani Perera) | `077 100 0002` |
| Front desk (Nirosha Silva) | `077 100 0003` |
| Platform admin | `admin@drivehub.lk` / `drivehub-admin` |

To get fresh demo data for today, run the API once with `node dist/main.js --drivehub.seed.reset-on-start=true`. **This wipes every school, student and payment.**

---

## Configuration

### Backend

The backend reads settings from these sources, lowest precedence first:

1. Built-in defaults.
2. The active profile: `local` by default; set it with `DRIVEHUB_PROFILE`, or `SPRING_PROFILES_ACTIVE` for older deployments.
3. Environment variables.
4. `--key=value` arguments.

Every `drivehub.*` key can be set as an environment variable: `drivehub.auth.otp.fixed-code` becomes `DRIVEHUB_AUTH_OTP_FIXED_CODE`. Copy `backend/.env.example` to `.env` and run `node --env-file=.env dist/main.js`.

| Setting | Default | `local` profile | Notes |
|---|---|---|---|
| `DATABASE_URL` | `postgresql://drivehub_app:drivehub_local@localhost:5433/drivehub` | | |
| `DRIVEHUB_JWT_SECRET` | none (required, ≥ 32 bytes) | dev secret | HS256 signing key for access tokens |
| `DRIVEHUB_PII_KEY` | none (required) | dev key | Encrypts NIC numbers at rest |
| `DRIVEHUB_CORS_ALLOWED_ORIGINS` | none | `http://localhost:3000` | Comma-separated list |
| `DRIVEHUB_AUTH_COOKIE_SECURE` | `true` | `false` | Refresh-token cookie |
| `drivehub.auth.otp.fixed-code` | none | `246810` | Never set this in production |
| `drivehub.auth.access-token-ttl` / `refresh-token-ttl` | `15m` / `30d` | | |
| `drivehub.sms.gateway` | `log` | | Only the log gateway exists (see [Known gaps](#known-gaps)) |
| `drivehub.payments.gateway` | `local` | | `payhere` turns on PayHere checkout and the webhook |
| `drivehub.jobs.enabled` | `true` | | Turns the cron jobs on or off |
| `drivehub.seed.enabled` | `false` | `true` | Loads demo data at start-up |
| `drivehub.dev-tools` | `false` | `true` | `/api/v1/dev/*` routes |
| `drivehub.rate-limit.*` | auth 30/min, public writes 10/min, API 600/min | auth 120/min | `trust-forwarded-for` only behind a proxy that sets `X-Forwarded-For` |

PayHere settings: `DRIVEHUB_PAYMENTS_PAYHERE_MERCHANT_ID`, `_MERCHANT_SECRET`, `_SANDBOX`, `_RETURN_URL`, `_CANCEL_URL` and `_NOTIFY_URL`.

### Frontend

Copy `frontend/.env.example` to `.env.local`.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_DATA_SOURCE` | `mock` (default, static demo) or `api`. Fixed at build time. The `dev:api` / `build:api` / `start:api` scripts set it for you |
| `NEXT_PUBLIC_API_URL` | API base used by the browser (default `http://localhost:8080/api/v1`) |
| `API_URL` | Optional API base for server components (for example an internal host) |
| `NEXT_PUBLIC_BASE_PATH` | Sub-path for static hosting, for example `/drivehub_lk` on GitHub Pages |

---

## Backend

### Modules

Each folder in `backend/src/` is a NestJS module. A module may import another module's public files (`api.ts`, `json.ts`, `*.module.ts`) but never anything under its `internal/` folder. `test/modularity.test.ts` fails the build on any violation. `src/shared` holds cross-cutting code and must not depend on any module.

| Module | Responsibility |
|---|---|
| `identity` | Phone OTP sign-in, admin email + password, access and refresh tokens, memberships, admin team |
| `tenancy` | Schools, branches, settings (booking rules, deposit %), staff and roles, school applications |
| `learners` | Students, guardians, encrypted NICs, consent per school, data export and account deletion |
| `instructors` | Instructors, weekly availability, leave requests and approval, licence-expiry alerts |
| `fleet` | Vehicles, documents, maintenance status, document-expiry alerts |
| `catalogue` | Public search and profiles, packages, reviews, marketplace stats |
| `enrolment` | Online and walk-in enrolment, licence stages, exam results and retakes, intake cap, cancellations |
| `scheduling` | Calendar events, booking (lessons, theory, exams), slot rules, attendance, lesson completion with skill ratings |
| `billing` | Instalments, payments, refunds, online checkout (local or PayHere), overdue reminders |
| `expenses` | Expenses, payees, salary runs (payroll), cash book (accounts and transfers) |
| `notifications` | SMS outbox with en/si/ta templates, in-app notices, notification preferences |
| `platform` | Plans, licence-rule library (global and per school), sales leads, audit log |
| `portal` | Read side: one snapshot per area (`/me/portal`, `/schools/:id/portal`, `/instructor/me/portal`, `/admin/portal`) |
| `devdata`, `devtools` | Demo seeder and demo accounts; dev SMS outbox and "run a job now" (local only) |
| `system` | `/meta` |

### Request pipeline

`src/app.ts` wires Express middleware in a fixed order before the Nest controllers:

**request id → rate limit → URL firewall → security headers → CORS → body reader → bearer-token authentication → controllers**

- Errors are RFC 7807 problem details (`application/problem+json`) with a stable `code` and the `requestId`. The frontend branches on `code`.
- Public routes are `/public/**`, `/auth/otp/**`, `/auth/password`, `/auth/refresh`, `/auth/logout`, `/meta`, `/webhooks/**` and the docs. Everything else needs a valid access token.
- `POST` answers `200` unless the route declares otherwise (`src/shared/web/routing.ts`).

> The backend is a port of an earlier Spring Boot + MySQL API and keeps its exact HTTP contract: paths, JSON shapes (nulls omitted), status codes, headers and error bodies. This is why some code mirrors Spring behaviour (transactions, events, cron syntax). Don't "simplify" those parts without checking the frontend and the tests.

### Authentication and tenancy

- Learners and staff sign in with a mobile number and an SMS code. Admins sign in with an email and password.
- The **access token** is an HS256 JWT (15 min) that carries `grants`: a list of `{ role, schoolId, studentId, instructorId }`. The frontend keeps it in memory only.
- The **refresh token** is an HttpOnly cookie on the API origin (30 days). A page reload signs back in through `/auth/refresh`.
- Roles: `STUDENT`, `GUARDIAN`, `SCHOOL_OWNER`, `FRONT_DESK`, `ACCOUNTANT`, `INSTRUCTOR`, `PLATFORM_ADMIN`.
- Role groups (`src/shared/security/current-user.ts`):
  - `OFFICE` = owner, front desk and accountant (calendar, enrolments, payments).
  - `MONEY` = owner and accountant (expenses, salaries, cash book, money reports).
- **Tenant checks always use the token, never ids from the request body.** Services call `user.requireSchool(schoolId, Roles.OFFICE)` and similar. `test/tenant-isolation.test.ts` covers every school-scoped route.

### Persistence

- **Schema changes are SQL migrations.** Add `migrations/V9__what.sql`; the API applies new migrations at start-up. Then run `pnpm db:pull` (introspect and apply TypeScript names) and `pnpm db:generate`.
- **Don't use `prisma migrate`.** Prisma can't express the schema's deferred foreign keys, CHECK constraints, `citext` columns or `UNIQUE NULLS NOT DISTINCT`, so a generated migration would drop them.
- **Transactions:** `db.tx(fn, { readOnly? })` joins the current transaction or starts one (AsyncLocalStorage).
- **Entities** live in `<module>/internal/entities.ts`. They are classes with business methods, mapped with `defineEntity(...)`.
  - Read them with `db.repo(Schema).findMany({...})`.
  - Change loaded entities, or call `db.persist(newEntity)`. Pending changes are written on commit, or before the next read.
- **Optimistic locking:** every update checks the row's `version`, and a lost update returns `409 stale-version`.
- **Raw SQL:** `db.query` / `db.update` with `?` placeholders, or `db.client` for any Prisma call inside the current transaction.
- **Ids and timestamps:** ids are UUIDv7, and timestamps have millisecond precision.
- **Money and dates:** money is `decimal.js`; dates and times use `@js-joda`.

### Domain events and jobs

- `Events` publishes synchronously, inside the publisher's transaction. For example, `PaymentReceived` activates a pending enrolment.
- Jobs register with `JobScheduler.register(job, cron)` (six-field cron, Asia/Colombo). Each run takes a PostgreSQL advisory lock, so only one instance runs a job at a time.

| Job | Schedule |
|---|---|
| Lesson reminders | every 5 minutes |
| Deadline reminders | hourly at :05, 08:00 to 20:00 |
| Overdue-payment reminders | hourly at :10, 09:00 to 19:00 |
| Vehicle-document and instructor-licence alerts | hourly at :30, 07:00 to 20:00 |
| Privacy: finish account deletions after the 7-day grace period | hourly at :20 |

- SMS messages are written to the `notification_outbox` table and sent by a poller every 10 seconds through `SmsGateway`. Templates are in `resources/notifications/templates_{en,si,ta}.properties`.

### Business rules worth knowing

- **Licence stages:** medical → written → permit → training → trial → licensed. A learner can register at a later stage by giving their medical or permit date.
- **Licence-rule library:** the values below live in `licence_rule`, can be overridden per school, and are edited by the admin.
  - medical valid 6 months; permit valid 18 months;
  - 3 months from permit to trial;
  - minimum ages 17 / 18 / 21;
  - 3 attempts per test; 14-day re-sit wait;
  - novice monthly intake cap of 45;
  - heavy vehicles need a light licence held for 2 years.
- **One open course per vehicle class per school.** Enrolment is refused if no instructor at the school teaches that class.
- **Booking:** a booking locks the instructor, the vehicle and the student (always in that order), re-checks clashes, and then inserts.
  - It respects working hours, leave, vehicle maintenance, the cancellation cut-off (12 h) and the unpaid-balance limit (Rs 25,000). The last two are per-school settings.
- **Deposit:** 30% by default (a per-school setting). An enrolment stays `pending` until the deposit is paid.

---

## Frontend

### Data modes

`src/lib/data/config.ts` decides at build time:

| Mode | Build | Data | Output |
|---|---|---|---|
| `mock` (default) | `pnpm dev` / `pnpm build` | `lib/seed.ts` in a persisted zustand store; rules in `lib/rules.ts` | Static export to `out/` |
| `api` | `pnpm dev:api` / `pnpm build:api && pnpm start:api` | drivehub-api | Node server (`next start`) |

How `api` mode works:

- **Public pages** are server components that call `lib/data/public.ts`. School profiles use ISR and refresh every 60 s.
- **Portals:** `AppShell` calls `usePortalSync(area)`, which:
  - checks the session and redirects to `/login` if needed;
  - loads the area's snapshot into the same store that mock mode uses (`lib/data/portal.ts`).
  - So screens never need to know which mode they run in.
- **Store actions** (`useDemo` in `lib/store.ts`) call the API through `apiActions(...)` and then reload the snapshot. Actions may return a Promise, so call sites `await` them.
- **API client** (`lib/data/api.ts`): `apiFetch` adds the bearer token, retries once after a silent refresh on `401`, and throws `ApiError(status, code, message)`.

> **Next.js 16 has breaking changes** compared with earlier versions. Read the relevant guide in `frontend/node_modules/next/dist/docs/` before writing Next-specific code.

### UI conventions

- **Styling:** Tailwind v4 + FlyonUI with custom `drivehub` / `drivehub-dark` themes in `src/app/globals.css`.
- **Shared components:** reuse `card-surface`, `PageHeader`, `Card`, `KpiTile`, `Dialog`, `Field`, `StatusBadge` and `Reveal`.
- **Custom CSS layers:** custom classes that set box properties must live in `@layer components`, otherwise they override Tailwind utilities.
- **Colour pairs:** icons and text never use a tint of their own background colour. Use the theme pairs (`bg-primary text-primary-content`, …) or a neutral `bg-base-200` chip with a coloured icon.
- **Currency:** always format money with `rs()` from `lib/format.ts`.
- **Responsive and mobile-first:** checked from 320 px to 1536 px.
  - Phones get bottom tabs or a slide-in menu.
  - Tablets get a 72 px icon rail.
  - Desktops get a 264 px collapsible sidebar.
  - Dialogs become bottom sheets on phones.
- **iPhone home bar:** add safe-area padding on top of normal padding, for example `pb-[calc(1rem+env(safe-area-inset-bottom))]`.
- **Fixed elements:** avoid `position: fixed` children inside elements with `backdrop-filter`.
- **Performance:** three.js (hero car) loads only after idle on capable devices. Lottie is lazy-loaded. Motion respects reduced-motion settings.
- **i18n:** a typed dictionary in `lib/i18n.ts` (en/si/ta). The Sinhala and Tamil strings are drafts and need native review.
- **Photos:** Unsplash, stored locally as WebP. Credits are listed in `lib/media.ts` and on `/credits`.

---

## Testing

```bash
# Backend: needs Docker (Testcontainers starts a throwaway PostgreSQL 18)
cd backend && pnpm test && pnpm typecheck

# Frontend
cd frontend && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

- **Backend:** 142 integration tests against the real app. They cover:
  - auth and enrolment;
  - booking under concurrency (12 parallel bookings for one slot, 120 for six slots);
  - tenant isolation on every school route;
  - notifications and every job;
  - privacy, platform admin, schema rules, OpenAPI, rate limits, templates and PayHere signatures;
  - module boundaries.
- **Frontend:** Vitest unit tests for the business rules (`lib/*.test.ts`): rules, licence, payments, reports, cash book, expenses, KPIs, enrol form, notices and pagination.
- **Manual QA:** a role-by-role manual test script is kept locally in `docs/` (not in the repository).

---

## Deployment

### Frontend: static demo

`output: "export"` makes the mock build deployable to any static host.

- **GitHub Pages:** build with `NEXT_PUBLIC_BASE_PATH=/drivehub_lk`. The live demo is at <https://wwkmihiranga.github.io/drivehub_lk/>.
- **Vercel:** default settings. `frontend/vercel.json` sets immutable caching for `/_next/static`, 30-day caching for `/photos`, security headers and `noindex`.

### Frontend: with the API

`pnpm build:api && pnpm start:api` runs Next.js as a Node server. Set `NEXT_PUBLIC_API_URL`, and optionally `API_URL`. The API's CORS list must include the site's origin.

### Backend

1. `pnpm install --frozen-lockfile && pnpm build`.
2. Set a non-`local` profile (`DRIVEHUB_PROFILE=prod`), plus `DATABASE_URL`, `DRIVEHUB_JWT_SECRET`, `DRIVEHUB_PII_KEY`, `DRIVEHUB_CORS_ALLOWED_ORIGINS` and `DRIVEHUB_AUTH_COOKIE_SECURE=true`.
3. Run `pnpm start` (`node dist/main.js`). Migrations are applied at start-up.

Health checks for a load balancer: `/actuator/health/liveness` and `/actuator/health/readiness`.

**Keep `DRIVEHUB_JWT_SECRET` and `DRIVEHUB_PII_KEY` stable.** Changing them signs everyone out and makes stored NIC numbers unreadable.

### Migrating from the old MySQL database

`pnpm import:mysql --mysql=mysql://… --postgres=postgresql://…` copies a stopped MySQL database (at Flyway 1.28) into an empty PostgreSQL database in one transaction. It then verifies every table with a row count and a checksum. Exit code 0 means everything matches, and `--verify-only` repeats the check. Use the same JWT secret and PII key as the old backend so existing sessions and encrypted data keep working.

---

## Known gaps

- **SMS provider:** only the `log` gateway exists. Messages are queued and logged but not delivered. Add an `SmsGateway` adapter (for example Notify.lk or Dialog) and select it with `drivehub.sms.gateway`.
- **Payments:** the default gateway is `local`, which completes payments in the app. Set `drivehub.payments.gateway=payhere` with merchant credentials for real payments.
- **Rules live in two places:** `frontend/src/lib/rules.ts` mirrors backend rules for mock mode. Change both together.
- **Portal snapshots:** each mutation reloads the whole snapshot (13 weeks back to 17 weeks ahead). This is simple, but it gets heavier as schools grow.
- **CI location:** the GitHub Pages workflow is at `frontend/.github/workflows/`. GitHub only runs workflows from `.github/` at the repository root, so it won't run from there in this repository.
- **Parity test:** `pnpm parity` needs the old Java backend at `../legacy/backend`, which isn't in this repository.
