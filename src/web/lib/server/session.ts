import "server-only";
import { Role } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "./db";
import { HttpError } from "./http";

// Stage B port of src/backend's middleware/session.ts. Express's
// attachSession ran as global middleware populating req.user on every
// request; Route Handlers have no request-scoped mutable object to attach
// to, so this becomes a plain async function each handler calls itself
// (via requireAuth/requireRole below) rather than something wired in once
// centrally — same DB-session lookup and idle-timeout logic, just called
// explicitly instead of implicitly.

export const COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "bos_session";
const IDLE_TIMEOUT_MS = Number(process.env.SESSION_IDLE_TIMEOUT_DAYS ?? 7) * 24 * 60 * 60 * 1000;
const LAST_SEEN_UPDATE_THROTTLE_MS = 5 * 60 * 1000;
const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS ?? 30);
const isProd = process.env.NODE_ENV === "production";

export interface SessionUser {
  id: string;
  displayName: string;
  roles: Role[];
  // True if this account has no email/phone to verify at all (child
  // accounts, vouched for by their guardian's own verified contact) OR at
  // least one of email/phone it does have is verified. False only for an
  // adult account that gave an email/phone at signup and never confirmed
  // either — see assertVerified below, the enforcement point.
  isVerified: boolean;
}

export interface Session {
  sessionId: string;
  user: SessionUser;
}

/**
 * Resolves the caller's session from the request cookie, if any. Returns
 * null for no/invalid/expired/idle session rather than throwing — callers
 * that must be signed in use requireAuth/requireRole instead, so a public
 * route (e.g. the health check, or the public listing endpoints) can still
 * call this to optionally personalize a response without being forced to
 * reject anonymous callers.
 */
export async function getSession(req: NextRequest): Promise<Session | null> {
  const sessionId = req.cookies.get(COOKIE_NAME)?.value;
  if (!sessionId) return null;

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: { user: { include: { roles: true } } },
  });
  if (!session) return null;

  const now = new Date();
  const idleSince = now.getTime() - session.lastSeenAt.getTime();
  const isExpired = session.expiresAt < now;
  const isIdle = idleSince > IDLE_TIMEOUT_MS;

  if (isExpired || isIdle) {
    // Dead session — clean it up rather than leaving it to rot; a request
    // that stumbles on an idle-but-not-yet-reaped row is exactly the
    // ambiguity a revocable-session design is supposed to avoid.
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  if (idleSince > LAST_SEEN_UPDATE_THROTTLE_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } }).catch(() => undefined);
  }

  const hasContactChannel = session.user.email !== null || session.user.phone !== null;
  const hasVerifiedChannel = session.user.emailVerifiedAt !== null || session.user.phoneVerifiedAt !== null;

  return {
    sessionId: session.id,
    user: {
      id: session.user.id,
      displayName: session.user.displayName,
      roles: session.user.roles.map((r) => r.role),
      isVerified: !hasContactChannel || hasVerifiedChannel,
    },
  };
}

export async function requireAuth(req: NextRequest): Promise<Session> {
  const session = await getSession(req);
  if (!session) throw new HttpError(401, "Not signed in");
  return session;
}

// Enforcement point for observation #1 of the MVP gap list: verification
// was tracked and resendable but never actually gated anything. Checked
// against the session's own isVerified flag (computed in getSession, no
// extra DB round trip) rather than a fresh lookup — a session that's gone
// stale mid-request isn't this function's problem, requireAuth's idle/
// expiry check already owns that.
// @throws HttpError 403 if the account has an email/phone on file and
//   neither is verified.
export function assertVerified(session: Session): void {
  if (!session.user.isVerified) {
    throw new HttpError(
      403,
      "Verify your email or phone before doing this — resend the link/code from your account page."
    );
  }
}

/** requireAuth + assertVerified in one call, for routes that don't also need a role check. */
export async function requireVerified(req: NextRequest): Promise<Session> {
  const session = await requireAuth(req);
  assertVerified(session);
  return session;
}

// M0 only ever checked *authentication* (is someone signed in) — Milestone
// 1 is the first thing that needed *authorization* (is this signed-in user
// allowed to do this). Always calls requireAuth first — a role check
// against an anonymous request should 401, not 403, which is the wrong
// signal to send an unauthenticated caller.
export async function requireRole(req: NextRequest, ...allowed: Role[]): Promise<Session> {
  const session = await requireAuth(req);
  const hasRole = session.user.roles.some((r) => allowed.includes(r));
  if (!hasRole) throw new HttpError(403, "You don't have permission to do that");
  return session;
}

export function setSessionCookie(res: NextResponse, sessionId: string): void {
  res.cookies.set(COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60, // NextResponse cookies use seconds, not ms (unlike Express's res.cookie)
    path: "/",
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.delete(COOKIE_NAME);
}
