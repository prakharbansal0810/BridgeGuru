import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { resolveReport } from "@/lib/server/admin/service";

const resolveSchema = z.object({ status: z.enum(["reviewed", "dismissed"]) });

// POST /api/admin/reports/:id/resolve — mark a report reviewed or
// dismissed. Doesn't itself suspend anyone (see resolveReport's doc
// comment) — that's a separate, deliberate trip to /admin/users.
export const POST = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  const session = await requireRole(req, "admin");
  const { id } = await ctx.params;
  const { status } = resolveSchema.parse(await req.json());
  const report = await resolveReport(id, session.user.id, status);
  return NextResponse.json({ report });
});
