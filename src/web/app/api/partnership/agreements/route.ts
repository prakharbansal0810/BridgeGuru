import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { setAgreement } from "@/lib/server/partnership/partnershipService";

const bodySchema = z.object({
  key: z.string().min(1).max(60),
  myChoice: z.number().int().min(0).max(20).nullable().optional(),
  agreedChoice: z.number().int().min(0).max(20).nullable().optional(),
});

// POST /api/partnership/agreements — record my answer, or the agreed answer, for
// one system-card row.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const { key, ...rest } = bodySchema.parse(await req.json());
  return NextResponse.json({ partnership: await setAgreement(session.user.id, key, rest) });
});
