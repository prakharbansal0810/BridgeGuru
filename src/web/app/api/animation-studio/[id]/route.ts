import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getAnimationDraft, reviseAnimationDraft } from "@/lib/server/content/animationStudio";

const scene = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum(["title", "table", "cards", "auction", "explain", "prompt"]),
  durationSeconds: z.number().int().min(2).max(20),
  heading: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(1000),
  annotation: z.string().max(1000),
  items: z.array(z.string().max(100)).max(13),
  focusSeat: z.enum(["N", "E", "S", "W"]).optional(),
});
const document = z.object({
  schemaVersion: z.literal(1),
  conceptVersionId: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(160),
  teachingAngle: z.string().trim().min(3).max(500),
  scenes: z.array(scene).min(3).max(10),
});

export const GET = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  return NextResponse.json(await getAnimationDraft(session.user.id, (await ctx.params).id));
});

export const PATCH = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  const input = z.object({ document, note: z.string().trim().max(300).optional() }).parse(await req.json());
  return NextResponse.json(await reviseAnimationDraft(session.user.id, (await ctx.params).id, input.document, input.note));
});
