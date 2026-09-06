import { NextRequest, NextResponse } from "next/server";
import { resetPasswordSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIpLimiter, rateLimitResponse, verifyIdentifierLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { resetPassword } from "@/lib/server/identity/authCode";

// POST /api/auth/password/reset — consumes the code from password/forgot
// and sets a new password/PIN in one step. Also revokes every existing
// session for the account — the caller here is not necessarily signed in
// on this device, so no session cookie is touched.
export const POST = withRoute(async (req: NextRequest) => {
  const ip = clientIp(req);
  const ipLimit = loginIpLimiter.check(ip);
  if (!ipLimit.allowed) return rateLimitResponse("too many attempts from this network", ipLimit.retryAfterSeconds);
  const codeLimit = verifyLimiter.check(ip);
  if (!codeLimit.allowed)
    return rateLimitResponse("too many verification attempts from this network", codeLimit.retryAfterSeconds);

  const body = await req.json();
  // See the same guard in /login/verify-code: the per-account bound on guessing
  // a reset code, unaffected by a pilot cohort sharing one NAT.
  const identifierKey = (typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : "") || "unknown";
  const idLimit = verifyIdentifierLimiter.check(identifierKey);
  if (!idLimit.allowed) return rateLimitResponse("too many code attempts on this account", idLimit.retryAfterSeconds);

  const input = resetPasswordSchema.parse(body);
  await resetPassword(input.identifier, input.code, input.newPassword);
  return new NextResponse(null, { status: 204 });
});
