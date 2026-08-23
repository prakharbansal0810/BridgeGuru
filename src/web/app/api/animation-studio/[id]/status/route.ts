import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { setAnimationStatus } from "@/lib/server/content/animationStudio";

export const POST = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "instructor");
  const { status } = z.object({ status: z.enum(["draft", "ready"]) }).parse(await req.json());
  return NextResponse.json(await setAnimationStatus(session.user.id, (await ctx.params).id, status));
});
