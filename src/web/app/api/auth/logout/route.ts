import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { clearSessionCookie, requireAuth } from "@/lib/server/session";
import { revokeSession } from "@/lib/server/identity/service";

export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  await revokeSession(session.sessionId);
  const res = new NextResponse(null, { status: 204 });
  clearSessionCookie(res);
  return res;
});
