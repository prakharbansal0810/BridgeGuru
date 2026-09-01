import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { startBothSides } from "@/lib/server/defence/defenceTrainer";

const bodySchema = z.object({ dealVersionId: z.string().min(1).max(120) });

// POST /api/defence/both-sides — after defending a `bothSides` deal, replay
// the exact same layout from declarer's chair. Stateless: the response
// carries the play log the client sends back to /both-sides/play.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { dealVersionId } = bodySchema.parse(await req.json());
  return NextResponse.json(await startBothSides(session.user.id, dealVersionId));
});
