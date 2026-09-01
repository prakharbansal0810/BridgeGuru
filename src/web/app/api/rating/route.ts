import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getSkillRating } from "@/lib/server/improve/skillRating";

// GET /api/rating — the learner's skill index + transparent pillar breakdown.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getSkillRating(session.user.id));
});
