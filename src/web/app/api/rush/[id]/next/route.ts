import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { nextRushDeal } from "@/lib/server/rush/rushMode";

// POST /api/rush/:id/next — start the next deal-drill once the current one's
// review has been seen. 409s if a deal is still on the table.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await nextRushDeal(session.user.id, (await ctx.params).id));
});
