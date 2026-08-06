import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getHostApplicationStatus } from "@/lib/server/marketplace/hostService";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "host");
  const status = await getHostApplicationStatus(session.user.id);
  return NextResponse.json({ status });
});
