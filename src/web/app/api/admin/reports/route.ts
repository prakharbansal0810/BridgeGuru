import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listReports } from "@/lib/server/admin/service";

// GET /api/admin/reports?status=open|reviewed|dismissed — defaults to open
// (the triage queue); pass a status to see decided reports instead.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  const statusParam = req.nextUrl.searchParams.get("status");
  const status = statusParam === "reviewed" || statusParam === "dismissed" ? statusParam : "open";
  const reports = await listReports(status);
  return NextResponse.json({ reports });
});
