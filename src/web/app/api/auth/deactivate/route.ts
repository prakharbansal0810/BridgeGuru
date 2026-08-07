import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { clearSessionCookie, requireAuth } from "@/lib/server/session";
import { deactivateUser } from "@/lib/server/identity/service";

// POST /api/auth/deactivate — self-service soft delete (replaces the old
// DELETE /api/auth/me hard-delete flow). See deactivateUser's own doc
// comment for what this does and doesn't do — the profile/bookings/
// payments/messages all stay in the database; only future logins are
// blocked, and every existing session (including this request's own) is
// revoked immediately. The cookie is cleared client-side here too, since
// the session it names is already gone server-side.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  await deactivateUser(session.user.id);
  const res = new NextResponse(null, { status: 204 });
  clearSessionCookie(res);
  return res;
});
