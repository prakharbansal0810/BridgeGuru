import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listInstructorClassNotes } from "@/lib/server/learning/classNotes";

// GET /api/instructors/me/class-notes — every occurrence this instructor has
// started notes for, for the dashboard index.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json({ notes: await listInstructorClassNotes(session.user.id) });
});
