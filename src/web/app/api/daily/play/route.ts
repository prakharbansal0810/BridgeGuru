import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { playDaily } from "@/lib/server/daily/dailyDeal";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  hand: z.enum(["N", "S"]),
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/daily/play — play a card from South or dummy; bots play E/W on.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const { hand, card } = bodySchema.parse(await req.json());
  return NextResponse.json(await playDaily(session.user.id, hand, { ...card, rank: card.rank as Rank } as Card));
});
