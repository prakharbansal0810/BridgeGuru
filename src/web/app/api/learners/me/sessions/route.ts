import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getLearnerOccurrences } from "@/lib/server/booking/bookingService";

// GET /api/learners/me/sessions — the signed-in learner's own session
// calendar across every instructor they've booked.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const sessions = await getLearnerOccurrences(session.user.id);
  return NextResponse.json({ sessions });
});
