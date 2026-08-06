# Multi-stage build: compile in a full node image, run the compiled output
# in a slim one with no dev dependencies or build tooling in it.
#
# Stage B: this single image now serves both the UI and the API (Route
# Handlers under app/api/*, backed by lib/server/*) — there is no separate
# backend image anymore, and no NEXT_PUBLIC_API_URL build arg either, since
# lib/api/client.ts now calls same-origin "/api" (see ADR-002).
#
# node:20-alpine is musl libc, not glibc — Prisma's query/schema engines
# need OpenSSL to detect the right engine binary and silently produce
# "Could not parse schema engine response" otherwise (hit this exactly, the
# first time src/backend's own Dockerfile was run — see its git history).
# `apk add openssl` in both stages is the fix, not optional cosmetic
# hardening.
FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
# package*.json + prisma schema copied first so `npm ci` is cached across
# rebuilds that only change application code, not dependencies.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
RUN npx prisma generate
COPY . .
RUN npm run build

FROM node:20-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production
# .next/standalone (see next.config.ts's output:"standalone") already
# bundles its own minimal node_modules — no `npm ci` needed in this stage.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# standalone's own node_modules doesn't include the generated Prisma
# client's query engine binary by default trace — copy the build stage's
# already-generated client across explicitly so `prisma migrate deploy` and
# the app's own db.ts both find it at container start.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=build /app/prisma ./prisma
# The `prisma` CLI itself (as opposed to the @prisma/client runtime library
# above) is a devDependency, so standalone's trace never pulls it in either.
# Without this, `prisma migrate deploy` below has nothing local to run and
# would fall back to fetching the latest prisma CLI from the registry fresh
# on every container start — slow, a version drift risk against the
# ^5.20.0 schema/client this image was actually built against, and (in an
# environment with restricted egress) a hang. Copying the build stage's
# already-installed, version-matched CLI makes it resolve locally instead.
# Not node_modules/.bin/prisma — that's a symlink into build/index.js, and
# Docker COPY dereferences symlinks into a flat file, which breaks
# build/index.js's own __dirname-relative load of its sibling
# prisma_schema_build_bg.wasm. Invoking build/index.js directly (below,
# in CMD) keeps it next to the .wasm file it actually needs.
COPY --from=build /app/node_modules/prisma ./node_modules/prisma

EXPOSE 3000
# Applies any pending migrations, then starts the server — same reasoning
# as src/backend's old Dockerfile: orchestrators send SIGTERM on
# redeploy/scale-down, not SIGKILL, so this is safe as the container's main
# process, in-flight requests get to finish before Next's own handler exits.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && node server.js"]
