import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { clientIp, loginIdentifierLimiter, loginIpLimiter, rateLimitResponse } from "@/lib/server/rateLimit";
import { isSeededLoginIdentifier, issueSession, login } from "@/lib/server/identity/service";
import { setSessionCookie } from "@/lib/server/session";

export const POST = withRoute(async (req: NextRequest) => {
  // The per-IP limiter used to stand in front of the body parse; the
  // seeded-account exemption below needs the identifier first, so bound
  // the body here instead (App Router handlers have no built-in cap and a
  // login payload is a few hundred bytes).
  if (Number(req.headers.get("content-length") ?? "0") > 2048) {
    return NextResponse.json({ error: "Request body too large" }, { status: 413 });
  }

  const body = await req.json();
  const identifierRaw = typeof body?.identifier === "string" ? body.identifier.trim() : "";
  const identifierKey = identifierRaw.toLowerCase() || "unknown";

  // Seeded/demo accounts (isDemo) are shared pilot logins — exempt from
  // login throttling (see isSeededLoginIdentifier / ADR-004). Every real
  // account is limited exactly as before: 5/min per IP, 10/hour per
  // identifier.
  if (!(await isSeededLoginIdentifier(identifierRaw))) {
    const ipLimit = loginIpLimiter.check(clientIp(req));
    if (!ipLimit.allowed) return rateLimitResponse("too many attempts from this network", ipLimit.retryAfterSeconds);
    const idLimit = loginIdentifierLimiter.check(identifierKey);
    if (!idLimit.allowed) return rateLimitResponse("too many attempts on this account", idLimit.retryAfterSeconds);
  }

  const input = loginSchema.parse(body);
  const user = await login(input);
  const session = await issueSession(user.id);
  const res = NextResponse.json({ user });
  setSessionCookie(res, session.id);
  return res;
});
