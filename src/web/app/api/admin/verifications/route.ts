import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listPendingApplications } from "@/lib/server/admin/service";

// GET /api/admin/verifications — the full pending-review queue, oldest first.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  const applications = await listPendingApplications();
  return NextResponse.json({ applications });
});
