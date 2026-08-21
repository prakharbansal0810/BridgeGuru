import { NextRequest, NextResponse } from "next/server";
import { createHostBookingSchema } from "@/lib/server/booking/validation";
import { withRoute } from "@/lib/server/http";
import { assertVerified, requireAuth } from "@/lib/server/session";
import { createHostBooking } from "@/lib/server/booking/hostBookingService";

// POST /api/hosts/:userId/bookings — a signed-in seeker books a host's
// single recurring slot. Same non-role-gated reasoning, and same
// verification requirement, as the instructor booking route.
export const POST = withRoute<{ userId: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  assertVerified(session);
  const { userId } = await ctx.params;
  const input = createHostBookingSchema.parse(await req.json());
  const { booking, checkout } = await createHostBooking(session.user.id, userId, input);
  // See the instructor bookings route for what `checkout` means.
  return NextResponse.json({ booking, checkout }, { status: 201 });
});
