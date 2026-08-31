import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getDailyAnalysis } from "@/lib/server/daily/dailyDeal";

// GET /api/daily/analysis — "Walk through this deal": the finished daily hand,
// all four hands, and the double-dummy grade of every N/S decision.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json(await getDailyAnalysis(session.user.id));
});
