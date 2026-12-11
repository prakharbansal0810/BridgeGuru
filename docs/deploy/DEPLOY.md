# Production deployment guide

## At a glance

BridgeGuru ships as **one Docker image** (Next.js on Node 20) that talks to
**one PostgreSQL 16 database**. Nothing else is required. Email, SMS, video,
payments and AI are optional add-ons, each switched on by environment variables.

| Piece | What it is |
|---|---|
| App | Docker image built by CI and published to GitHub Container Registry, tagged per release (`vX.Y.Z`) |
| Database | PostgreSQL 16; migrations run automatically when the container starts |
| Configuration | Environment variables (see the checklist in section 6) |
| Scheduled jobs | Built in. A daily reminder and a weekly ladder sweep run inside the app (section 9) |
| Releases | Every merge to `main` that passes CI becomes a new version and image |

This guide covers two ways to run it:

- **Section 0, the pilot setup:** a Kubernetes cluster where Argo CD rolls out
  each new release automatically.
- **Sections 1–9, a single server:** a fresh VPS with Docker Compose, Caddy for
  HTTPS and nightly database backups, from an empty server to a live URL.

For local development and a quick evaluation run, see
[`src/web/README.md`](../../src/web/README.md#deploy).

## 0. The homelab deploys itself (no server access needed)

The live pilot at **https://bridgeguru.codeshare.co.in** runs on the
`codeshare.co.in` homelab, and **deploys are automatic**: merge to `main` →
CI cuts a `vX.Y.Z` release and publishes the GHCR image → Argo CD Image
Updater sees the new tag and commits the bump into the `argocd-apps` repo →
Argo CD's auto-sync rolls it out. Nobody needs SSH, `kubectl`, or the tailnet
to ship.

That was not always true, and the failure mode is worth knowing. Every
Deployment used to pull a mutable `:latest` tag. Argo CD compares *manifests*,
not registry digests — so the manifest never changed, Argo CD reported `Synced`
and `Healthy` forever, and nothing ever rolled. The app silently ran **12
releases behind for a week** while every dashboard looked green. Checking that
the image digest had *changed* was not enough either: that proves an image is
newer, not newest.

So: **never reintroduce `:latest`** in `components/bridgeos/deployment.yaml`.
The effective version lives in `.argocd-source-bridgeos.yaml`, written by Image
Updater — that file is the record of what is actually live.

To check what is deployed, or to fall back to a manual roll:

```bash
# what Image Updater last decided (READY/LAST CHECKED)
kubectl -n argocd get imageupdater bridgeguru
kubectl -n argocd logs deploy/argocd-image-updater-controller --tail=20

# what is actually running
kubectl -n bridgeos get pods -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'

# manual fallback, only if the automation is broken
kubectl -n bridgeos rollout restart deploy/bridgeos
```

### Pilot switches

| Variable | Effect |
| --- | --- |
| `PAYMENTS_MODE=simulated` | Forces the mock payment provider; no card is ever charged, even though live Razorpay credentials are present and verified (ADR-004). |
| `RATE_LIMITS_DISABLED=true` | Makes every limiter in `lib/server/rateLimit.ts` a no-op. The auth limits are per-IP (signup 10/hour, login 5/minute), so invited testers behind one NAT trip them immediately. |

**Both are meant for a closed pilot only** — leave them unset for a
public launch; removing the entry from `components/bridgeos/deployment.yaml`
turns the protection back on. Only the exact strings `simulated` and `true` take
effect; any other value is ignored and leaves the protection on, so a typo
cannot silently disable payments or rate limiting.

Everything below describes standing up a **fresh, standalone VPS** instead —
it is not how the homelab pilot is deployed.

## 1. Pick a target

**Recommended: a small VPS** — Hetzner CX22 (2 vCPU / 4GB, ~€4/mo),
DigitalOcean Basic Droplet (2GB, ~$12/mo), or a Linode Nanode (~$12/mo).
Any of these comfortably run Postgres + this app + Caddy on one box at the
traffic this project is built for. Ubuntu 22.04/24.04 LTS image.

Why a VPS over a managed platform (Render/Railway/Fly.io) for this
project specifically: full control over the Postgres backup strategy
(§5) and the reverse proxy, and no per-service pricing surprises once a
managed Postgres addon is added. If you'd rather not manage a box at all,
the README's "Managed platforms" section is the faster path — this
runbook doesn't cover that further.

## 2. Point DNS at the box

Create an `A` record for your domain (and `www` if you want it) pointing
at the VPS's public IPv4 address. Caddy (§4) needs this to already resolve
before it can get a certificate — do this first and let it propagate
(usually minutes, occasionally longer) while you do the rest of this setup.

## 3. Provision the box

```bash
# as root, or a sudo user, on the fresh VPS
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh          # installs Docker + the Compose plugin
apt install -y ufw
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable                                       # only SSH/HTTP/HTTPS reach the box — Postgres never does (see §4)

useradd -m -s /bin/bash -G docker bridgeguru     # don't run this as root day-to-day
su - bridgeguru
git clone <this-repo-url> app
cd app/src/web
```

## 4. Configure: env vars + Caddy

### 4a. `.env.prod` (secrets — never commit this)

```bash
cp .env.local.example .env.prod
```

Fill in `.env.prod` using the checklist in §6. At minimum, before this
will start at all:

- `POSTGRES_PASSWORD` — pick a real one (this file also seeds the compose
  overlay below; keep it in sync with the `DATABASE_URL` you set).
- `VIDEO_ROOM_SECRET` — `openssl rand -hex 32`. `docker-compose.yml`
  refuses to start without this set (by design — see
  `lib/server/video/roomAccess.ts`).
- `APP_BASE_URL` — `https://yourdomain.com`.
- `DOMAIN` — `yourdomain.com` (read by the Caddy service in
  `docker-compose.prod.yml` below to fill in the Caddyfile).

### 4b. `Caddyfile`

Already checked into this repo at `deploy/Caddyfile`:

```caddyfile
{$DOMAIN} {
	reverse_proxy web:3000
}
```

That's the entire reverse-proxy config. Caddy handles the ACME HTTP-01
challenge and certificate renewal automatically — nothing else to set up
for HTTPS. If you're also serving `www.yourdomain.com`, either add a
second block with a redirect or list both hosts on one line
(`{$DOMAIN}, www.{$DOMAIN} { ... }`) and point a second DNS record at it.

### 4c. `docker-compose.prod.yml`

Already checked into this repo — an **overlay**, not a replacement, for
the existing `docker-compose.yml`:

```yaml
# Run alongside the base file: docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
# Adds: Caddy (automatic HTTPS, §4b) in front of `web`, and removes
# Postgres's host port mapping — nothing but Caddy and `web` itself can
# reach it once this overlay is applied (the base file's ports: "5432:5432"
# is meant for local dev, where reaching Postgres directly from the host
# is the point).
services:
  postgres:
    ports: !reset []  # drop the base file's host port mapping in prod

  web:
    restart: always
    # no host port mapping either — only Caddy is reachable from outside;
    # requests to `web` go through the Docker network Caddy also joins.
    ports: !reset []

  caddy:
    image: caddy:2-alpine
    restart: always
    depends_on:
      - web
    ports:
      - "80:80"
      - "443:443"
    environment:
      DOMAIN: ${DOMAIN:?set your real domain in .env.prod}
    volumes:
      - ./deploy/Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data       # the ACME account + certificates — back this up too, or Caddy just re-issues on next start
      - caddy_config:/config

volumes:
  caddy_data:
  caddy_config:
```

(`!reset []` is Compose's way to fully clear a list from the base file
rather than merge into it — needed here because YAML anchors/merges would
otherwise append to the base file's `ports:` instead of removing it.)

## 5. Bring it up

```bash
docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

Migrations run automatically on container start (see `Dockerfile`).
Seeding does not, and the runtime image can't run it either — the seed
script needs `ts-node` and a couple of dev-only files that `.next/standalone`
deliberately never bundles into the slim runtime stage (see the
`Dockerfile`'s own comments on why devDependencies are excluded). That's
the right default: most real deployments should never load the demo cast
(`isDemo`-flagged rows) into a production database. If you do want them
anyway (e.g. a staging deploy), run the seed from a full local checkout
instead, pointed at the deployed database:

```bash
# from your own machine, not the server — npm ci first if you haven't
DATABASE_URL="postgresql://bridgeguru:<your POSTGRES_PASSWORD>@yourdomain.com:5432/bridgeguru" \
  npx prisma db seed
```

(This requires temporarily exposing Postgres's port, which
`docker-compose.prod.yml` deliberately doesn't — either add a one-off
`ports: ["5432:5432"]` override for the duration, or tunnel over SSH:
`ssh -L 5433:localhost:5432 bridgeguru@yourdomain.com`, then point
`DATABASE_URL` at `localhost:5433` instead.)

Then open `https://yourdomain.com` — Caddy's first request triggers
certificate issuance, which takes a few seconds.

**Creating the first admin** (no self-service admin signup exists, by
design — every admin route is behind `requireRole("admin")`, and nothing
lets a signup request that role for itself; see
`lib/server/identity/validation.ts`'s signup schema). Sign up a normal
account through the app first, then promote it directly in Postgres:

```bash
docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml exec postgres \
  psql -U bridgeguru -d bridgeguru -c \
  "INSERT INTO role_grants (id, \"userId\", role, \"grantedAt\") VALUES (gen_random_uuid(), '<the user's id from the users table>', 'admin', now());"
```

(Find the user's id first with `SELECT id, email FROM users WHERE email = '...';`
in the same `psql` session.) A one-time, one-row operation — not worth a
CLI script for.

## 6. Environment variable checklist

All of these are read by the `web` service; set them in `.env.prod`
(§4a) unless noted otherwise.

| Variable | Required? | What happens if unset |
|---|---|---|
| `DATABASE_URL` | **Required** | App won't start (Prisma throws at first query). |
| `VIDEO_ROOM_SECRET` | **Required** | `docker-compose.yml` refuses to start the `web` service at all. |
| `APP_BASE_URL` | **Required in prod** | Verification email links fall back to the request's own `Host` header — untrustworthy behind a proxy, so set this explicitly once deployed. |
| `POSTGRES_PASSWORD` (and matching password in `DATABASE_URL`) | **Required** | Postgres container refuses to start with no password. |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_DAYS`, `SESSION_IDLE_TIMEOUT_DAYS` | Optional | Falls back to the compose file's own defaults (`bg_session`, 30, 7). |
| `SENDGRID_API_KEY` + `SENDGRID_FROM_EMAIL` | Optional | Emails (verification, transactional — see `lib/server/notify/transactional.ts`) log to stdout instead of sending. **Set both for a real deployment** — nobody can verify their account otherwise. |
| `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM_NUMBER` | Optional | SMS falls back to the same log-only stub. Only needed if you want phone-based signup/verification to actually deliver. |
| `JAAS_APP_ID` + `JAAS_API_KEY_ID` + `JAAS_PRIVATE_KEY` | Optional (option 1) | JaaS (8x8) video — JWT-authed, **no time cap**. Set all three. Free tier at https://jaas.8x8.vc/. |
| `VIDEO_JITSI_DOMAIN` | Optional (option 2) | A self-hosted Jitsi instance's host (`meet.yourdomain.org`) — also **no time cap**. Used only when the `JAAS_*` trio is unset. |
| *(none of the above)* | option 3 | Falls back to the public `meet.jit.si` demo server, which **drops embedded calls after ~5 minutes** (its own anti-abuse policy — no client option removes it; see `lib/server/video/jaasProvider.ts`). The join page shows a warning and a one-click **Rejoin**. Acceptable for a demo, **not for a real pilot** — a class is unusable past 5 minutes. |
| `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` | Optional | Payments fall back to the mock provider (no real money moves — see `lib/server/payments/paymentProvider.ts`'s header comment for exactly what real-Razorpay coverage exists today). |
| `DOMAIN` | **Required** (Caddy) | The `caddy` service refuses to start without it (§4c). |
| `CRON_SECRET` | Optional | Only gates the manual/external `POST /api/cron/:job` trigger (§9) — the jobs themselves run in-process by default regardless. Unset ⇒ that endpoint 401s. |
| `CRON_IN_PROCESS` | Optional | `0` turns off the in-process job scheduler (§9); anything else (default) leaves it on. |
| `CRON_REMINDER_HOUR_UTC` | Optional | Hour (0–23 UTC) the daily-loop reminder fires. Default `17`. |
| `LOG_LEVEL` | Optional | Defaults to `info`. |

The three "optional but you'll want it in prod" rows (SendGrid, JaaS,
Razorpay) are exactly the three provider integrations this project's own
MVP-gap work added real credentials support for — leaving them unset is a
legitimate choice for a staging/demo deployment, not for the real thing.

## 7. Postgres backup strategy

The `bridgeguru_pg_data` Docker volume is the only copy of the database once
this is running for real — losing the box loses everything without a
backup. Two layers, both worth having:

**Nightly `pg_dump`, shipped off-box.** A single cron job on the host
(not inside the container, so it survives `docker compose down`):

```bash
# /etc/cron.d/bridgeguru-backup — runs as the bridgeguru user, 03:00 daily
0 3 * * * bridgeguru /home/bridgeguru/app/src/web/deploy/backup.sh >> /var/log/bridgeguru-backup.log 2>&1
```

`deploy/backup.sh` (already checked into this repo) does the dump,
14-day local retention, and has the off-box shipping step ready to
uncomment once you've configured `rclone` (or your own tool of choice)
— read it before relying on it, particularly the `rclone copy` line
near the bottom, which does nothing until configured.

A local-disk-only backup doesn't protect against losing the VPS itself
(disk failure, accidental `docker compose down -v`, provider incident) —
the `rclone copy` line is what actually makes this a real backup strategy
rather than a false sense of one. Configure it before relying on this.

**Restore procedure** (test this once, before you need it for real):

```bash
gunzip -c /home/bridgeguru/backups/bridgeguru-<STAMP>.sql.gz | \
  docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  psql -U bridgeguru bridgeguru
```

Run against a fresh/empty database (a new `docker compose up postgres`
with the volume cleared, or a throwaway local Postgres) to confirm a
backup actually restores cleanly, not just that the cron job runs without
error — those are different guarantees.

**Volume snapshots** (belt-and-suspenders, provider-dependent): most VPS
providers (Hetzner, DigitalOcean, Linode) offer scheduled disk snapshots
for a few dollars/month — enabling one on the box gives you a whole-disk
point-in-time restore independent of the `pg_dump` cadence above. Worth
turning on; it's not a substitute for the off-box `pg_dump` copies (a
snapshot restore brings back the whole box, not just today's data, and
most providers retain only a handful of recent snapshots).

## 8. Updating a running deployment

```bash
cd ~/app && git pull
docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml up --build -d
# migrations run automatically on the new container's start, same as initial deploy
```

Take a backup (§7) before pulling a change that includes a Prisma
migration — `prisma migrate deploy` doesn't roll back on its own if a
later step in the same deploy fails.

## 9. Scheduled jobs (daily-loop reminder + weekly-ladder sweep)

Two jobs:

| Job | Cadence | What it does |
|---|---|---|
| Daily-loop reminder | once a day, at/after `CRON_REMINDER_HOUR_UTC` (default 17:00 UTC) | emails every recently-active learner who still has something undone in today's loop (no-op for anyone already done) |
| Weekly-ladder sweep | hourly | recomputes the materialised `ladder_scores` rows for everyone active this week so the `/today` leaderboard isn't stale for people who haven't opened it |

**They run in-process by default** — `instrumentation.ts` ticks the
scheduler every 5 minutes, and each job claims a `cron_runs` row per period
(`INSERT` on a unique `(job, runKey)`), so racing replicas or ticks run it
at most once. Nothing to configure; the reminder still only *sends* if a
real email provider (`SENDGRID_API_KEY`, §6) is set — otherwise it hits the
console-log stub.

Set `CRON_IN_PROCESS=0` to turn the in-process scheduler off (e.g. if you'd
rather an external k8s CronJob own the timing). The same jobs are also a
manual/external trigger:

| Job | Endpoint |
|---|---|
| Daily-loop reminder | `POST /api/cron/daily-reminders` |
| Weekly-ladder sweep | `POST /api/cron/ladder-sweep` |

The endpoint requires `Authorization: Bearer $CRON_SECRET`; with
`CRON_SECRET` unset it always 401s (it forces past the once-per-period lock,
so an operator can always trigger a run). To drive the schedule externally,
set `CRON_SECRET` (`openssl rand -hex 32`) and `CRON_IN_PROCESS=0`, then:

**crontab on the box:**
```cron
0 17 * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://YOURDOMAIN/api/cron/daily-reminders
0 *  * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://YOURDOMAIN/api/cron/ladder-sweep
```

**k8s CronJob (homelab / Argo):**
```yaml
apiVersion: batch/v1
kind: CronJob
metadata: { name: bridgeguru-daily-reminders }
spec:
  schedule: "0 17 * * *"
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: Never
          containers:
            - name: curl
              image: curlimages/curl:8.10.1
              args:
                - -fsS
                - -X
                - POST
                - -H
                - "Authorization: Bearer $(CRON_SECRET)"
                - https://YOURDOMAIN/api/cron/daily-reminders
              env:
                - name: CRON_SECRET
                  valueFrom: { secretKeyRef: { name: bridgeguru-secrets, key: CRON_SECRET } }
```
(duplicate with `schedule: "0 * * * *"` and `.../ladder-sweep` for the sweep.)

The reminder email only actually sends if a real email provider
(`SENDGRID_API_KEY`) is configured — otherwise it hits the console-log stub
(see §6 and `lib/server/notify/`).
