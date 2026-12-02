# DriveHub LK - frontend reference demo

A clickable, frontend-only demo of the multi-tenant driving-school platform described in the SRS:
a public marketplace for learners, plus portals for students, school owners, instructors and the
platform admin. Everything runs in the browser: data is seeded per day, stored in `localStorage`,
and isolated per school and per student exactly as the real backend would enforce it.

All data is fictional; payments, OTP and SMS are simulated.

## Requirements

- Node.js **20.9 or newer** (required by Next.js 16)
- pnpm **10** (`corepack enable` picks up the version pinned in `package.json`)

## Run it

```bash
pnpm install
pnpm dev              # http://localhost:3000
```

| Script | What it does |
|---|---|
| `pnpm dev` | Dev server with Turbopack on :3000 |
| `pnpm build` | Static export to `./out` |
| `pnpm start` | Serves `./out` (compressed) on :3000 |
| `pnpm test` | Business-rule unit tests (Vitest) |
| `pnpm lint` | ESLint (Next.js + React Compiler rules) |
| `pnpm typecheck` | `tsc --noEmit` |

> If the dev server keeps serving old styles after editing `globals.css`, restart `pnpm dev`.

## Run against the real backend (drivehub-api)

The data source is chosen at build time with `NEXT_PUBLIC_DATA_SOURCE` (see `.env.example`):

| Mode | How | What it does |
|---|---|---|
| `mock` (default) | `pnpm dev`, `pnpm build` | In-browser demo data, static export to `./out` (GitHub Pages) |
| `api` | `pnpm dev:api`, `pnpm build:api && pnpm start:api` | Public pages load from drivehub-api; Next.js runs as a server |

Start the API first (`pnpm dev` in `../backend`, the NestJS + PostgreSQL backend; serves `http://localhost:8080`).
`NEXT_PUBLIC_API_URL` defaults to `http://localhost:8080/api/v1`.

In `api` mode everything uses the API (backend phases 1–9): the public pages, sign-in (mobile
number + SMS code; the local API's code is always 246810 and the login page lists the demo
accounts), online and walk-in enrolment, the student, school, instructor and admin portals,
bookings, attendance, lesson results, payments, instructor availability, and the owner tools
(booking rules, tagline, package visibility, staff, leave approval, SMS reminders, real dashboard
changes), admin plans and the licence rule library, and the profile's privacy controls (SMS
reminders, sharing per school, data download, account deletion). There is no SMS provider yet:
messages the API would send appear at <http://localhost:8080/api/v1/dev/inbox>. The plan is in
`docs/backend-plan.md`.

How the portals are wired: after sign-in, `usePortalSync` (in `AppShell`) loads the area's
snapshot from the API into the same store the screens already read (`src/lib/data/portal.ts`),
and the store's actions call the API, then reload. Access tokens stay in memory; the refresh
token is an HttpOnly cookie on the API.

How it's wired: server pages call `src/lib/data/public.ts`, which reads the seed in `mock` mode
and calls the API in `api` mode, then passes the data to the existing client components as props.
School profiles are generated on first visit and refreshed every 60 s (ISR); home and search
render per request.

## Deploy

The app is a static export (`output: "export"`), so any static host works.

### GitHub Pages (live: https://wwkmihiranga.github.io/drivehub_lk/)

`.github/workflows/deploy-pages.yml` lints, typechecks, tests, builds and publishes on every push
to `main` (or manually from the **Actions** tab). One-time setup: **Settings → Pages → Build and
deployment → Source: GitHub Actions**.

A project site is served from a sub-path, so the workflow builds with
`NEXT_PUBLIC_BASE_PATH=/drivehub_lk`. `next/link` adds the prefix automatically; local photos get
it in `src/lib/image-loader.ts`. To preview that build locally:

```bash
NEXT_PUBLIC_BASE_PATH=/drivehub_lk pnpm build
mkdir -p /tmp/ghp && rm -rf /tmp/ghp/drivehub_lk && cp -R out /tmp/ghp/drivehub_lk
npx serve@14 /tmp/ghp      # open http://localhost:3000/drivehub_lk/
```

GitHub Pages ignores `vercel.json`, so its caching and `noindex` headers don't apply there.

### Vercel

Import the repo with the default settings (no base path needed). `vercel.json` sets long-lived
immutable caching for `/_next/static`, 30-day caching for `/photos`, basic security headers, and
`noindex` for the whole demo.

## Demo stories (use the role switcher in the header)

| Role | Start at | Try |
|---|---|---|
| Visitor | `/` | Search schools by town/class, open a profile, enrol (OTP **246810**, mock PayHere) |
| Student (Dilini) | `/student` | Calendar of lessons + exam dates, book a lesson, skills progress, payments, licence journey |
| School owner (Lanka Drive Academy) | `/school` | Week calendar with clash checks, student file, record payment, fleet docs, reports |
| Instructor (Chandani) | `/instructor` | Today's run sheet, mark attendance, rate skills |
| Platform admin | `/admin` | Approve pending school, plans, licence rules |

Footer → **Reset demo data** restores the seed; **Replay intro** shows the splash again.

## Stack and where each library is used

- **Next.js 16 + TypeScript**, static export, React Compiler lint rules.
- **Tailwind v4 + FlyonUI** (chosen over MUI: no runtime CSS-in-JS, smaller on phones). Only the
  components we use are included (`globals.css`). Custom themes `drivehub` / `drivehub-dark`.
- **lucide-react** for all icons; "interactive" icons are lucide + small CSS animations
  (`icon-hover-wiggle`, `icon-pop`, `icon-draw`). Lessons show the booked vehicle's class icon.
- **Lottie** (`lottie-web` light player, lazy-loaded) for the enrolment success and map pin.
  The animation JSON is generated in `src/components/lottie/animations.ts`, so no third-party files.
- **three.js** for the low-poly learner car in the hero - loaded only after idle, only on capable
  devices (`src/lib/device.ts`), paused off-screen, DPR capped. Low-end phones keep the SVG car.
- **Unsplash** photos, stored locally as WebP (`public/photos`, with 480-px variants and blur
  placeholders). Credits at `/credits`.
- **motion** (LazyMotion) for the splash and small transitions; respects reduced motion.
- **zustand** (persisted) as the mock backend; tenant filtering in `src/lib/hooks.ts`;
  business rules (slot clashes, licence dates, deadlines, monthly caps) in `src/lib/rules.ts`.

## Responsive layout

Checked at 320, 375, 414, 768, 1024, 1280 and 1536 px with no horizontal overflow.

| Width | Marketing site | Portals |
|---|---|---|
| < 768 px | Menu button on the left, full-screen menu sheet | Bottom tabs (student, instructor) or a slide-in menu (school, admin) |
| 768–1279 px | Hero: copy beside the visual, search full width below; school search uses a list / map toggle | 72 px icon rail |
| ≥ 1280 px | School search shows filters, list and map side by side | Full 264 px sidebar, collapsible |

Dialogs are centred on tablet and desktop and become bottom sheets on phones.

## Styling conventions worth knowing

- **Custom classes in `globals.css` that set box properties must live in `@layer components`.**
  Unlayered CSS beats every Tailwind utility, so a class like `.card-surface` outside a layer
  silently cancels `bg-*`, `ring-*` or `p-*` placed next to it.
- Grid templates use `minmax(0, …fr)` so long content (truncated rows, tables) cannot widen a column.
- **Icons and text never use the colour of their own background.** Icon chips, badges and status pills are a solid
  colour with contrasting content; a longer note may sit on a soft tint, but its text is `text-base-content`. Never an
  icon or text on a pale tint of its own colour
  (that reads as generated). Use the theme pairs: `bg-primary text-primary-content`, `bg-warning text-warning-content`,
  `bg-success text-success-content`, `bg-error text-error-content`, `bg-accent text-accent-content`, or a neutral
  `bg-base-200` chip with a coloured icon. Monograms and avatars keep their hue background with navy `#161a2b` letters.
- Currency goes through `rs()` in `src/lib/format.ts`, which joins "Rs" and the amount with a
  non-breaking space.
- Bottom padding for the iPhone home bar is added on top of normal padding, e.g.
  `pb-[calc(1rem+env(safe-area-inset-bottom))]`, never instead of it.
- Avoid `position: fixed` children inside elements with `backdrop-filter`; the filter makes the
  parent their containing block (this is why the mobile menu is rendered outside `<header>`).

## Structure

```
src/app/(public)     marketing site, school search/profile, enrol flow, licence guide
src/app/student      student portal
src/app/school       school-owner portal
src/app/instructor   instructor portal
src/app/admin        platform admin
src/components       ui/, domain/, home/, hero/, splash/, lottie/, layout/, motion/
src/lib              types, seed, store, rules, i18n (en/si/ta), formatting, device checks
```

## Before you push

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Performance (Lighthouse, mobile, home page, compressed static server)

Measured during development: Performance 83–87 · Accessibility 97 · Best practices 100 · CLS 0 ·
FCP ~1.2 s · LCP ~2.5–3.3 s. Re-measure after major UI changes.

## Deviations from the plan

- `next-intl` replaced by a small typed dictionary (static export, no routing changes needed).
- FullCalendar replaced by a custom week/day calendar (lighter, matches the design, mobile-first).
- TanStack Query not used - there is no network layer in a frontend-only demo.
- Photos are served locally instead of from the Unsplash CDN (faster, works offline, no hotlink).
- Sinhala and Tamil strings are drafts and should be reviewed by a native speaker.
