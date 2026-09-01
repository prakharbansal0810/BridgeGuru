import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { HttpError } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { aiPolishLimiter } from "@/lib/server/rateLimit";
import { assertAiContentAccess } from "@/lib/server/content/aiPolish";
import { polishAnimationDraft } from "@/lib/server/content/animationStudio";

const bodySchema = z.object({ brief: z.string().trim().min(20).max(2000) });

// POST /api/animation-studio/:id/polish — admin-authorised LLM prose polish
// (ADR-020). Persists the result as an ordinary new revision; status resets
// to draft for the instructor to review before marking ready.
export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  await assertAiContentAccess(session.user.id);
  const limit = aiPolishLimiter.check(session.user.id);
  if (!limit.allowed) throw new HttpError(429, `Too many AI generations. Try again in ${limit.retryAfterSeconds} seconds.`);
  const { brief } = bodySchema.parse(await req.json());
  return NextResponse.json(await polishAnimationDraft(session.user.id, (await ctx.params).id, brief));
});
