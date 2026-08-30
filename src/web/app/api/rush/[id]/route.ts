import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getRush } from "@/lib/server/rush/rushMode";

// GET /api/rush/:id — resume / poll a rush run (clock is recomputed server-side).
export const GET = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getRush(session.user.id, (await ctx.params).id));
});
