import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { changePassword } from "@/lib/server/identity/service";
import { changePasswordSchema } from "@/lib/server/identity/validation";

// POST /api/auth/password/change — signed-in self-service change, distinct
// from /password/reset's OTP flow (that one is for someone who can't sign
// in at all). Requires the current password.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const { currentPassword, newPassword } = changePasswordSchema.parse(await req.json());
  await changePassword(session.user.id, currentPassword, newPassword);
  return new NextResponse(null, { status: 204 });
});
