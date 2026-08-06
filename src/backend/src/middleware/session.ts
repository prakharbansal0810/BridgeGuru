import { Role } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../db";
import { HttpError } from "./errorHandler";

const COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "bos_session";
const IDLE_TIMEOUT_MS = Number(process.env.SESSION_IDLE_TIMEOUT_DAYS ?? 7) * 24 * 60 * 60 * 1000;
// Writing lastSeenAt on literally every request would be a write per
// pageview; throttling to once per this window keeps the idle clock
// accurate to within a few minutes while cutting DB writes drastically.
const LAST_SEEN_UPDATE_THROTTLE_MS = 5 * 60 * 1000;

// Runs on every request: if a valid, unexpired, non-idle session cookie is
// present, resolves the user and roles and attaches them to req.user. Does
// NOT reject requests with no/invalid session — that's requireAuth's job —
// so public routes (health check, future public listings) can share this
// middleware.
export async function attachSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const sessionId = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!sessionId) {
    next();
    return;
  }

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: { user: { include: { roles: true } } },
  });

  if (!session) {
    next();
    return;
  }

  const now = new Date();
  const idleSince = now.getTime() - session.lastSeenAt.getTime();
  const isExpired = session.expiresAt < now;
  const isIdle = idleSince > IDLE_TIMEOUT_MS;

  if (isExpired || isIdle) {
    // Dead session — clean it up rather than leaving it to rot; a request
    // that stumbles on an idle-but-not-yet-reaped row is exactly the
    // ambiguity a revocable-session design is supposed to avoid.
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    next();
    return;
  }

  if (idleSince > LAST_SEEN_UPDATE_THROTTLE_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } }).catch(() => undefined);
  }

  req.sessionId = session.id;
  req.user = {
    id: session.user.id,
    displayName: session.user.displayName,
    roles: session.user.roles.map((r) => r.role),
  };
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new HttpError(401, "Not signed in"));
    return;
  }
  next();
}

// M0 only ever checked *authentication* (is someone signed in) — Milestone
// 1 is the first thing that needs *authorization* (is this signed-in user
// allowed to do this). Always list requireAuth before this in a route's
// middleware chain — this checks req.user.roles, which requireAuth is what
// guarantees is populated; called on its own against an anonymous request
// it would just 403 rather than 401, which is the wrong signal to send an
// unauthenticated caller.
export function requireRole(...allowed: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new HttpError(401, "Not signed in"));
      return;
    }
    const hasRole = req.user.roles.some((r) => allowed.includes(r));
    if (!hasRole) {
      next(new HttpError(403, "You don't have permission to do that"));
      return;
    }
    next();
  };
}

export { COOKIE_NAME };
