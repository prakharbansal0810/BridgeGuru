import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { rejectApplication } from "@/lib/server/admin/service";

const rejectSchema = z.object({ reason: z.string().min(1) });

// POST /api/admin/verifications/:id/reject — declines the application; no
// profile is ever created. `reason` is required so the applicant has
// something actionable to fix before reapplying.
export const POST = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "admin");
  const { id } = await ctx.params;
  const { reason } = rejectSchema.parse(await req.json());
  const application = await rejectApplication(id, session.user.id, reason);
  return NextResponse.json({ application });
});
