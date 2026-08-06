import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getHostOccurrences } from "@/lib/server/booking/hostBookingService";

// GET /api/hosts/me/occurrences — the signed-in host's occurrence roster.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const occurrences = await getHostOccurrences(session.user.id);
  return NextResponse.json({ occurrences });
});
