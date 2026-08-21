import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { playPlacementCard } from "@/lib/server/learnerQuiz/service";
import type { Rank } from "@/lib/server/bridge/types";

const schema = z.object({ assessmentId: z.string().uuid(), hand: z.enum(["declarer", "dummy"]), card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }) });
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const input = schema.parse(await req.json());
  return NextResponse.json(await playPlacementCard(session.user.id, input.assessmentId, input.hand, { ...input.card, rank: input.card.rank as Rank }));
});
