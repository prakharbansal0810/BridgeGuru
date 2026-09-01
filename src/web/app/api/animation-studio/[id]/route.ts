import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getAnimationDraft, reviseAnimationDraft } from "@/lib/server/content/animationStudio";
import { animationDocumentSchema } from "@/lib/server/content/animationDocumentSchema";

export const GET = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getAnimationDraft(session.user.id, (await ctx.params).id));
});

export const PATCH = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  const input = z.object({ document: animationDocumentSchema, note: z.string().trim().max(300).optional() }).parse(await req.json());
  return NextResponse.json(await reviseAnimationDraft(session.user.id, (await ctx.params).id, input.document, input.note));
});
