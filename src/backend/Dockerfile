# Multi-stage build: compile TypeScript in a full node image, then run the
# compiled output in a slim one that never has dev dependencies or the
# TypeScript compiler in it. Verified end-to-end via `docker compose up
# --build` (Colima + macOS's native Virtualization framework — see
# backend/README.md's Deploy section for why that install path, not plain
# Docker Desktop/Homebrew, on this machine).
#
# node:20-alpine is musl libc, not glibc — Prisma's query/schema engines
# need OpenSSL to detect the right engine binary and silently produce
# "Could not parse schema engine response" otherwise. This bit exactly this
# build the first time it was actually run; `apk add openssl` in both
# stages is the fix, not optional cosmetic hardening.

FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
# package*.json + prisma schema copied first so `npm ci` is cached across
# rebuilds that only change application code, not dependencies.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
COPY tsconfig*.json ./
COPY src ./src
RUN npx prisma generate
RUN npm run build

FROM node:20-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
# The generated Prisma client lives in node_modules/.prisma — npm ci above
# reinstalled node_modules fresh (without dev deps), which wiped the client
# generated in the build stage, so it's regenerated here against the same
# schema instead of copied across stages.
COPY prisma ./prisma
RUN npx prisma generate
COPY --from=build /app/dist ./dist

EXPOSE 4000
# Applies any pending migrations, then starts the server — see server.ts's
# SIGTERM handler for why this is safe to run as the container's main
# process (orchestrators send SIGTERM on redeploy/scale-down, not SIGKILL,
# so in-flight requests get to finish).
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
