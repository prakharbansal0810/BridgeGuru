import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getAnalyticsSummary } from "@/lib/server/admin/analyticsService";

// GET /api/admin/analytics — the aggregate numbers behind the admin
// analytics dashboard. Read-only, admin-only.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  const analytics = await getAnalyticsSummary();
  return NextResponse.json({ analytics });
});
