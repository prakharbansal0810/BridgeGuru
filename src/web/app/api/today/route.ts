import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getDailyLoop } from "@/lib/server/habit/dailyLoop";

// GET /api/today — the daily habit loop: today's deal / curriculum / rush
// status, the loop streak, and this week's ladder standing.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getDailyLoop(session.user.id));
});
