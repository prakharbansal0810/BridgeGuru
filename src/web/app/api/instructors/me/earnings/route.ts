import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getInstructorEarnings } from "@/lib/server/payments/paymentService";

// GET /api/instructors/me/earnings — real, live-computed earnings ledger.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  const earnings = await getInstructorEarnings(session.user.id);
  return NextResponse.json({ earnings });
});
