import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { invitePartner } from "@/lib/server/partnership/partnershipService";

const bodySchema = z.object({ identifier: z.string().min(1).max(120) });

// POST /api/partnership/invite — invite a partner by email or username.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const { identifier } = bodySchema.parse(await req.json());
  return NextResponse.json({ partnership: await invitePartner(session.user.id, identifier) });
});
