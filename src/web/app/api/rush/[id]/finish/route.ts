import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { finishRush } from "@/lib/server/rush/rushMode";

// POST /api/rush/:id/finish — end the run now (the client clock hit zero).
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await finishRush(session.user.id, (await ctx.params).id));
});
