import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getAssessmentOverview, startAssessment } from "@/lib/server/learnerQuiz/service";

// GET /api/learner-quiz — a static description of the adaptive deal
// assessment (no questions/answer key involved — see learnerQuiz/service.ts;
// the actual deal is procedurally generated per attempt, not a fixed bank).
// Learner-role only: this is scoped to students for now.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "learner");
  return NextResponse.json(getAssessmentOverview());
});

// POST /api/learner-quiz — starts a fresh placement attempt: builds a new
// constrained deal, auto-plays the opening lead, and persists it as the
// caller's current attempt (superseding any other in-progress one). The
// resulting level is only recorded once the deal is played to completion
// via /api/learner-quiz/play, not here.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const result = await startAssessment(session.user.id);
  return NextResponse.json(result);
});
