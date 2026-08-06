import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getInstructorApplicationStatus } from "@/lib/server/marketplace/instructorService";

// GET /api/instructors/me/status — the signed-in instructor applicant
// checks their own application state (none/pending/rejected/verified).
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  const status = await getInstructorApplicationStatus(session.user.id);
  return NextResponse.json({ status });
});
