import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { approveApplication } from "@/lib/server/admin/service";

// POST /api/admin/verifications/:id/approve — publishes the applicant's
// draft as a real InstructorProfile/HostProfile row.
export const POST = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "admin");
  const { id } = await ctx.params;
  const application = await approveApplication(id, session.user.id);
  return NextResponse.json({ application });
});
