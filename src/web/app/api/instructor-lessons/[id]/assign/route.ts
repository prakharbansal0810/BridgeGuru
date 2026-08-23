import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { assignLessonToOccurrence } from "@/lib/server/content/lessonAssignments";

const schema = z.object({
  bookingId: z.string().uuid(),
  slotIndex: z.number().int().min(0),
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const POST = withRoute<{ id: string }>(async (req, context) => {
  const session = await requireRole(req, "instructor");
  const input = schema.parse(await req.json());
  return NextResponse.json(await assignLessonToOccurrence(session.user.id, (await context.params).id, input), { status: 201 });
});
