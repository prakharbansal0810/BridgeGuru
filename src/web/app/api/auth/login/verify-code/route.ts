import { NextRequest, NextResponse } from "next/server";
import { loginCodeSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIpLimiter, rateLimitResponse, verifyIdentifierLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { verifyLoginCode } from "@/lib/server/identity/authCode";
import { issueSession } from "@/lib/server/identity/service";
import { setSessionCookie } from "@/lib/server/session";

// POST /api/auth/login/verify-code — the second half of request-code;
// issues a normal session on success, exactly like POST /login does.
export const POST = withRoute(async (req: NextRequest) => {
  const ip = clientIp(req);
  const ipLimit = loginIpLimiter.check(ip);
  if (!ipLimit.allowed) return rateLimitResponse("too many attempts from this network", ipLimit.retryAfterSeconds);
  const codeLimit = verifyLimiter.check(ip);
  if (!codeLimit.allowed)
    return rateLimitResponse("too many verification attempts from this network", codeLimit.retryAfterSeconds);

  const body = await req.json();
  // Keyed by identifier rather than IP: this is what actually bounds guessing
  // the 6-digit code for one account. The IP limiters above are sized for a
  // pilot cohort sharing one NAT, so they cannot carry that guarantee.
  const identifierKey = (typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : "") || "unknown";
  const idLimit = verifyIdentifierLimiter.check(identifierKey);
  if (!idLimit.allowed) return rateLimitResponse("too many code attempts on this account", idLimit.retryAfterSeconds);

  const input = loginCodeSchema.parse(body);
  const user = await verifyLoginCode(input.identifier, input.code);
  const session = await issueSession(user.id);
  const res = NextResponse.json({ user });
  setSessionCookie(res, session.id);
  return res;
});
