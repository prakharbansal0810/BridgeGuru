import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { setUserStatus } from "@/lib/server/admin/service";

const statusSchema = z.object({ status: z.enum(["active", "suspended"]) });

// PATCH /api/admin/users/:id — suspend or reactivate an account (body:
// {"status": "active" | "suspended"}). See setUserStatus's own doc comment
// for what suspension does and doesn't do (doesn't retroactively kill live
// sessions; does block future logins).
export const PATCH = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  await requireRole(req, "admin");
  const { id } = await ctx.params;
  const { status } = statusSchema.parse(await req.json());
  await setUserStatus(id, status);
  return new NextResponse(null, { status: 204 });
});
