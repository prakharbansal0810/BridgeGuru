import { NextRequest, NextResponse } from "next/server";
import { adultSignupSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, rateLimitResponse, signupIpLimiter } from "@/lib/server/rateLimit";
import { issueSession, signupAdult } from "@/lib/server/identity/service";
import { setSessionCookie } from "@/lib/server/session";

export const POST = withRoute(async (req: NextRequest) => {
  const limit = signupIpLimiter.check(clientIp(req));
  if (!limit.allowed) return rateLimitResponse("too many accounts created from this network", limit.retryAfterSeconds);

  const input = adultSignupSchema.parse(await req.json());
  const user = await signupAdult(input);
  const session = await issueSession(user.id);
  const res = NextResponse.json({ user }, { status: 201 });
  setSessionCookie(res, session.id);
  return res;
});
