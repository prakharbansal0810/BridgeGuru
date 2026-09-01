import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { endPartnership } from "@/lib/server/partnership/partnershipService";

// POST /api/partnership/:id/end — leave / dissolve the partnership.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireAuth(req);
  await endPartnership(session.user.id, (await ctx.params).id);
  return NextResponse.json({ ok: true });
});
