import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute, HttpError } from "@/lib/server/http";
import { clientIp, puzzleSolveLimiter } from "@/lib/server/rateLimit";
import { solvePuzzle } from "@/lib/server/puzzle/puzzleService";
import type { Card, Rank } from "@/lib/server/bridge/types";

const bodySchema = z.object({
  card: z.object({ suit: z.enum(["S", "H", "D", "C"]), rank: z.number().int().min(2).max(14) }),
});

// POST /api/puzzles/:slug/solve — public: grade one card against the
// double-dummy answer and bump the solve counters.
export const POST = withRoute<{ slug: string }>(async (req: NextRequest, ctx) => {
  if (!puzzleSolveLimiter.check(clientIp(req)).allowed) throw new HttpError(429, "Too many attempts — slow down.");
  const { card } = bodySchema.parse(await req.json());
  return NextResponse.json(
    await solvePuzzle((await ctx.params).slug, { ...card, rank: card.rank as Rank } as Card),
  );
});
