import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getMyPartnership } from "@/lib/server/partnership/partnershipService";

// GET /api/partnership — my current partnership (pending or active), or null.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json({ partnership: await getMyPartnership(session.user.id) });
});
