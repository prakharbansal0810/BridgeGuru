import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getLessonDraft, reviseLessonDraft } from "@/lib/server/content/lessonBuilder";
import { lessonDocumentSchema } from "@/lib/server/content/lessonDocumentSchema";

export const GET = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getLessonDraft(session.user.id, (await ctx.params).id));
});

export const PATCH = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  const input = z.object({ document: lessonDocumentSchema, note: z.string().max(300).optional() }).parse(await req.json());
  return NextResponse.json(await reviseLessonDraft(session.user.id, (await ctx.params).id, input.document, input.note));
});
