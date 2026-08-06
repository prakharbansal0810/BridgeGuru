import { Request } from "express";
import rateLimit from "express-rate-limit";

// Numbers follow Volume 2 §8.2's login policy (kept even though Volume 2
// itself isn't binding here — see ADR-001 — because the reasoning is
// independent of product shape): a login endpoint is the one place brute
// force actually pays off for an attacker, so it gets two limiters stacked:
//   - by IP: stops one machine hammering many accounts, or one account fast.
//   - by the identifier being attempted: stops a distributed attack (many
//     IPs) aimed at one specific account, which the IP limiter alone misses.
// Both return 429 with a Retry-After header and a plain-language body — the
// client (or a human reading the network tab) is told exactly what
// happened and when they can try again, not left guessing at a bare 429.

function tooManyRequestsHandler(scopeLabel: string) {
  return (req: Request, res: import("express").Response) => {
    const retryAfterSeconds = Math.ceil(
      (res.getHeader("RateLimit-Reset") ? Number(res.getHeader("RateLimit-Reset")) : 60)
    );
    res.status(429).json({
      error: `Too many attempts (${scopeLabel}). Please wait before trying again.`,
      retryAfterSeconds,
    });
  };
}

export const loginIpLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 5,
  standardHeaders: true, // RateLimit-* response headers, so a client can self-throttle
  legacyHeaders: false,
  handler: tooManyRequestsHandler("too many attempts from this network"),
});

export const loginIdentifierLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // Keyed by the account being attempted (email/phone/username), not the
  // caller's IP — this is what stops a distributed attempt against one
  // victim account from many different IPs, which an IP-only limiter can't see.
  keyGenerator: (req: Request) => {
    const identifier = (req.body as { identifier?: string } | undefined)?.identifier;
    return typeof identifier === "string" ? identifier.trim().toLowerCase() : "unknown";
  },
  handler: tooManyRequestsHandler("too many attempts on this account"),
});

// Signup abuse (mass account creation) is a lower-stakes, higher-volume
// problem than login brute force, so one IP-scoped limiter is proportionate.
export const signupIpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler("too many accounts created from this network"),
});

// The phone OTP is only 6 digits (1,000,000 possibilities) — small enough
// that "just make the token long" (email's approach) isn't available.
// What actually makes it safe is this limiter combined with the 10-minute
// expiry in verification.ts: 20 guesses per 15 minutes per IP means an
// attacker gets a vanishingly small fraction of the code space before the
// real code expires and a new one would have to be requested.
export const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler("too many verification attempts from this network"),
});
