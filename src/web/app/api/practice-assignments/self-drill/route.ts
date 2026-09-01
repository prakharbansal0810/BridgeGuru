import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { startSelfDrill } from "@/lib/server/practice/cardPlayPractice";

const bodySchema = z.object({
  theme: z.string().min(1).max(80),
  band: z.object({ min: z.number().int().min(1).max(5), max: z.number().int().min(1).max(5) }).optional(),
});

// POST /api/practice-assignments/self-drill — create a learner-generated
// declarer drill for a named weakness (the deal-generation engine builds the
// hand). Returns { assignmentId } for the /practice/[id] player.
export const POST = withRoute(async (req) => {
  const session = await requireRole(req, "learner");
  const { theme, band } = bodySchema.parse(await req.json());
  return NextResponse.json(await startSelfDrill(session.user.id, theme, band));
});
