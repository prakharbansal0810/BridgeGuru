import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getInstructorLearnerDetail } from "@/lib/server/improve/instructorCockpit";

// GET /api/instructors/me/cockpit/:learnerId — one student's weakness profile
// plus the drills this coach has sent.
export const GET = withRoute<{ learnerId: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getInstructorLearnerDetail(session.user.id, (await ctx.params).learnerId));
});
