import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { clearSessionCookie, requireAuth } from "@/lib/server/session";
import { deleteUser, getUserWithRoles } from "@/lib/server/identity/service";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const user = await getUserWithRoles(session.user.id);
  return NextResponse.json({ user });
});

// DELETE /api/auth/me — self-service account deletion. See deleteUser's own
// doc comment for the one thing it refuses (a guardian with children still
// linked — 409, not silently orphaning them). The session cookie this
// request itself carried is now for a user that no longer exists, so it's
// cleared here too rather than left for the client to separately log out.
export const DELETE = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  await deleteUser(session.user.id);
  const res = new NextResponse(null, { status: 204 });
  clearSessionCookie(res);
  return res;
});
