import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { clearSessionCookie, requireAuth } from "@/lib/server/session";
import { deleteUser, getUserWithRoles, updateProfile } from "@/lib/server/identity/service";
import { updateProfileSchema } from "@/lib/server/identity/validation";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const user = await getUserWithRoles(session.user.id);
  return NextResponse.json({ user });
});

// PATCH /api/auth/me — self-service profile edit. Changing email/phone
// re-opens verification on that channel; see updateProfile's own doc
// comment for why that's not optional.
export const PATCH = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const input = updateProfileSchema.parse(await req.json());
  const user = await updateProfile(session.user.id, input);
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
