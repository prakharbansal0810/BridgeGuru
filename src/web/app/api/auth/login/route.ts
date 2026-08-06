import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIdentifierLimiter, loginIpLimiter, rateLimitResponse } from "@/lib/server/rateLimit";
import { issueSession, login } from "@/lib/server/identity/service";
import { setSessionCookie } from "@/lib/server/session";

export const POST = withRoute(async (req: NextRequest) => {
  const ip = clientIp(req);
  const ipLimit = loginIpLimiter.check(ip);
  if (!ipLimit.allowed) return rateLimitResponse("too many attempts from this network", ipLimit.retryAfterSeconds);

  const body = await req.json();
  const identifierKey = typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : "unknown";
  const idLimit = loginIdentifierLimiter.check(identifierKey);
  if (!idLimit.allowed) return rateLimitResponse("too many attempts on this account", idLimit.retryAfterSeconds);

  const input = loginSchema.parse(body);
  const user = await login(input);
  const session = await issueSession(user.id);
  const res = NextResponse.json({ user });
  setSessionCookie(res, session.id);
  return res;
});
