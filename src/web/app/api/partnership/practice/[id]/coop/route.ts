import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { playCoopCard } from "@/lib/server/partnership/partnershipPractice";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/partnership/practice/:id/coop — play one card from your seat in
// a co-op deal (defence or declarer). The seat is implied by who you are.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireAuth(req);
  const { card } = bodySchema.parse(await req.json());
  return NextResponse.json({
    practice: await playCoopCard(session.user.id, (await ctx.params).id, { ...card, rank: card.rank as Rank } as Card),
  });
});
