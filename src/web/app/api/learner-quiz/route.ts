import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getQuizQuestions, submitQuiz } from "@/lib/server/learnerQuiz/service";

// GET /api/learner-quiz — the placement quiz question bank (answer key
// stripped — see getQuizQuestions' own comment). Learner-role only, same
// as the submit endpoint below: this is scoped to students for now (see
// learnerQuiz/service.ts's module comment on why hosts/instructors aren't
// quizzed).
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "learner");
  return NextResponse.json({ questions: getQuizQuestions() });
});

const submitSchema = z.object({ answers: z.record(z.string(), z.number()) });

// POST /api/learner-quiz — submit answers, grade server-side, and record
// the resulting level on the account. Retaking simply overwrites the
// previous result.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { answers } = submitSchema.parse(await req.json());
  const result = await submitQuiz(session.user.id, answers);
  return NextResponse.json(result);
});
