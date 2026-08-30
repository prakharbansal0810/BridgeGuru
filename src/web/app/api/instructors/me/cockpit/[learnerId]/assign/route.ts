import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { sendCockpitDrill } from "@/lib/server/improve/instructorCockpit";

const bodySchema = z.object({
  theme: z.string().min(1).max(80),
  note: z.string().max(400).optional(),
});

// POST /api/instructors/me/cockpit/:learnerId/assign — send a targeted
// generated drill for a weakness, with an optional note shown in the replay.
export const POST = withRoute<{ learnerId: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  const { theme, note } = bodySchema.parse(await req.json());
  return NextResponse.json(await sendCockpitDrill(session.user.id, (await ctx.params).learnerId, theme, note));
});
