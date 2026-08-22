import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getDealAnalysis } from "@/lib/server/learnerQuiz/service";

// GET /api/learner-quiz/history/:id/analysis — the trick-by-trick
// double-dummy analysis for one specific past assessment (see
// /learner-quiz/analysis for the "current attempt" equivalent).
export const GET = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "learner");
  const { id } = await ctx.params;
  return NextResponse.json(await getDealAnalysis(session.user.id, id));
});
