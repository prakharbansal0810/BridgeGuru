import { NextRequest, NextResponse } from "next/server";
import { createInstructorBookingSchema } from "@/lib/server/booking/validation";
import { withRoute } from "@/lib/server/http";
import { assertVerified, requireAuth } from "@/lib/server/session";
import { createInstructorBooking } from "@/lib/server/booking/bookingService";

// POST /api/instructors/:userId/bookings — a signed-in learner books one or
// more of the instructor's weekly slots for a fixed term. Any signed-in
// user may call this (not role-gated to "learner") since a guardian acting
// for a child, or a seeker also taking lessons, are both legitimate — the
// only real constraint (does this instructor have room) is enforced in
// bookingService.ts, not here. Real money changes hands here, so a
// verified contact channel is required — same as applying to be an
// instructor/host (see assertVerified); child accounts (no email/phone of
// their own) are exempt automatically, not specifically checked for here.
export const POST = withRoute<{ userId: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  assertVerified(session);
  const { userId } = await ctx.params;
  const input = createInstructorBookingSchema.parse(await req.json());
  const { booking, checkout } = await createInstructorBooking(session.user.id, userId, input);
  // `checkout` is present only when a real gateway needs the browser to
  // complete payment; its absence means the booking is already active.
  // It carries the publishable key id and order id — never a secret.
  return NextResponse.json({ booking, checkout }, { status: 201 });
});
