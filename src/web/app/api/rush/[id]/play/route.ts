import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { playRushCard } from "@/lib/server/rush/rushMode";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }).nullable(),
});

// POST /api/rush/:id/play — play one card of the deal in progress (grades it,
// auto-plays the other seats up to your next turn, files the deal's review
// once it ends), or pass card: null once the per-deal timer hits zero.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "learner");
  const { card } = bodySchema.parse(await req.json());
  return NextResponse.json(
    await playRushCard(session.user.id, (await ctx.params).id, card ? ({ ...card, rank: card.rank as Rank } as Card) : null),
  );
});
