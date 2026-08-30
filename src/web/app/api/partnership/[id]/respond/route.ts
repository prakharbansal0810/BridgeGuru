import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { respondToInvite } from "@/lib/server/partnership/partnershipService";

const bodySchema = z.object({ accept: z.boolean() });

// POST /api/partnership/:id/respond — accept or decline an invitation I received.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireAuth(req);
  const { accept } = bodySchema.parse(await req.json());
  return NextResponse.json({ partnership: await respondToInvite(session.user.id, (await ctx.params).id, accept) });
});
