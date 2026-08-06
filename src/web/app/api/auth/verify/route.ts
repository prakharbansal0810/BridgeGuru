import { NextRequest, NextResponse } from "next/server";
import { verifySchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, rateLimitResponse, verifyLimiter } from "@/lib/server/rateLimit";
import { consumeVerificationToken } from "@/lib/server/identity/verification";

// No requireAuth — the token itself is the proof of identity here (the
// same reasoning as a password-reset link), and the person opening the
// verification link may not have an active session on the device they're
// using (e.g. verifying email from a link opened on their phone).
export const GET = withRoute(async (req: NextRequest) => {
  const limit = verifyLimiter.check(clientIp(req));
  if (!limit.allowed)
    return rateLimitResponse("too many verification attempts from this network", limit.retryAfterSeconds);

  const input = verifySchema.parse({ token: req.nextUrl.searchParams.get("token") });
  const result = await consumeVerificationToken(input.token);
  return NextResponse.json({ verified: result.channel });
});
