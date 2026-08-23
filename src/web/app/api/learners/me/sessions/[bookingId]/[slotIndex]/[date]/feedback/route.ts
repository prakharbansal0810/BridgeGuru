import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionFeedbackSchema } from "@/lib/server/booking/validation";
import { submitSessionFeedback } from "@/lib/server/booking/sessionFeedback";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

const pathSchema = z.object({
  bookingId: z.string().min(1),
  slotIndex: z.coerce.number().int().nonnegative(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const POST = withRoute<{ bookingId: string; slotIndex: string; date: string }>(async (req, context) => {
  const session = await requireRole(req as NextRequest, "learner");
  const path = pathSchema.parse(await context.params);
  const input = sessionFeedbackSchema.parse(await req.json());
  return NextResponse.json(await submitSessionFeedback(
    session.user.id,
    path.bookingId,
    path.slotIndex,
    path.date,
    input,
  ));
});
