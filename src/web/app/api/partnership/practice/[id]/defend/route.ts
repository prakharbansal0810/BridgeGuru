import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { playCoopDefence } from "@/lib/server/partnership/partnershipPractice";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/partnership/practice/:id/defend — play one card from your
// defender's seat in a co-op defence deal; the bot then plays N/S until it's
// a defender's turn again.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireAuth(req);
  const { card } = bodySchema.parse(await req.json());
  return NextResponse.json({
    practice: await playCoopDefence(session.user.id, (await ctx.params).id, { ...card, rank: card.rank as Rank } as Card),
  });
});
