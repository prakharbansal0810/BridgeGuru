import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listDefenceDeals, startDefenceDeal } from "@/lib/server/defence/defenceTrainer";

const startSchema = z.object({ dealVersionId: z.string().min(1).max(120) });

// GET /api/defence — the defence ladder (deals ordered by rung, with this
// learner's best result on each). No hidden hands.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await listDefenceDeals(session.user.id));
});

// POST /api/defence — start a fresh attempt at one defence deal. The bots
// play the other three seats up to West's first turn; the returned
// attemptId is used with /api/defence/{id}/play.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { dealVersionId } = startSchema.parse(await req.json());
  return NextResponse.json(await startDefenceDeal(session.user.id, dealVersionId));
});
