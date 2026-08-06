import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getInstructorOccurrences } from "@/lib/server/booking/bookingService";

// GET /api/instructors/me/occurrences — the signed-in instructor's full
// class roster (every active booking's dated occurrences, grouped by slot+date).
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const occurrences = await getInstructorOccurrences(session.user.id);
  return NextResponse.json({ occurrences });
});
