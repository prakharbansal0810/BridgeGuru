import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { submitPlacementBid } from "@/lib/server/learnerQuiz/service";

const callSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pass") }),
  z.object({ type: z.literal("double") }),
  z.object({ type: z.literal("redouble") }),
  z.object({
    type: z.literal("bid"),
    level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]),
    strain: z.enum(["C", "D", "H", "S", "NT"]),
  }),
]);

const schema = z.object({
  assessmentId: z.string().uuid(),
  itemVersionId: z.string().min(1).max(120),
  call: callSchema,
});

export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "learner");
  const input = schema.parse(await req.json());
  return NextResponse.json(await submitPlacementBid(session.user.id, input.assessmentId, input.itemVersionId, input.call));
});
