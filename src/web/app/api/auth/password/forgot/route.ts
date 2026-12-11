import { NextRequest, NextResponse } from "next/server";
import { identifierSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIdentifierLimiter, loginIpLimiter, rateLimitResponse } from "@/lib/server/rateLimit";
import { requestPasswordReset } from "@/lib/server/identity/authCode";

// POST /api/auth/password/forgot — request a reset code. Replies with where
// the code went, or a plain error; see requestPasswordReset's own comment.
export const POST = withRoute(async (req: NextRequest) => {
  const ip = clientIp(req);
  const ipLimit = loginIpLimiter.check(ip);
  if (!ipLimit.allowed) return rateLimitResponse("too many attempts from this network", ipLimit.retryAfterSeconds);

  const body = await req.json();
  const identifierKey = typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : "unknown";
  const idLimit = loginIdentifierLimiter.check(identifierKey);
  if (!idLimit.allowed) return rateLimitResponse("too many attempts on this account", idLimit.retryAfterSeconds);

  const input = identifierSchema.parse(body);
  // Reply with where the code went (masked), so the screen can tell the person.
  // No account, child account, or nothing sendable: an error with a plain message.
  return NextResponse.json(await requestPasswordReset(input.identifier));
});
