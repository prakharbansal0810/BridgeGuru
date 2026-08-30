import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { startCoopDeclarer } from "@/lib/server/partnership/partnershipPractice";

// POST /api/partnership/practice/coop-declarer — deal a hand for the two
// partners to declare together (you sit South, your partner North; the bot
// defends). You take turns playing your own hand.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json({ practice: await startCoopDeclarer(session.user.id) });
});
