import { NextRequest, NextResponse } from "next/server";
import { loginCodeSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIpLimiter, rateLimitResponse, verifyLimiter } from "@/lib/server/rateLimit";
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

  const input = loginCodeSchema.parse(await req.json());
  const user = await verifyLoginCode(input.identifier, input.code);
  const session = await issueSession(user.id);
  const res = NextResponse.json({ user });
  setSessionCookie(res, session.id);
  return res;
});
