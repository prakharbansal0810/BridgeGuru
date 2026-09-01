import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getRushLanding, startRush } from "@/lib/server/rush/rushMode";

// GET /api/rush — my rush ratings for both modes + how warm the pools are.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await getRushLanding(session.user.id));
});

const startSchema = z.object({ mode: z.enum(["declarer", "defence"]) });

// POST /api/rush — start a 3-minute run; returns the first position + clock.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const { mode } = startSchema.parse(await req.json());
  return NextResponse.json(await startRush(session.user.id, mode));
});
