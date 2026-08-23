import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { completeLearnerLessonAssignment } from "@/lib/server/content/lessonAssignments";

const schema = z.object({ reflection: z.string().trim().max(1000).optional() });

export const PATCH = withRoute<{ id: string }>(async (req, context) => {
  const session = await requireRole(req, "learner");
  const input = schema.parse(await req.json());
  return NextResponse.json(await completeLearnerLessonAssignment(session.user.id, (await context.params).id, input.reflection));
});
