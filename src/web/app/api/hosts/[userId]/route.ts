import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { getHost } from "@/lib/server/marketplace/hostService";

// GET /api/hosts/:userId — public single-profile lookup, no auth required.
export const GET = withRoute<{ userId: string }>(async (_req, ctx) => {
  const { userId } = await ctx.params;
  const host = await getHost(userId);
  return NextResponse.json({ host });
});
