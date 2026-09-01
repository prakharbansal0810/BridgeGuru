import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { getPublicPuzzle } from "@/lib/server/puzzle/puzzleService";

// GET /api/puzzles/:slug — the public puzzle position (no login, no answer).
export const GET = withRoute<{ slug: string }>(async (_req, ctx) => {
  return NextResponse.json(await getPublicPuzzle((await ctx.params).slug));
});
