import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listInstructorLessonAssignments } from "@/lib/server/content/lessonAssignments";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json({ assignments: await listInstructorLessonAssignments(session.user.id) });
});
