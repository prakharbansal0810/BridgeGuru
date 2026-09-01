import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getCurriculum } from "@/lib/server/curriculum/spacedRepetition";

// GET /api/curriculum — the principle spine grouped by stage, with this
// learner's spaced-repetition status on each and the review summary.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getCurriculum(session.user.id));
});
