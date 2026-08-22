import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getDealAnalysis } from "@/lib/server/learnerQuiz/service";

// GET /api/learner-quiz/analysis — the learner's most recent completed
// assessment's trick-by-trick double-dummy analysis. Computed on first
// request (a real, multi-second solve) and cached from then on — see
// getDealAnalysis's own comment. 409s if the current assessment isn't
// finished yet (there's nothing to analyze mid-play), 404s if there's no
// assessment at all.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getDealAnalysis(session.user.id));
});
