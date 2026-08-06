import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getUserWithRoles } from "@/lib/server/identity/service";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const user = await getUserWithRoles(session.user.id);
  return NextResponse.json({ user });
});
