import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getSeekerHostBookings } from "@/lib/server/booking/hostBookingService";

// GET /api/seekers/me/bookings — the signed-in seeker's own host bookings.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const bookings = await getSeekerHostBookings(session.user.id);
  return NextResponse.json({ bookings });
});
