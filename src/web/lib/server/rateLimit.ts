import "server-only";
import { NextRequest, NextResponse } from "next/server";

// Stage B port of src/backend's middleware/rateLimit.ts. express-rate-limit
// is Express-specific, so this is a small hand-rolled fixed-window limiter
// with the same shape (per-key counter, resettable, 429 + Retry-After-style
// body) rather than a new dependency for four call sites.
//
// Numbers follow Volume 2 §8.2's login policy (kept even though Volume 2
// itself isn't binding here — see ADR-001 — because the reasoning is
// independent of product shape): a login endpoint is the one place brute
// force actually pays off for an attacker, so it gets two limiters stacked
// — by IP (stops one machine hammering many accounts, or one account fast)
// and by the identifier being attempted (stops a distributed attack aimed
// at one specific account, which the IP limiter alone misses).
class RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private windowMs: number,
    private limit: number
  ) {}

  check(key: string): { allowed: boolean; retryAfterSeconds: number } {
    // Pilot kill switch. Checked here, in the shared class, so one variable
    // covers every limiter below rather than needing a per-limiter exemption
    // (there are two dozen, and a new one is added most weeks — an
    // opt-in list would silently miss them).
    //
    // Set during the closed pilot so invited testers never hit a wall:
    // signups are capped at 10/hour PER IP and logins at 5/minute PER IP, so
    // a group behind one office NAT trips them almost immediately.
    //
    // Compared against the exact string, the same asymmetry as PAYMENTS_MODE:
    // an unrecognised value leaves protection ON. These are the brute-force
    // and signup-spam defences on a publicly reachable site, so a typo in a
    // production manifest must be inert rather than silently disabling them.
    //
    // DELETE THE ENV VAR TO RESTORE. Read at call time, not module load, so
    // it is also togglable in tests.
    if (process.env.RATE_LIMITS_DISABLED === "true") {
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > this.limit) {
      return { allowed: false, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  /** Test-only: clears one key's counter so test files don't bleed rate-limit state into each other. */
  resetKey(key: string): void {
    this.buckets.delete(key);
  }
}

// The IP-keyed limits below are deliberately loose. A pilot cohort behind one
// office NAT shares a single bucket, which is what RATE_LIMITS_DISABLED was
// introduced to work around (ADR-004) — and disabling every limiter to solve a
// shared-IP problem traded a real defence for a convenience. These are sized so
// a group can sign up and sign in together without tripping anything, and the
// per-account defences below (which a shared IP does not affect) are what
// actually bound an attack.
export const loginIpLimiter = new RateLimiter(60 * 1000, 40); // 1 minute, 40 attempts per network
export const signupIpLimiter = new RateLimiter(60 * 60 * 1000, 60); // 1 hour, 60 signups per network
export const verifyLimiter = new RateLimiter(15 * 60 * 1000, 60); // 15 minutes, 60 attempts per network

// Keyed by the identifier being attempted, so one shared NAT cannot exhaust it
// for everyone and a distributed attack on one account cannot escape it. This
// is the limiter that does the security work on /login, /request-code and
// /password/forgot.
export const loginIdentifierLimiter = new RateLimiter(60 * 60 * 1000, 10); // 1 hour, 10 attempts per account

// Keyed by identifier. The code-consuming endpoints (/login/verify-code,
// /password/reset) previously had only IP-keyed limiters, which made the IP
// bucket the sole bound on guessing a 6-digit code for a known account —
// escapable by distributing across IPs, and loosened further by the NAT relief
// above. 10 attempts per 15 minutes against a 1,000,000 code space, with codes
// expiring in 10-15 minutes, keeps a targeted guess to ~1e-5 per code.
export const verifyIdentifierLimiter = new RateLimiter(15 * 60 * 1000, 10); // 15 minutes, 10 code attempts per account
// Keyed by userId (this endpoint requires auth), not IP — the thing worth
// throttling is one account re-triggering email/SMS sends, not a shared
// network. Tighter than verifyLimiter since each hit sends real mail/SMS.
export const resendVerificationLimiter = new RateLimiter(10 * 60 * 1000, 3); // 10 minutes, 3 attempts
export const placementDealLimiter = new RateLimiter(60 * 60 * 1000, 10); // 1 hour, 10 fresh deal attempts per learner
// Keyed by userId. Each COMPLETED retry runs a full double-dummy solve
// (seconds of CPU — see analysis.ts), so this is bounded, but generous
// enough to iterate on one hand several times in the Decision Lab.
export const placementRetryLimiter = new RateLimiter(60 * 60 * 1000, 40); // 1 hour, 40 retry submissions per learner
// Keyed by userId. Building the improvement profile analyses a bounded
// number of not-yet-cached completed placement deals (each a full
// double-dummy solve — see analysis.ts), so it is throttled but generous
// enough to refresh the page a few times.
export const weaknessProfileLimiter = new RateLimiter(60 * 60 * 1000, 30); // 1 hour, 30 profile builds per learner
// Keyed by userId. Each completed defence deal runs one double-dummy
// post-mortem over the two defenders' seats.
export const defenceTrainerLimiter = new RateLimiter(60 * 60 * 1000, 60); // 1 hour, 60 defence submissions per learner
// Keyed by userId. Starting a session double-dummy-plays a whole deal; answers are cheap.
export const countingTrainerLimiter = new RateLimiter(60 * 60 * 1000, 120); // 1 hour, 120 counting actions per learner
// Keyed by instructorId. Cockpit views build each student's weakness profile;
// sending a drill runs the generator.
export const instructorCockpitLimiter = new RateLimiter(60 * 60 * 1000, 120); // 1 hour, 120 cockpit actions per instructor
// Keyed by userId. Analysing a pasted hand double-dummy-solves the play.
export const analyseHandLimiter = new RateLimiter(60 * 60 * 1000, 40); // 1 hour, 40 analyses per user
// Keyed by userId. The deal-of-the-day player.
export const dailyDealLimiter = new RateLimiter(60 * 60 * 1000, 200); // 1 hour, 200 daily-deal actions per user
// Keyed by client IP. The logged-out "try the daily deal" surface.
export const dailyGuestLimiter = new RateLimiter(60 * 60 * 1000, 120); // 1 hour, 120 guest daily-deal actions per IP
// Keyed by userId. Partnership invites/responses and system-card edits.
export const partnershipLimiter = new RateLimiter(60 * 60 * 1000, 100); // 1 hour, 100 partnership actions per user
// Keyed by userId. The curriculum spine + spaced-repetition review queue.
export const curriculumLimiter = new RateLimiter(60 * 60 * 1000, 300); // 1 hour, 300 review actions per user
// Keyed by userId. The 3-minute rush modes — answers fire fast, so this is loose.
export const rushLimiter = new RateLimiter(60 * 60 * 1000, 600); // 1 hour, 600 rush actions per user
// Keyed by userId. Creating shareable puzzles (each solves the deal double-dummy).
export const puzzleCreateLimiter = new RateLimiter(60 * 60 * 1000, 60); // 1 hour, 60 puzzles per creator
// Keyed by client IP. The public puzzle solve endpoint (no login).
export const puzzleSolveLimiter = new RateLimiter(60 * 60 * 1000, 300); // 1 hour, 300 solves per IP
// Keyed by userId. The "your day" hub + ladder (read-heavy, cheap).
export const dailyLoopLimiter = new RateLimiter(60 * 60 * 1000, 240); // 1 hour, 240 hub reads per user
// Keyed by userId. Async partnership practice (generates + double-dummy-solves a deal).
export const partnershipPracticeLimiter = new RateLimiter(60 * 60 * 1000, 200); // 1 hour, 200 actions per user
// Keyed by userId. Reading + (instructor) writing class notes for an occurrence.
export const classNotesLimiter = new RateLimiter(60 * 60 * 1000, 240); // 1 hour, 240 actions per user
// Keyed by userId. Building an instructor synthetic-deal play-through (a full
// double-dummy solve plus a 52-card optimal play-out — genuinely CPU-heavy).
export const dealPlayLimiter = new RateLimiter(60 * 60 * 1000, 40); // 1 hour, 40 builds per instructor

// Keyed by userId. LLM content polish (ADR-020) — a real paid model call per
// hit, so tighter than the deal builder.
export const aiPolishLimiter = new RateLimiter(60 * 60 * 1000, 20); // 1 hour, 20 polish calls per instructor

/**
 * Best-effort client IP for rate-limit keying. Route Handlers (unlike
 * Express, which had direct socket access) only see what's on the request
 * — `x-forwarded-for`, set by any real reverse proxy in front of this app
 * (see the Deploy section: nginx/Caddy in production). With no proxy in
 * front (bare `next start`, or a container exposed directly with nothing
 * reverse-proxying it), there's no header to read and every caller shares
 * one "direct" bucket — strictly safer than no limiting at all, but not
 * per-client. A real deployment always has a reverse proxy in front for
 * TLS anyway, so this degrades exactly in the case that shouldn't occur in
 * production.
 */
export function clientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return "direct";
}

export function rateLimitResponse(scopeLabel: string, retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: `Too many attempts (${scopeLabel}). Please wait before trying again.`, retryAfterSeconds },
    { status: 429 }
  );
}
