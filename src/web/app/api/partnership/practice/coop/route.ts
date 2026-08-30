import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { startCoopDefence } from "@/lib/server/partnership/partnershipPractice";

// POST /api/partnership/practice/coop — deal a hand for both partners to
// defend together (you sit West, your partner East; the bot declares).
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json({ practice: await startCoopDefence(session.user.id) });
});
