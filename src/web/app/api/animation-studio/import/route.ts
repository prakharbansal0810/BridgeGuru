import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { animationDocumentSchema } from "@/lib/server/content/animationDocumentSchema";
import { createAnimationDraftFromDocument } from "@/lib/server/content/animationStudio";

// POST /api/animation-studio/import — create a draft from an externally
// authored / exported animation document. validateAnimationDocument (it must
// cite a known reviewed concept) is the gate; the instructor reviews and
// marks it ready as normal.
export const POST = withRoute(async (req) => {
  const session = await requireRole(req, "instructor");
  const { document } = z.object({ document: animationDocumentSchema }).parse(await req.json());
  return NextResponse.json(await createAnimationDraftFromDocument(session.user.id, document), { status: 201 });
});
