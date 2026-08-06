import { NextRequest, NextResponse } from "next/server";
import { markAttendanceSchema } from "@/lib/server/booking/validation";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { markAttendance } from "@/lib/server/booking/bookingService";

// POST /api/instructors/me/attendance — the signed-in instructor marks a
// learner present/absent for one class occurrence. bookingService.ts
// re-checks that the booking actually belongs to this instructor and that
// (slotIndex, date) is a real occurrence — this route only validates shape.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const input = markAttendanceSchema.parse(await req.json());
  await markAttendance(session.user.id, input.bookingId, input.slotIndex, input.date, input.present);
  return new NextResponse(null, { status: 204 });
});
