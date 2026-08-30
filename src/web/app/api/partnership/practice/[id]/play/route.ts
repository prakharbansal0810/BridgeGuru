import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { playPractice } from "@/lib/server/partnership/partnershipPractice";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  hand: z.enum(["declarer", "dummy"]),
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/partnership/practice/:id/play — play one card in your own run.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireAuth(req);
  const { hand, card } = bodySchema.parse(await req.json());
  return NextResponse.json({
    practice: await playPractice(session.user.id, (await ctx.params).id, hand, { ...card, rank: card.rank as Rank } as Card),
  });
});
