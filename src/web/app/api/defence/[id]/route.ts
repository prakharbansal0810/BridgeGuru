import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getDefenceAttempt } from "@/lib/server/defence/defenceTrainer";

// GET /api/defence/:id — the current state of one defence attempt, so a
// reload mid-deal resumes where the learner left off.
export const GET = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "learner");
  const { id } = await ctx.params;
  return NextResponse.json(await getDefenceAttempt(session.user.id, id));
});
