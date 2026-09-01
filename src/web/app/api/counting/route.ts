import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getCountingLanding, startCountingSession } from "@/lib/server/counting/countingTrainer";

const startSchema = z.object({ mode: z.enum(["review", "memory"]).default("review") });

// GET /api/counting — landing: current streak, today's count, best score, and
// any in-progress session to resume.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getCountingLanding(session.user.id));
});

// POST /api/counting — start a fresh drill (or return the in-progress one).
// Body: { mode?: "review" | "memory" } — "review" shows every quitted trick,
// "memory" animates the new tricks then hides them.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { mode } = startSchema.parse(await req.json().catch(() => ({})));
  return NextResponse.json(await startCountingSession(session.user.id, mode));
});
