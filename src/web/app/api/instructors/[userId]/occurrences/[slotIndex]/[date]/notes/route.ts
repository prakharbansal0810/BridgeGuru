import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getClassNote, saveClassNote } from "@/lib/server/learning/classNotes";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const paramsSchema = z.object({
  slotIndex: z.coerce.number().int().nonnegative(),
  date: z.string().regex(ISO_DATE),
});

// GET /api/instructors/:userId/occurrences/:slotIndex/:date/notes — the
// notes for one class occurrence. The instructor always sees them (even a
// blank template); a learner sees them only once published.
export const GET = withRoute<{ userId: string; slotIndex: string; date: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  const { userId, slotIndex, date } = await ctx.params;
  const p = paramsSchema.parse({ slotIndex, date });
  return NextResponse.json(await getClassNote(session.user.id, userId, p.slotIndex, p.date));
});

const bodySchema = z.object({
  summary: z.string().max(4000).optional(),
  discussionPoints: z.string().max(20000).optional(),
  learnings: z.string().max(20000).optional(),
  actionItems: z.array(z.object({ text: z.string().max(500) })).max(50).optional(),
  published: z.boolean().optional(),
});

// PUT /api/instructors/:userId/occurrences/:slotIndex/:date/notes —
// instructor writes / publishes the notes.
export const PUT = withRoute<{ userId: string; slotIndex: string; date: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  const { userId, slotIndex, date } = await ctx.params;
  const p = paramsSchema.parse({ slotIndex, date });
  const body = bodySchema.parse(await req.json());
  if (session.user.id !== userId) {
    return NextResponse.json({ error: "Only the instructor can write class notes" }, { status: 403 });
  }
  return NextResponse.json(await saveClassNote(session.user.id, p.slotIndex, p.date, body));
});
