import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { createPuzzle, listMyPuzzles } from "@/lib/server/puzzle/puzzleService";

// GET /api/puzzles — the puzzles I've created, with solve stats.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner", "instructor");
  return NextResponse.json({ puzzles: await listMyPuzzles(session.user.id) });
});

const cardSchema = z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) });
const bodySchema = z.object({
  title: z.string().max(120),
  source: z.enum(["analyse", "rush", "defence", "custom"]),
  seat: z.enum(["N", "E", "S", "W"]),
  dealData: z.record(z.string(), z.unknown()),
  playLog: z.array(z.object({ seat: z.enum(["N", "E", "S", "W"]), card: cardSchema })).max(52),
});

// POST /api/puzzles — turn a position into a shareable puzzle link.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner", "instructor");
  const body = bodySchema.parse(await req.json());
  return NextResponse.json({ puzzle: await createPuzzle(session.user.id, body) });
});
