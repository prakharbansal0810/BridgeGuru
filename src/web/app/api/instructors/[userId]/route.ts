import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { getInstructor } from "@/lib/server/marketplace/instructorService";

// GET /api/instructors/:userId — public single-profile lookup, no auth required.
export const GET = withRoute<{ userId: string }>(async (_req, ctx) => {
  const { userId } = await ctx.params;
  const instructor = await getInstructor(userId);
  return NextResponse.json({ instructor });
});
