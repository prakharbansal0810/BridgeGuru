import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { playDefenceCard } from "@/lib/server/defence/defenceTrainer";
import type { Card } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/defence/:id/play — play West's next card. The bots then play
// on to West's following turn (or the end of the hand, where the defence
// is scored against double-dummy).
export const POST = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "learner");
  const { id } = await ctx.params;
  const { card } = bodySchema.parse(await req.json());
  return NextResponse.json(await playDefenceCard(session.user.id, id, card as Card));
});
