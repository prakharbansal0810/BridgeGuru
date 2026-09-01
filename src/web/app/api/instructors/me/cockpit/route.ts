import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getInstructorCockpit } from "@/lib/server/improve/instructorCockpit";

// GET /api/instructors/me/cockpit — the coach's active students + drill counts.
export const GET = withRoute(async (req) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getInstructorCockpit(session.user.id));
});
