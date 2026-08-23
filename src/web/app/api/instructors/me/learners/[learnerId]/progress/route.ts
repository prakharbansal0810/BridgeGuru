import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getInstructorLearnerProgress } from "@/lib/server/learning/progress";

export const GET = withRoute<{ learnerId: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getInstructorLearnerProgress(session.user.id, (await ctx.params).learnerId));
});
