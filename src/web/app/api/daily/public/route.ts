import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { clientIp } from "@/lib/server/rateLimit";
import { getGuestDaily } from "@/lib/server/daily/dailyDeal";

// GET /api/daily/public — today's deal for a logged-out visitor to try.
export const GET = withRoute(async (req: NextRequest) => {
  return NextResponse.json(await getGuestDaily(clientIp(req)));
});
