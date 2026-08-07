import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getUserWithRoles, updateProfile } from "@/lib/server/identity/service";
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
