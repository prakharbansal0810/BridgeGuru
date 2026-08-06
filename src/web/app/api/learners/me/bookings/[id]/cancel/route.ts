import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { cancelInstructorBooking } from "@/lib/server/booking/bookingService";

// POST /api/learners/me/bookings/:id/cancel — self-service cancellation.
// See cancelInstructorBooking's own doc comment for what this does and
// doesn't do (frees the slot vacancy; no refund, payments are simulated).
export const POST = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  const { id } = await ctx.params;
  await cancelInstructorBooking(session.user.id, id);
  return new NextResponse(null, { status: 204 });
});
