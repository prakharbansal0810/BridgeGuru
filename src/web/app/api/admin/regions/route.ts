import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { createRegion, listRegions } from "@/lib/server/admin/service";

/** Full shape required to create a brand-new region (region + its two initial fees, in one call). */
const regionSchema = z.object({
  code: z.string().min(2).max(3),
  name: z.string().min(1),
  sym: z.string().min(1),
  tz: z.number(),
  providerFee: z.number().nonnegative(),
  seekerFee: z.number().nonnegative(),
});

// GET /api/admin/regions — every region with its current fees.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  const regions = await listRegions();
  return NextResponse.json({ regions });
});

// POST /api/admin/regions — create a brand-new region; 409s if the code already exists.
export const POST = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  const input = regionSchema.parse(await req.json());
  const region = await createRegion(input);
  return NextResponse.json({ region }, { status: 201 });
});
