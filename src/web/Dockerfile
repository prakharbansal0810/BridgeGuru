# Multi-stage build, same reasoning as src/backend/Dockerfile: compile in a
# full node image, run the compiled output in a slim one with no dev
# dependencies or build tooling in it.
#
# NEXT_PUBLIC_* env vars are inlined into the client JS bundle at build
# time, not read at container start — the build stage needs it as a build
# arg, unlike src/backend's runtime-only env vars. Defaults to the
# same-host convention the rest of the compose file uses (backend published
# on :4000 on the host running the browser, not the docker network).
FROM node:20-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# .next/standalone (see next.config.ts's output:"standalone") already
# bundles its own minimal node_modules — no `npm ci` needed in this stage.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public

EXPOSE 3000
CMD ["node", "server.js"]
