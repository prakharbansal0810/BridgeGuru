import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listInstructorAnnotations, saveInstructorAnnotation } from "@/lib/server/content/foundationService";

const overlaySchema = z.object({
  sceneId: z.string().min(1).max(120),
  type: z.enum(["text", "arrow", "highlight", "pause", "prompt"]),
  payload: z.record(z.string(), z.unknown()),
});
const saveSchema = z.object({
  conceptVersionId: z.string().min(1).max(120),
  note: z.string().trim().max(5000),
  overlays: z.array(overlaySchema).max(100).default([]),
});

export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json({ annotations: await listInstructorAnnotations(session.user.id) });
});

export const PUT = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  const input = saveSchema.parse(await req.json());
  return NextResponse.json(await saveInstructorAnnotation(session.user.id, input));
});
