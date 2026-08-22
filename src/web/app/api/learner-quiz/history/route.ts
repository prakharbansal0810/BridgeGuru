import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listPastAssessments } from "@/lib/server/learnerQuiz/service";

// GET /api/learner-quiz/history — every completed assessment this learner
// has finished, most recent first (see listPastAssessments's own comment).
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json({ assessments: await listPastAssessments(session.user.id) });
});
