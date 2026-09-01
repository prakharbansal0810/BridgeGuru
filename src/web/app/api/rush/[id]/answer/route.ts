import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { answerRush } from "@/lib/server/rush/rushMode";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/rush/:id/answer — play one card; grades it, ramps difficulty,
// serves the next position or finishes if time is up.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "learner");
  const { card } = bodySchema.parse(await req.json());
  return NextResponse.json(
    await answerRush(session.user.id, (await ctx.params).id, { ...card, rank: card.rank as Rank } as Card),
  );
});
