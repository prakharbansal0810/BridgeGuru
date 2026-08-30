import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { listPractices, startPractice } from "@/lib/server/partnership/partnershipPractice";

// GET /api/partnership/practice — this partnership's practice deals + status.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json(await listPractices(session.user.id));
});

// POST /api/partnership/practice — deal a fresh hand for both partners to play.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  return NextResponse.json({ practice: await startPractice(session.user.id) });
});
