import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { lessonDocumentSchema } from "@/lib/server/content/lessonDocumentSchema";
import { createLessonDraftFromDocument } from "@/lib/server/content/lessonBuilder";

// POST /api/instructor-lessons/import — create a draft from an externally
// authored / exported lesson document. validateGrounding is the gate.
export const POST = withRoute(async (req) => {
  const session = await requireRole(req, "instructor");
  const { document } = z.object({ document: lessonDocumentSchema }).parse(await req.json());
  return NextResponse.json(await createLessonDraftFromDocument(session.user.id, document), { status: 201 });
});
