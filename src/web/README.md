# BridgeGuru

Next.js (App Router) + TypeScript. One deployable: every screen of the
product **and** its real API live here — Milestones 0–5 of the incremental
build described in `docs/decisions/ADR-001-backend-scope-deviation.md`,
originally built as a separate Express API (`src/backend/`) and folded into
this app's own Route Handlers in Stage B of
`docs/decisions/ADR-002-frontend-nextjs.md`. `src/backend/` no longer
exists — see that ADR for the two-stage migration history if curious.

## Run it locally

```bash
npm install
cp .env.local.example .env.local     # fill in DATABASE_URL if it differs, and VIDEO_ROOM_SECRET
npm run db:start                     # Postgres 16 via embedded-postgres — no Docker/Homebrew needed
npm run prisma:migrate               # applies the schema (prompts for a migration name the first run)
npm run prisma:seed                  # regions/fees + a rich demo cast + one local admin user
npm run dev                          # http://localhost:3000
```

Open `http://localhost:3000`. Everything from there is real: sign up,
register as an instructor or host, sign in as the seeded admin
(`admin@demo.local` / `dev-admin-password`) to approve applications,
browse the directory, book a real slot, mark attendance, join a class's real
Jitsi room. Payments are simulated unless Razorpay is configured (see the Scope
section) but otherwise real: registration fees and booking payments create
real `Payment` rows with real 10% commission math, rendered on
`/instructor-earnings` and `/host-earnings`.

`npm run db:stop` stops the local Postgres; `npm run prisma:studio` opens a
browser UI over the database if you want to inspect rows directly instead
of `psql`.

## API

Everything under `/api/*` (`app/api/**/route.ts`, backed by `lib/server/*`)
— same-origin, no CORS needed. `lib/api/client.ts` is the one place the UI
calls it from.

**Auth** (`/api/auth`) — `POST /signup`, `POST /login`, `POST /logout`,
`GET /me`, `GET /verify?token=`, `POST /children` (guardian creates a child
account).

`POST /login` is **not enumeration-safe** — a nonexistent identifier gets a
distinct `404 No BridgeGuru account found...` and a wrong password gets
`401 Incorrect password`, a deliberate trade-off (see the comment on
`login()` in `lib/server/identity/service.ts`) — mitigated by rate limiting,
not by hiding the distinction.

Two more identity flows, both built on an `AuthCode` model and — unlike
`/login` above — deliberately kept enumeration-safe
(`lib/server/identity/authCode.ts`):
- **Sign in with a one-time code**: `POST /auth/login/request-code
  {identifier}` (always 204), then `POST /auth/login/verify-code
  {identifier, code}` (issues a session). 6-digit code, 10-minute expiry.
- **Forgot your password/PIN**: `POST /auth/password/forgot {identifier}`
  (always 204), then `POST /auth/password/reset {identifier, code,
  newPassword}`. Resetting revokes every existing session on the account.

**Marketplace** (public unless noted):
- `GET /api/instructors`, `GET /api/instructors/:userId` — verified profiles only.
- `POST /api/instructors/apply` (requires the `instructor` role) — creates a
  pending `VerificationApplication`; no profile exists until an admin approves it.
- `GET /api/instructors/me/status` (requires the `instructor` role) — `none` | `pending` | `rejected` | `verified`.
- Same shape for `/api/hosts`.

**Admin** (`/api/admin`, requires the `admin` role for all routes):
- `GET /verifications` — the pending queue.
- `POST /verifications/:id/approve`, `POST /verifications/:id/reject` (body: `{"reason": "..."}`).
- `GET /regions`, `POST /regions`, `PATCH /regions/:code/fees`.

**Booking** (all require sign-in; see `lib/server/booking/`):
- `POST /api/instructors/:userId/bookings` — book one or more of an
  instructor's weekly slots for a term (body: `{slotIndices, termMonths,
  paymentMethod, autoRenew?, region, startDate?}`). 404 if the instructor
  isn't verified, 409 if a requested slot is already full.
- `GET /api/instructors/me/occurrences` — the signed-in instructor's dated
  class calendar, grouped by (slot, date) with a roster of every learner
  booked into that occurrence, and each occurrence's attendance mark if set.
- `GET /api/learners/me/sessions` — the signed-in learner's own dated
  session calendar across every instructor they've booked.
- `POST /api/instructors/me/attendance` — mark a learner present/absent for
  one past-or-today occurrence (body: `{bookingId, slotIndex, date,
  present}`). 400 if `date` is in the future; 404 if the booking isn't the
  caller's.
- `POST /api/hosts/:userId/bookings`, `GET /api/hosts/me/occurrences` — same
  shape for host (partner-finding) bookings, one slot per booking.

**Video** (`lib/server/video/`, requires sign-in):
- `GET /api/instructors/:userId/occurrences/:slotIndex/:date/join` — the
  only way to get a joinable video room for a class occurrence. Returns 404
  if no booking actually has an occurrence at that exact slot/date, 403 if
  one does but the caller is neither the instructor nor a learner booked
  into it, otherwise `{roomName, roomUrl, subject, isInstructor}` for a
  [meet.jit.si](https://meet.jit.si) room (free, needs no account) whose
  name is an HMAC of instructor+slot+date — unguessable without
  `VIDEO_ROOM_SECRET`, not just unlisted. The room is never computed at all
  until that access check passes against real `Booking` rows.

Class occurrences (the individual dated sessions a booking implies) are
**not** stored as rows — they're computed on every request from a booking's
`slotIndices`/`termMonths`/`startDate`. See the "Milestone 2" comment block
in `prisma/schema.prisma`. Only `Attendance` is a real, persisted row, since
it's a fact about the world rather than something computable from the
booking.

## Deploy

For a real production deployment (a VPS, automatic HTTPS via Caddy, an
env var checklist, and a Postgres backup strategy), see
[`docs/deploy/DEPLOY.md`](../../docs/deploy/DEPLOY.md). What follows here is the quicker,
local-dev-and-evaluation path.

**Docker Compose** (`docker-compose.yml`) — brings up Postgres and this app
(UI + API, one image, `output:"standalone"`) with one command:

```bash
cp .env.local.example .env      # docker compose reads plain .env for variable substitution
# edit .env: VIDEO_ROOM_SECRET is required (compose refuses to start
# without it — see lib/server/video/roomAccess.ts). SendGrid/Twilio vars
# are optional — leave blank for the console-log stub.
docker compose up --build -d

# migrations run automatically on container start (see Dockerfile), but
# seeding (regions + demo cast + admin user) does not — run it once
# against the freshly-created database, same command as local dev:
npm run prisma:seed
```

Then open `http://localhost:3000`. `docker compose down` to stop,
`docker compose down -v` to also drop the Postgres volume (start clean).

Two real, permanent findings from getting this image right, both fixed in
the current `Dockerfile`, not just worked around once:
- `node:20-alpine` is musl libc, not glibc — Prisma's engine
  auto-detection needs OpenSSL to pick the right binary and otherwise
  fails with "Could not parse schema engine response". Fixed by installing
  `openssl` in both build stages.
- The `prisma` CLI is a devDependency, so Next's `output:"standalone"`
  trace never includes it — without a local copy, `prisma migrate deploy`
  at container start would fall back to `npx` fetching the latest CLI from
  the registry fresh on every restart (slow, a version-drift risk against
  the schema/client this image was actually built against, and a hang
  under restricted egress). The `Dockerfile` copies the build stage's
  already-installed, version-matched CLI across and invokes
  `node_modules/prisma/build/index.js` directly — not the
  `node_modules/.bin/prisma` symlink, since Docker `COPY` dereferences
  symlinks into a flat file and breaks that script's own
  `__dirname`-relative load of its sibling `.wasm` file.

The binary-install Docker CLI on this machine has no `buildx` plugin, so
`docker compose build` silently falls back to the legacy (non-BuildKit)
builder — confirmed via its own `Docker Compose requires buildx plugin to
be installed` warning. Two real consequences: build output doesn't stream
cleanly through a piped/backgrounded shell (looks hung when it isn't —
check `docker stats` for real CPU/memory activity before assuming a
stall), and file-heavy `COPY` layers (`.next/standalone`'s own
`node_modules` subset) are noticeably slower across a VM filesystem
boundary than an equivalent bare-metal copy. Neither blocks a build, but
budget for it.

**A plain VPS** (a DigitalOcean/Linode/Hetzner droplet, an EC2 instance,
anything with a public IP and SSH):

1. Install Node.js 20 and PostgreSQL 16 on the box (or run just the
   `postgres` service from the compose file: `docker compose up -d postgres`).
2. `git clone` this repo, `cd src/web`, `npm ci`, `cp .env.local.example
   .env.local` and fill it in — **`DATABASE_URL`** pointing at that
   Postgres, **`VIDEO_ROOM_SECRET`** a long random value (`openssl rand
   -hex 32`), **`APP_BASE_URL`** set to the real domain.
3. `npm run build && npx prisma migrate deploy && npx prisma db seed`
4. `npm start`, under a process manager so it survives a reboot/crash — e.g.
   `pm2 start "npm start" --name bridgeguru` or a systemd unit with
   `NODE_ENV=production` and the same env vars.
5. Put a reverse proxy (nginx or Caddy) in front for TLS — Caddy in
   particular gets you free auto-renewing HTTPS from a `Caddyfile` as short
   as `yourdomain.com { reverse_proxy localhost:3000 }`.

**Managed platforms** (Render, Railway, Fly.io, Vercel, etc.) — usually the
easiest real path to a public URL: point one at this repo's `src/web/`
directory (most auto-detect `npm run build` / `npm start`), add a managed
Postgres addon, set the same env vars as above. All of them need you to
create the account yourself.

## Local setup notes

**Postgres** — three options, pick whichever works on your machine:
- `npm run db:start` — runs a real Postgres 16 via the `embedded-postgres`
  package, no Docker or Homebrew needed. Data persists in `.localdb/`
  (gitignored) between runs. `npm run db:stop` stops it; Ctrl+C also works
  since it runs in the foreground.
- `docker compose up -d postgres` (uses `docker-compose.yml`) — the
  conventional option, if you have Docker.
- A Homebrew/system Postgres 16 install — create a `bridgeguru` database and
  user matching `.env.local.example`'s `DATABASE_URL`.

## Automated tests

```bash
npm test               # runs the suite once (vitest run)
npm run typecheck       # type-checks the app (app/, lib/)
npm run typecheck:test  # type-checks the app + tests/
```

Tests call the Route Handlers directly — `tests/helpers/testRequest.ts`
constructs a `NextRequest`, dispatches it to the matching `app/api/**/route.ts`
export by walking the same folder structure Next's own router uses, and
inspects the returned `Response` — rather than running a real listening
server. They run against a **separate** `bridgeguru_test` database on the
same Postgres instance — `tests/globalSetup.ts` creates it and applies
migrations automatically the first time you run `npm test`; nothing to set
up by hand. Every test file truncates its tables in `beforeEach`
(`tests/helpers/resetDb.ts`), guarded to only ever run against a database
whose name contains `bridgeguru_test`.

Coverage: signup (validation, duplicates, password policy), login
(including the distinct not-found-vs-wrong-password responses and
suspended accounts), OTP login and password/PIN reset (valid code, wrong
code, reuse rejection, a login code rejected as a reset code and vice
versa, session revocation on reset, enumeration-safety of both request
endpoints), session lifecycle (`/me`, logout, absolute + idle expiry, and
that expired sessions actually get deleted, not just rejected), child
account creation (guardianship + consent rows, child login, both
directions of `/me`), email verification (issue, consume, reuse rejection,
expiry), rate limiting (login and signup limiters actually 429 past their
threshold), the guardian-deletion guard (both the friendly service-layer
error and the raw database constraint), the instructor/host marketplace
(apply/status/listing/admin approve-reject/role gating), region/fee admin
CRUD, the booking domain (slot capacity enforcement including the
overbooking-refused case, multi-slot and multi-learner occurrence
grouping, learner-vs-instructor occurrence symmetry, and attendance
marking including the future-date and wrong-instructor rejections), and
video access control (instructor and booked-learner access, identical room
name for both sides of the same occurrence, and the 403/404 refusals for a
bystander, a learner booked into a different slot, and a nonexistent
occurrence).

There is no CORS test file — Stage B made the app same-origin, so there's
no CORS policy left to test (the old Express backend's 3 CORS tests were
dropped, not silently lost; see the Stage B commit history).

## Auth hardening

- **Rate limiting** on `/api/auth/login` (5/min per IP, plus 10/hour per
  account identifier attempted) and `/api/auth/signup` (10/hour per IP). A
  limited request gets a `429` with a `retryAfterSeconds` field — see
  `lib/server/rateLimit.ts`. IP is read from `x-forwarded-for` (set by a
  real reverse proxy in front, in any real deployment); with no proxy in
  front, every caller shares one `"direct"` bucket — strictly safer than no
  limiting, though not per-client, and only degrades in the case that
  shouldn't occur in production.
- **Password policy**: 8–128 characters (`lib/server/identity/validation.ts`).
- **Email/phone verification**: a token is issued at signup and sent via
  SendGrid/Twilio if configured, or logged to the server console otherwise
  (`lib/server/notify/`). `emailVerified`/`phoneVerified` are exposed on the
  user object.
- **Idle session timeout**: a session also dies after
  `SESSION_IDLE_TIMEOUT_DAYS` (default 7) of inactivity, independent of the
  30-day absolute `SESSION_TTL_DAYS`.
- **Security headers**: `next.config.ts`'s `headers()` sets
  X-Content-Type-Options, X-Frame-Options, Referrer-Policy, HSTS, etc.
  globally. Deliberately **no** global Content-Security-Policy — the
  join-class page loads `https://meet.jit.si/external_api.js` for the
  Jitsi embed, and a strict `script-src 'self'` would silently break that;
  a correctly-scoped CSP is a separate, not-yet-done task.

## Scope

This app serves the **individual instructor/host booking** product,
originally prototyped in `src/frontend/` (retired) — not the cohort-based
product described in
`docs/history/founder-book/volume-2-technical-architecture.md`. See
`docs/decisions/ADR-001-backend-scope-deviation.md` for why, and what
was kept from Volume 2 anyway (Prisma, Postgres, DB-revocable sessions,
Argon2id, audit-log discipline).

**Payments are real where the gateway is live, simulated elsewhere.**
Setting `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
`RAZORPAY_WEBHOOK_SECRET` switches regions whose currency is **INR** onto
real Razorpay Checkout; every other region, and any deployment without
those variables, keeps `MockPaymentProvider`, which "charges" instantly and
always succeeds for a positive amount. `GET /api/regions` reports
`paymentsLive` per region and the UI says which of the two applies.

The real flow reserves the slot, hands the browser a Razorpay Order, and
confirms the booking **only** when a signature-verified `payment.captured`
webhook arrives — reserved-but-unpaid bookings are held for 15 minutes and
then released by a background sweep. Earnings count cleared payments only.
Read `docs/decisions/ADR-003-real-payments.md` before changing anything
in `lib/server/payments/`; it covers why the webhook is the sole authority,
why the currency scope is INR-only, and how late/duplicate deliveries are
handled.

Either way the bookkeeping is real end-to-end — real `Payment` rows, real
10% commission math, real earnings ledgers on
`/instructor-earnings`/`/host-earnings`. What is still missing is payouts:
there is no bank-transfer step, so those pages are a ledger of what has
been earned, not of what has been paid out.

**Demo data**: `npm run prisma:seed` seeds a rich cast (6 instructors, 4
hosts — one of each still pending review, to populate the admin queue —
plus two learners with a real sample booking + payment each) so the app
isn't empty on a fresh install. Every demo row is marked `isDemo: true` on
the `User` table (cascades to everything that row owns) — before a real
deployment, remove it with `DELETE FROM users WHERE is_demo = true;`
rather than trying to guess which rows are real from email addresses. All
demo accounts share the password printed at the end of the seed run.
