import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { answerFoundationCheck, evaluateFoundationCheck, listFoundationProgress, publicConcepts } from "@/lib/server/content/foundationService";

const answerSchema = z.object({ conceptVersionId: z.string().min(1).max(120), selectedIndex: z.number().int().nonnegative() });

export const GET = withRoute(async (req: NextRequest) => {
  const session = await getSession(req);
  const isLearner = session?.user.roles.includes("learner") ?? false;
  const progress = isLearner ? await listFoundationProgress(session!.user.id) : [];
  return NextResponse.json({ concepts: publicConcepts(), progress });
});

export const POST = withRoute(async (req: NextRequest) => {
  const input = answerSchema.parse(await req.json());
  const session = await getSession(req);
  if (session?.user.roles.includes("learner")) return NextResponse.json(await answerFoundationCheck(session.user.id, input.conceptVersionId, input.selectedIndex));
  return NextResponse.json(evaluateFoundationCheck(input.conceptVersionId, input.selectedIndex));
});
