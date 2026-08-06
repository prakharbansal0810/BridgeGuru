import { NextRequest, NextResponse } from "next/server";
import { instructorApplySchema } from "@/lib/server/marketplace/validation";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { applyAsInstructor } from "@/lib/server/marketplace/instructorService";

// POST /api/instructors/apply — submit a new instructor application.
// Requires both sign-in and the `instructor` role (granted at signup);
// evidence is split out of the draft since it's stored on the application
// row, not the eventual public profile.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  const { evidence, ...draft } = instructorApplySchema.parse(await req.json());
  const application = await applyAsInstructor(session.user.id, draft, evidence);
  return NextResponse.json({ application: { id: application.id, status: application.status } }, { status: 201 });
});
