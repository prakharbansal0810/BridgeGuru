import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { createGeneratedPuzzle } from "@/lib/server/puzzle/puzzleService";

const bodySchema = z.object({ mode: z.enum(["declarer", "defence"]) });

// POST /api/puzzles/generate — build a fresh rated position and save it as a
// shareable puzzle in one step.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner", "instructor");
  const { mode } = bodySchema.parse(await req.json());
  return NextResponse.json({ puzzle: await createGeneratedPuzzle(session.user.id, mode) });
});
