import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listLearnerLessonAssignments } from "@/lib/server/content/lessonAssignments";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json({ assignments: await listLearnerLessonAssignments(session.user.id) });
});
