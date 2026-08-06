import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

// GET /api/regions — public (no auth): every region with its current fees.
// Registration pages need to show a fee before the visitor has an account
// to authenticate with, so this can't reuse /api/admin/regions (admin-only)
// — it's the same read, just without the write endpoints next to it.
export const GET = withRoute(async () => {
  const regions = await prisma.region.findMany({ include: { fees: true }, orderBy: { code: "asc" } });
  return NextResponse.json({ regions });
});
