import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getDailyResult } from "@/lib/server/daily/dailyDeal";

// GET /api/daily/result — the finished result: tricks vs par, percentile,
// streak, and a share card.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json(await getDailyResult(session.user.id));
});
