import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { analyseHand } from "@/lib/server/improve/analyseHand";

const handString = z.string().max(400);
const bodySchema = z.object({
  format: z.enum(["lin", "pbn", "fields"]),
  text: z.string().max(8000).optional(),
  fields: z
    .object({
      n: handString, e: handString, s: handString, w: handString,
      contract: z.string().max(12),
      declarer: z.string().max(2),
      plays: z.string().max(4000).optional(),
    })
    .optional(),
  grade: z.enum(["declarer", "defenders"]).optional(),
});

// POST /api/analyse — paste a LIN / PBN / typed deal → trick-by-trick
// "vs. perfect play" breakdown + weakness tags.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const body = bodySchema.parse(await req.json());
  return NextResponse.json(await analyseHand({ ...body, userId: session.user.id }));
});
