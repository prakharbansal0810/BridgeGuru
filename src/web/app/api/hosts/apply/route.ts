import { NextRequest, NextResponse } from "next/server";
import { hostApplySchema } from "@/lib/server/marketplace/validation";
import { withRoute } from "@/lib/server/http";
import { assertVerified, requireRole } from "@/lib/server/session";
import { applyAsHost } from "@/lib/server/marketplace/hostService";

// POST /api/hosts/apply — mirrors /api/instructors/apply exactly (same
// auth/role/verification gating, same evidence-split).
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "host");
  assertVerified(session);
  const { evidence, ...draft } = hostApplySchema.parse(await req.json());
  const application = await applyAsHost(session.user.id, draft, evidence);
  return NextResponse.json({ application: { id: application.id, status: application.status } }, { status: 201 });
});
