import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { resumePlacementFromTrick } from "@/lib/server/learnerQuiz/service";
import type { Rank } from "@/lib/server/bridge/types";

// POST /api/learner-quiz/retry — the Decision Lab's "Rewind & Retry".
// Rewinds a COMPLETED placement deal to the start of `fromTrick` and replays
// the learner's North/South cards (`moves`, in play order) from there, with
// the deterministic defenders auto-responding. Stateless: the client
// re-posts the growing `moves` list each turn. When the branch finishes the
// hand the response carries a fresh double-dummy score for the new line and
// the original line's score to compare against.
const cardSchema = z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) });
const schema = z.object({
  assessmentId: z.string().uuid(),
  fromTrick: z.number().int().min(1).max(13),
  moves: z.array(z.object({ hand: z.enum(["declarer", "dummy"]), card: cardSchema })).max(26),
});

export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const input = schema.parse(await req.json());
  const moves = input.moves.map((move) => ({ hand: move.hand, card: { ...move.card, rank: move.card.rank as Rank } }));
  return NextResponse.json(await resumePlacementFromTrick(session.user.id, input.assessmentId, input.fromTrick, moves));
});
