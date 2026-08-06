import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { updateFees } from "@/lib/server/admin/service";

/** Fee-only update payload — narrower than regionSchema since name/sym/tz aren't editable here. */
const feesSchema = z.object({ providerFee: z.number().nonnegative(), seekerFee: z.number().nonnegative() });

// PATCH /api/admin/regions/:code/fees — adjust an existing region's fees in place.
export const PATCH = withRoute<{ code: string }>(async (req: NextRequest, ctx) => {
  await requireRole(req, "admin");
  const { code } = await ctx.params;
  const { providerFee, seekerFee } = feesSchema.parse(await req.json());
  await updateFees(code, providerFee, seekerFee);
  return new NextResponse(null, { status: 204 });
});
