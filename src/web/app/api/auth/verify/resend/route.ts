import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { resendVerificationLimiter, rateLimitResponse } from "@/lib/server/rateLimit";
import { requireAuth } from "@/lib/server/session";
import { resendVerification } from "@/lib/server/identity/service";

// POST /api/auth/verify/resend — re-issues a fresh token for whichever
// channel(s) the signed-in user hasn't verified yet. Requires auth (unlike
// GET /auth/verify, which is the token itself proving identity) because
// there's no token to prove anything here — only "I'm signed in as this
// account and want another copy sent". Rate-limited per user, not per IP —
// see resendVerificationLimiter's own comment.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);

  const limit = resendVerificationLimiter.check(session.user.id);
  if (!limit.allowed) return rateLimitResponse("too many resend requests", limit.retryAfterSeconds);

  const result = await resendVerification(session.user.id);
  return NextResponse.json(result);
});
