# BridgeGuru backend

Milestones 0 (identity + auth), 1 (instructor/host marketplace + admin), 2
(booking, scheduling & attendance), 3 (server-side video access control), 4
(the real prototype frontend wired to this API, replacing its mock
`shared/data.js`), and 5 (structured logging, security headers, a verified
production build, Docker, and this Deploy section) of the incremental build
described in `docs/founder-book/ADR-001-backend-scope-deviation.md`. Node.js +
TypeScript + Express + Prisma + PostgreSQL.

## Run the full stack (backend + frontend)

Per `docs/founder-book/ADR-002-frontend-nextjs.md`, the frontend is
Next.js (`src/web/`) — Stage A (calling this API over `fetch`, same origin
split as before) is complete; every screen that used to live in
`src/frontend/` (retired) has been ported. Stage B (folding this API into
Next.js Route Handlers, one deployable) is tracked separately and not yet
started.

```bash
# 1. Postgres (from src/backend/, one-time npm install first — see Local setup below)
npm run db:start

# 2. This API (from src/backend/)
npm run dev            # http://localhost:4000

# 3. The frontend (from src/web/, one-time npm install + cp .env.local.example .env.local first)
npm run dev            # http://localhost:3000
```

Open `http://localhost:3000` in a browser. Everything from there on is
real: sign up, register as an instructor or host, sign in as the seeded
admin (`admin@bridgeos.local` / `dev-admin-password`) to approve
applications, browse the directory, book a real slot, mark attendance, join
a class's real Jitsi room. `CORS_ORIGINS` in `src/backend/.env` must list
whatever origin(s) actually serve the frontend — `3000` is allow-listed by
default in `.env.example`.

Payments are simulated (`MockPaymentProvider` — no real gateway is
connected; see the Scope section below) but otherwise real: registration
fees and booking payments create real `Payment` rows with real 10%
commission math, rendered on `/instructor-earnings` and `/host-earnings`.

## Deploy

Everything above runs the stack directly on your machine with `npm run
dev` and a plain static file server — genuinely a "working web app," but
only reachable at `localhost`. Getting a real, publicly reachable URL
takes one more thing this repo cannot do for you: an account with a
hosting provider. I can prepare the app to be deploy-ready and write the
steps, but creating that account and entering any payment/billing details
is something only you can do — happy to walk through it interactively for
a specific provider if you want to pick one.

What's ready right now:

**Docker Compose** (`backend/docker-compose.yml`) — brings up Postgres,
this API, and the Next.js frontend (`src/web`, built and run via its own
Dockerfile — `output:"standalone"`, so the runtime image needs no
`npm install`) with one command. Verified end-to-end with a real `docker
compose up --build` (Docker itself installed via direct binary download —
Colima + docker CLI + compose plugin — bypassing Homebrew, which has no
prebuilt bottle for qemu on this machine's exact OS/arch combination and
would otherwise fall back to a slow from-source build; Colima's `vz` VM
type uses macOS's own Virtualization framework instead, so qemu is never
needed at all). One real bug this caught: `node:20-alpine` is musl libc,
and Prisma's engine auto-detection picked the wrong OpenSSL ABI inside it
("Could not parse schema engine response") — fixed by installing `openssl`
in the image and pinning `binaryTargets` in `prisma/schema.prisma`
explicitly rather than trusting auto-detection a second time.

The binary-install Docker CLI on this machine has no `buildx` plugin, so
`docker compose build` silently falls back to the legacy (non-BuildKit)
builder — confirmed via its own `Docker Compose requires buildx plugin to
be installed` warning. Two real consequences, not just cosmetic: build
output doesn't stream cleanly through a piped/backgrounded shell (looks
hung when it isn't — check `docker stats` for real CPU/memory activity
before assuming a stall), and file-heavy `COPY` layers (e.g. `src/web`'s
`.next/standalone`, which carries its own `node_modules` subset) are
noticeably slower across Colima's VM filesystem boundary than the
equivalent bare-metal copy. Neither blocks a build — the frontend image
above took roughly 20 minutes cold on this machine, most of it in `next
build` and the standalone `COPY` steps — but budget for it, and don't kill
a build that's merely slow. Installing `buildx` would fix the streaming
and likely improve caching; not done here since it wasn't blocking.

```bash
cd backend
cp .env.example .env
# edit .env: VIDEO_ROOM_SECRET is required (compose refuses to start
# without it — same fail-fast reasoning as the app itself uses in
# production, see src/app.ts and src/modules/video/roomAccess.ts).
# SendGrid/Twilio vars are optional — leave blank for the console-log stub.
docker compose up --build -d

# migrations run automatically on container start (see Dockerfile), but
# seeding (regions + the admin user) does not — run it once against the
# freshly-created database, same command as local dev:
npm run prisma:seed
```

Then open `http://localhost:3000`. `docker compose down` to stop,
`docker compose down -v` to also drop the Postgres volume (start clean).

**A plain VPS** (a DigitalOcean/Linode/Hetzner droplet, an EC2 instance,
anything with a public IP and SSH) — the most direct path to a real URL
without a platform-specific account, if you already have one of these:

1. Install Node.js 20 and PostgreSQL 16 on the box (or run Postgres via
   the Docker Compose file above and just the `postgres` service:
   `docker compose up -d postgres`).
2. `git clone` this repo, `cd backend`, `npm ci`, `cp .env.example .env`
   and fill it in — **`DATABASE_URL` pointing at that Postgres**,
   **`CORS_ORIGINS` set to `https://yourdomain.com`**, **`VIDEO_ROOM_SECRET`
   a long random value** (`openssl rand -hex 32`), **`APP_BASE_URL`** set
   to the real domain.
3. `npm run build && npx prisma migrate deploy && npx prisma db seed`
4. Run it under a process manager so it survives a reboot/crash — e.g.
   `pm2 start dist/server.js --name bridgeos-backend` or a systemd unit
   running `node dist/server.js` with `NODE_ENV=production` and the same
   env vars.
5. Put a reverse proxy (nginx or Caddy) in front for TLS — Caddy in
   particular gets you free auto-renewing HTTPS from a `Caddyfile` as
   short as `yourdomain.com { reverse_proxy localhost:4000 }`.
6. Build and run `src/web` (`npm ci && npm run build && npm start`, or its
   own Dockerfile) on the same box or a second reverse-proxied domain/path,
   with `NEXT_PUBLIC_API_URL` set to this API's public URL at build time;
   make sure `CORS_ORIGINS` lists wherever the frontend ends up.

**Managed platforms** (Render, Railway, Fly.io, etc.) — usually the
easiest real path to a public URL: point one at this repo's `backend/`
directory (most auto-detect `npm run build` / `npm start`), add a managed
Postgres addon, set the same env vars as above. All of them need you to
create the account yourself.

## Endpoints

**Auth** (`/auth`) — `POST /signup`, `POST /login`, `POST /logout`, `GET /me`,
`GET /verify?token=`, `POST /children` (guardian creates a child account).

`POST /login` is **not enumeration-safe** — a nonexistent identifier gets a
distinct `404 No BridgeGuru account found...` and a wrong password gets
`401 Incorrect password`, changed on direct user request after "incorrect
credentials" for an account that was never created (e.g. signing in with a
phone number that was never actually registered) turned out to be more
confusing than helpful. This is a real, deliberate security trade-off — see
the comment on `login()` in `src/modules/identity/service.ts` for the full
reasoning and what still mitigates it (rate limiting).

Two more identity flows, both built on a new `AuthCode` model and — unlike
`/login` above — deliberately kept enumeration-safe (see
`src/modules/identity/authCode.ts`):
- **Sign in with a one-time code**, an alternative to a password:
  `POST /auth/login/request-code {identifier}` (always 204), then
  `POST /auth/login/verify-code {identifier, code}` (issues a session, same
  as `/login`). Code is a 6-digit number, sent to whichever of the
  account's email/phone exists, 10-minute expiry.
- **Forgot your password/PIN**: `POST /auth/password/forgot {identifier}`
  (always 204), then `POST /auth/password/reset {identifier, code,
  newPassword}`. Resetting revokes every existing session on the account.

**Marketplace** (public unless noted):
- `GET /instructors`, `GET /instructors/:userId` — verified profiles only.
- `POST /instructors/apply` (requires the `instructor` role) — creates a
  pending `VerificationApplication`; no profile exists until an admin approves it.
- `GET /instructors/me/status` (requires the `instructor` role) — `none` | `pending` | `rejected` | `verified`.
- Same shape for `/hosts`.

**Admin** (`/admin`, requires the `admin` role for all routes):
- `GET /verifications` — the pending queue.
- `POST /verifications/:id/approve`, `POST /verifications/:id/reject` (body: `{"reason": "..."}`).
- `GET /regions`, `POST /regions`, `PATCH /regions/:code/fees`.

**Booking** (all require sign-in; see `src/modules/booking/`):
- `POST /instructors/:userId/bookings` — book one or more of an instructor's
  weekly slots for a term (body: `{slotIndices, termMonths, paymentMethod,
  autoRenew?, region, startDate?}`). 404 if the instructor isn't verified,
  409 if a requested slot is already full.
- `GET /instructors/me/occurrences` — the signed-in instructor's dated class
  calendar, grouped by (slot, date) with a roster of every learner booked
  into that occurrence, and each occurrence's attendance mark if set.
- `GET /learners/me/sessions` — the signed-in learner's own dated session
  calendar across every instructor they've booked.
- `POST /instructors/me/attendance` — mark a learner present/absent for one
  past-or-today occurrence (body: `{bookingId, slotIndex, date, present}`).
  400 if `date` is in the future; 404 if the booking isn't the caller's.
- `POST /hosts/:userId/bookings`, `GET /hosts/me/occurrences` — same shape
  for host (partner-finding) bookings, one slot per booking.

**Video** (`src/modules/video/`, requires sign-in):
- `GET /instructors/:userId/occurrences/:slotIndex/:date/join` — the only
  way to get a joinable video room for a class occurrence. Returns 404 if no
  booking actually has an occurrence at that exact slot/date, 403 if one
  does but the caller is neither the instructor nor a learner booked into
  it, otherwise `{roomName, roomUrl, subject, isInstructor}` for a
  [meet.jit.si](https://meet.jit.si) room (free, needs no account) whose
  name is an HMAC of instructor+slot+date — unguessable without
  `VIDEO_ROOM_SECRET`, not just unlisted. This is the real backend
  enforcement the prototype's `join-class.html` explicitly disclosed it
  couldn't do (see that file's own comment, and the "Milestone 3" comment
  in `src/modules/video/roomAccess.ts`): a static site has nothing to check
  "is this caller actually part of this class" against before handing out a
  room, so anyone holding the raw URL could join. Here, the room is never
  computed at all until that check passes against real `Booking` rows.

Class occurrences (the individual dated sessions a booking implies) are
**not** stored as rows — they're computed on every request from a booking's
`slotIndices`/`termMonths`/`startDate`, the same way the prototype's
`classSessionsFor()` does. See the "Milestone 2" comment block in
`prisma/schema.prisma` for the full reasoning. Only `Attendance` is a real,
persisted row, since it's a fact about the world rather than something
computable from the booking. There is no real payment processing anywhere
in this system yet — `paymentMethod` is stored as free text with no charge
ever attempted; see the Scope section.

## Local setup

1. **Postgres** — three options, pick whichever works on your machine:
   - `npm run db:start` (after step 3's `npm install`) — runs a real
     Postgres 16 via the `embedded-postgres` package, no Docker or Homebrew
     needed. This is the one that actually works reliably on this
     particular machine (no Docker installed; Homebrew here falls back to
     slow, failure-prone source builds — see the commit history/session
     notes if curious why). Data persists in `.localdb/` (gitignored)
     between runs. `npm run db:stop` stops it; Ctrl+C also works since it
     runs in the foreground.
   - `docker compose up -d` (uses `docker-compose.yml`, Postgres 16) — the
     conventional option, if you have Docker.
   - A Homebrew/system Postgres 16 install — create a `bridgeos` database
     and user matching `.env.example`'s `DATABASE_URL`.
2. `cp .env.example .env` and adjust if your Postgres differs from the default.
3. `npm install`
4. `npm run prisma:migrate` — applies the schema (prompts for a migration name the first time, e.g. `init`).
5. `npm run prisma:seed` — loads regions/fees (mirrors `shared/data.js`) and one local admin user.
6. `npm run dev` — starts the API on `http://localhost:4000` (see `.env`'s `PORT`).

## Manual testing in a browser

`test-ui/index.html` is a small standalone control panel — buttons for
signup, email verification, login, child-account creation, and logout, each
firing a real `fetch()` at the running API and showing the raw response.
It is **not** the real BridgeGuru product UI (that's Milestone 4, and needs
instructor/host/booking data this API doesn't have yet); it exists purely
so auth flows can be clicked through and watched instead of run via `curl`
or the automated suite.

```bash
cd test-ui
python3 -m http.server 8902
# open http://localhost:8902
```

Its origin is already allow-listed in `.env.example`'s `CORS_ORIGINS`. If
you copied `.env` before this was added, add `http://localhost:8902` to
that comma-separated list yourself and restart `npm run dev`.

## Smoke test

```bash
# health check
curl -s http://localhost:4000/health

# sign up a learner
curl -s -c /tmp/bos_cookies -X POST http://localhost:4000/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"dev.sharma@example.in","password":"secret123","displayName":"Dev Sharma","role":"learner"}'

# who am I (uses the session cookie from signup)
curl -s -b /tmp/bos_cookies http://localhost:4000/auth/me

# create a child account under that guardian
curl -s -b /tmp/bos_cookies -X POST http://localhost:4000/auth/children \
  -H "Content-Type: application/json" \
  -d '{"name":"Ananya"}'

# verify email — the "sent" link is logged to the server console (no email
# provider wired up yet), copy the token from there:
#   [verification stub] email verification for user ...: http://localhost:4000/auth/verify?token=...
curl -s "http://localhost:4000/auth/verify?token=<paste-token-here>"

# log out
curl -s -b /tmp/bos_cookies -X POST http://localhost:4000/auth/logout -o /dev/null -w "%{http_code}\n"

# session is now revoked
curl -s -b /tmp/bos_cookies http://localhost:4000/auth/me -o /dev/null -w "%{http_code}\n"   # expect 401
```

`npm run prisma:studio` opens a browser UI over the database if you want to
inspect rows directly instead of `psql`.

## Automated tests

```bash
npm test          # runs the suite once (vitest run)
npm run lint       # type-checks src/
npm run lint:test  # type-checks src/ + tests/
```

Tests run against a **separate** `bridgeos_test` database on the same
Postgres instance — `tests/globalSetup.ts` creates it and applies migrations
automatically the first time you run `npm test`; nothing to set up by hand.
Every test file truncates its tables in `beforeEach` (`tests/helpers/resetDb.ts`),
guarded to only ever run against a database whose name contains `bridgeos_test`.

Coverage: signup (validation, duplicates, password policy), login (including
the distinct not-found-vs-wrong-password responses and suspended accounts),
OTP login and password/PIN reset (valid code, wrong code, reuse rejection,
a login code rejected as a reset code and vice versa, session revocation on
reset, enumeration-safety of both request endpoints), session lifecycle (`/me`,
logout, absolute + idle expiry, and that expired sessions actually get
deleted, not just rejected), child account creation (guardianship + consent
rows, child login, both directions of `/me`), email verification (issue,
consume, reuse rejection, expiry), rate limiting (both the login and signup
limiters actually 429 past their threshold), CORS (allowed/disallowed
origin, production fail-fast), the guardian-deletion guard (both the
friendly service-layer error and the raw database constraint), the
instructor/host marketplace (apply/status/listing/admin approve-reject/role
gating), region/fee admin CRUD, and Milestone 2's booking domain (slot
capacity enforcement including the overbooking-refused case, multi-slot and
multi-learner occurrence grouping, learner-vs-instructor occurrence
symmetry, and attendance marking including the future-date and
wrong-instructor rejections), and Milestone 3's video access control
(instructor and booked-learner access, identical room name for both sides
of the same occurrence, and the 403/404 refusals for a bystander, a
learner booked into a different slot, and a nonexistent occurrence).

## Auth hardening (added after the first review pass)

- **Rate limiting** on `/auth/login` (5/min per IP, plus 10/hour per account
  identifier attempted — so a distributed attack against one account is
  caught even if no single IP looks suspicious) and `/auth/signup`
  (10/hour per IP, against mass account creation). A limited request gets a
  `429` with a `retryAfterSeconds` field and a `RateLimit-*` response
  header — see `src/middleware/rateLimit.ts`.
- **Password policy**: 8–128 characters (`src/modules/identity/routes.ts`).
- **Email/phone verification**: a token is issued at signup and "sent" by
  logging the link to the server console (no real email/SMS provider is
  wired up yet — see `src/modules/identity/verification.ts`). Not yet a
  gate on login or any action; `emailVerified`/`phoneVerified` are exposed
  on the user object so the frontend can prompt for it whenever that's built.
- **Idle session timeout**: a session also dies after `SESSION_IDLE_TIMEOUT_DAYS`
  (default 7) of inactivity, independent of the 30-day absolute `SESSION_TTL_DAYS`.
- **CORS**: `CORS_ORIGINS` must be set in production (the app refuses to
  start otherwise); in development it defaults to the prototype's own dev
  server origin rather than allowing all origins.

## Scope

This backend serves the **individual instructor/host booking** product,
originally prototyped in `src/frontend/` (retired — see
`docs/founder-book/ADR-002-frontend-nextjs.md`) and now served by
`src/web` (Next.js) — not the cohort-based product described in
`docs/founder-book/BridgeOS_Volume_2_Technical_Architecture.md`. See
`docs/founder-book/ADR-001-backend-scope-deviation.md` for why, and what was kept
from Volume 2 anyway (Prisma, Postgres, DB-revocable sessions, Argon2id,
audit-log discipline).

**Payments are simulated, on purpose, for now** — no Stripe/Razorpay/etc.
is wired up (that choice is deliberately deferred). Every payment-shaped
action (the annual registration/activation fee, booking an instructor or a
host) is real end-to-end — real `Payment` rows, real 10% commission math,
real earnings ledgers on `instructor-earnings.html`/`host-earnings.html` —
except that `MockPaymentProvider` (`src/modules/payments/paymentProvider.ts`)
"charges" instantly and always succeeds for a positive amount instead of
calling a real gateway. See that file's header comment for the seam a real
provider drops into later without touching anything upstream of it.

**Demo data**: `npm run prisma:seed` seeds a rich cast (6 instructors, 4
hosts — one of each still pending review, to populate the admin queue —
plus two learners with a real sample booking + payment each) so the app
isn't empty on a fresh install. Every demo row is marked `isDemo: true` on
the `User` table (cascades to everything that row owns) — before a real
deployment, remove it with `DELETE FROM users WHERE is_demo = true;`
rather than trying to guess which rows are real from email addresses.
All demo accounts share the password printed at the end of the seed run.
