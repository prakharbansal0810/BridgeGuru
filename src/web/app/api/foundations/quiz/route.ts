import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, withRoute } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { answerFoundationQuiz, isFoundationPreviewConcept } from "@/lib/server/content/foundationService";

const bodySchema = z.object({
  conceptVersionId: z.string().min(1).max(120),
  answers: z.array(z.number().int().min(0).max(20)).min(1).max(20),
});

// POST /api/foundations/quiz — grade a whole-concept quiz; marks the concept
// complete for a logged-in learner when the score clears the pass mark.
export const POST = withRoute(async (req: NextRequest) => {
  const { conceptVersionId, answers } = bodySchema.parse(await req.json());
  const session = await getSession(req);
  if (!session && !isFoundationPreviewConcept(conceptVersionId)) {
    throw new HttpError(403, "Sign in to continue with all Bridge foundations");
  }
  const learnerId = session?.user.roles.includes("learner") ? session.user.id : null;
  return NextResponse.json(await answerFoundationQuiz(learnerId, conceptVersionId, answers));
});
