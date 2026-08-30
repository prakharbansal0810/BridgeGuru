import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getWeaknessProfile } from "@/lib/server/improve/weaknessProfile";

// GET /api/improve — the learner's weakness profile: every card-play
// mistake theme aggregated across their completed placement deals, plus
// their bidding review rate by concept, plus where to work next. A build
// may run a bounded number of double-dummy solves for deals not analysed
// yet (see weaknessProfile.ts) — rate-limited per learner.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getWeaknessProfile(session.user.id));
});
