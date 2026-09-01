import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { answerCountingQuestion } from "@/lib/server/counting/countingTrainer";

const bodySchema = z.object({ value: z.number().int().min(0).max(13) });

// POST /api/counting/:id/answer — grade the current question, return the next.
export const POST = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "learner");
  const { id } = await ctx.params;
  const { value } = bodySchema.parse(await req.json());
  return NextResponse.json(await answerCountingQuestion(session.user.id, id, value));
});
