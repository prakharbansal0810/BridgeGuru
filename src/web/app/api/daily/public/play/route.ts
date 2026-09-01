import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { clientIp } from "@/lib/server/rateLimit";
import { playGuestDaily } from "@/lib/server/daily/dailyDeal";
import type { Card, Rank, Seat } from "@/lib/server/bridge/types";

const cardSchema = z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) });
const bodySchema = z.object({
  playLog: z.array(z.object({ seat: z.enum(["N", "E", "S", "W"]), card: cardSchema })).max(52),
  hand: z.enum(["N", "S"]),
  card: cardSchema,
});

// POST /api/daily/public/play — stateless guest move (client holds the play log).
export const POST = withRoute(async (req: NextRequest) => {
  const b = bodySchema.parse(await req.json());
  const playLog = b.playLog.map((p) => ({ seat: p.seat as Seat, card: { ...p.card, rank: p.card.rank as Rank } as Card }));
  return NextResponse.json(await playGuestDaily(clientIp(req), playLog, b.hand, { ...b.card, rank: b.card.rank as Rank } as Card));
});
