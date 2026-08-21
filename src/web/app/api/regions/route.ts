import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { currentProviderName } from "@/lib/server/payments/paymentProvider";

// GET /api/regions — public (no auth): every region with its current fees.
// Registration pages need to show a fee before the visitor has an account
// to authenticate with, so this can't reuse /api/admin/regions (admin-only)
// — it's the same read, just without the write endpoints next to it.
export const GET = withRoute(async () => {
  const regions = await prisma.region.findMany({ include: { fees: true }, orderBy: { code: "asc" } });
  // `paymentsLive` tells the UI whether a booking in this region will take
  // real money or be simulated, so the booking panel can say which — the
  // answer depends on both deployment config and the region's currency
  // (ADR-003), neither of which the browser can work out for itself.
  // Deliberately a boolean, not the provider name: which gateway is in use
  // is not the visitor's business.
  return NextResponse.json({
    regions: regions.map((r) => ({ ...r, paymentsLive: currentProviderName(r.currency) !== "mock" })),
  });
});
