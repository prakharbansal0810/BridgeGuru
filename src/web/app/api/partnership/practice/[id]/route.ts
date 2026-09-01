import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getPractice } from "@/lib/server/partnership/partnershipPractice";

// GET /api/partnership/practice/:id — your play state, "waiting for partner",
// or the finished comparison.
export const GET = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireAuth(req);
  return NextResponse.json({ practice: await getPractice(session.user.id, (await ctx.params).id) });
});
