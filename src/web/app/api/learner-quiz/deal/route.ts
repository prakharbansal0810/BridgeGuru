import { NextRequest, NextResponse } from "next/server";
import { withRoute, HttpError } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getPlacementState } from "@/lib/server/learnerQuiz/service";

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const state = await getPlacementState(session.user.id);
  if (!state) throw new HttpError(404, "No placement attempt found");
  return NextResponse.json(state);
});
