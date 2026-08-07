import { NextRequest, NextResponse } from "next/server";
import { instructorApplySchema } from "@/lib/server/marketplace/validation";
import { withRoute } from "@/lib/server/http";
import { assertVerified, requireRole } from "@/lib/server/session";
import { applyAsInstructor } from "@/lib/server/marketplace/instructorService";

// POST /api/instructors/apply — submit a new instructor application.
// Requires sign-in, the `instructor` role (granted at signup), and a
// verified email/phone (see assertVerified's own doc comment) — someone
// who's going to hold real classes and get paid is exactly the trust
// boundary verification exists for. Evidence is split out of the draft
// since it's stored on the application row, not the eventual public profile.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  assertVerified(session);
  const { evidence, ...draft } = instructorApplySchema.parse(await req.json());
  const application = await applyAsInstructor(session.user.id, draft, evidence);
  return NextResponse.json({ application: { id: application.id, status: application.status } }, { status: 201 });
});
