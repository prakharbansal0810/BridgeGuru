import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listLearnerClassNotes } from "@/lib/server/learning/classNotes";

// GET /api/learners/me/class-notes — published class notes for the
// occurrences this learner is booked into.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json({ notes: await listLearnerClassNotes(session.user.id) });
});
