import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getHostEarnings } from "@/lib/server/payments/paymentService";

// GET /api/hosts/me/earnings — same as instructor earnings, for the host side.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "host");
  const earnings = await getHostEarnings(session.user.id);
  return NextResponse.json({ earnings });
});
