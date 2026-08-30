import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { startGeneratedDefenceDeal } from "@/lib/server/defence/defenceTrainer";

const bodySchema = z.object({
  theme: z.string().min(1).max(80),
  band: z.object({ min: z.number().int().min(1).max(5), max: z.number().int().min(1).max(5) }).optional(),
});

// POST /api/defence/generate — start a fresh attempt on a difficulty-matched
// deal the deal-generation engine builds for a named weakness (West defends).
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { theme, band } = bodySchema.parse(await req.json());
  return NextResponse.json(await startGeneratedDefenceDeal(session.user.id, theme, band));
});
