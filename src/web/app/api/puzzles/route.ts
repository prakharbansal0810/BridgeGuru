import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { createPuzzle, listMyPuzzles } from "@/lib/server/puzzle/puzzleService";

// GET /api/puzzles — the puzzles I've made, plus any an instructor assigned to me.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner", "instructor");
  return NextResponse.json(await listMyPuzzles(session.user.id));
});

const cardSchema = z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) });
const bodySchema = z.object({
  title: z.string().max(120),
  source: z.enum(["analyse", "rush", "defence", "custom"]),
  seat: z.enum(["N", "E", "S", "W"]),
  dealData: z.record(z.string(), z.unknown()),
  playLog: z.array(z.object({ seat: z.enum(["N", "E", "S", "W"]), card: cardSchema })).max(52),
  assignToLearnerId: z.string().min(1).max(60).optional(),
});

// POST /api/puzzles — turn a position into a shareable puzzle link, optionally
// assigned to one of the instructor's students.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner", "instructor");
  const body = bodySchema.parse(await req.json());
  const isInstructor = session.user.roles.includes("instructor");
  return NextResponse.json({ puzzle: await createPuzzle(session.user.id, body, { isInstructor }) });
});
