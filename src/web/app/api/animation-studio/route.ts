import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { createAnimationDraft, listAnimationDrafts } from "@/lib/server/content/animationStudio";

const createSchema = z.object({
  conceptVersionId: z.string().trim().min(1).max(120),
  teachingAngle: z.string().trim().min(3).max(500),
});

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json({ drafts: await listAnimationDrafts(session.user.id) });
});

export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  const input = createSchema.parse(await req.json());
  return NextResponse.json(await createAnimationDraft(session.user.id, input), { status: 201 });
});
