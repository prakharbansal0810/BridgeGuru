import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getReviewQueue, gradePrinciple } from "@/lib/server/curriculum/spacedRepetition";

// GET /api/curriculum/review — the cards due now plus today's new-card
// allowance, in spine order.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getReviewQueue(session.user.id));
});

const gradeSchema = z.object({
  principleKey: z.string().min(1).max(80),
  grade: z.enum(["again", "hard", "good", "easy"]),
});

// POST /api/curriculum/review — grade one principle; returns its new
// schedule plus the check's correct answer + explanation.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { principleKey, grade } = gradeSchema.parse(await req.json());
  return NextResponse.json(await gradePrinciple(session.user.id, principleKey, grade));
});
