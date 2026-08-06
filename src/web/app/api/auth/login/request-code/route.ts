import { NextRequest, NextResponse } from "next/server";
import { identifierSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIdentifierLimiter, loginIpLimiter, rateLimitResponse } from "@/lib/server/rateLimit";
import { requestLoginCode } from "@/lib/server/identity/authCode";

// POST /api/auth/login/request-code — "sign in with a one-time code"
// instead of a password. Always 204, regardless of whether the identifier
// matched an account — see authCode.ts's file header for why this stays
// enumeration-safe even though plain login was deliberately made not to be.
export const POST = withRoute(async (req: NextRequest) => {
  const ip = clientIp(req);
  const ipLimit = loginIpLimiter.check(ip);
  if (!ipLimit.allowed) return rateLimitResponse("too many attempts from this network", ipLimit.retryAfterSeconds);

  const body = await req.json();
  const identifierKey = typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : "unknown";
  const idLimit = loginIdentifierLimiter.check(identifierKey);
  if (!idLimit.allowed) return rateLimitResponse("too many attempts on this account", idLimit.retryAfterSeconds);

  const input = identifierSchema.parse(body);
  await requestLoginCode(input.identifier);
  return new NextResponse(null, { status: 204 });
});
