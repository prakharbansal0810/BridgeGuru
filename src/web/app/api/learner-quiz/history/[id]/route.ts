import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getAssessmentResult } from "@/lib/server/learnerQuiz/service";

// GET /api/learner-quiz/history/:id — one specific past (completed)
// assessment's result state, for revisiting it without retaking the
// assessment. Same PlacementState shape as /learner-quiz/deal; 404s if
// the id doesn't belong to this learner or doesn't exist.
export const GET = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "learner");
  const { id } = await ctx.params;
  return NextResponse.json(await getAssessmentResult(session.user.id, id));
});
