import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { listPaymentsForPayer } from "@/lib/server/payments/paymentService";

// GET /api/payments/me — every payment the signed-in user has made, for a
// simple "my payments" history view.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const payments = await listPaymentsForPayer(session.user.id);
  return NextResponse.json({ payments });
});
