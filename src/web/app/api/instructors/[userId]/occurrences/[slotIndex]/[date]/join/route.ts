import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { resolveJoinAccess } from "@/lib/server/video/roomAccess";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const joinParamsSchema = z.object({
  slotIndex: z.coerce.number().int().nonnegative(),
  date: z.string().regex(ISO_DATE),
});

// GET /api/instructors/:userId/occurrences/:slotIndex/:date/join — the
// single endpoint the "Join class" button calls. Returns the Jitsi room to
// embed only if the caller is genuinely part of this class — see
// roomAccess.ts for the full reasoning.
export const GET = withRoute<{ userId: string; slotIndex: string; date: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  const { userId, slotIndex, date } = await ctx.params;
  const parsed = joinParamsSchema.parse({ slotIndex, date });
  const access = await resolveJoinAccess(session.user.id, session.user.displayName, userId, parsed.slotIndex, parsed.date);
  return NextResponse.json(access);
});
