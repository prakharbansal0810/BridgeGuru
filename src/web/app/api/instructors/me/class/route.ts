import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getClassDashboard } from "@/lib/server/classroom/classDashboard";

// GET /api/instructors/me/class — at-a-glance roster: curriculum progress,
// rush best, drills and last activity per active student.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getClassDashboard(session.user.id));
});
