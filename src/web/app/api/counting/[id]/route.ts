import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getCountingSession } from "@/lib/server/counting/countingTrainer";

// GET /api/counting/:id — resume a drill mid-session.
export const GET = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "learner");
  const { id } = await ctx.params;
  return NextResponse.json(await getCountingSession(session.user.id, id));
});
