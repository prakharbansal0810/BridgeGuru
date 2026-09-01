import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getDaily, startDaily } from "@/lib/server/daily/dailyDeal";

// GET /api/daily — today's deal, the player's attempt state, streak, player count.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json(await getDaily(session.user.id));
});

// POST /api/daily — start (or resume) today's deal.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json(await startDaily(session.user.id));
});
