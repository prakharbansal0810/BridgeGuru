import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { playBothSides } from "@/lib/server/defence/defenceTrainer";
import type { Card, Rank } from "@/lib/server/bridge/types";

const cardSchema = z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) });
const bodySchema = z.object({
  dealVersionId: z.string().min(1).max(120),
  playLog: z.array(z.object({ seat: z.enum(["N", "E", "S", "W"]), card: cardSchema })).max(52),
  hand: z.enum(["declarer", "dummy"]),
  card: cardSchema,
});

// POST /api/defence/both-sides/play — play one card (from declarer or dummy)
// in the declarer-side replay; the server drives East/West and returns the
// new state + play log.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { dealVersionId, playLog, hand, card } = bodySchema.parse(await req.json());
  return NextResponse.json(
    await playBothSides(session.user.id, dealVersionId, playLog, hand, { ...card, rank: card.rank as Rank } as Card),
  );
});
