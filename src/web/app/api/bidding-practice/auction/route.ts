import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listAuctionDrills, runAuctionDrill } from "@/lib/server/bidding/auctionDrill";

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

const runSchema = z.object({
  drillVersionId: z.string().min(1).max(120),
  learnerCalls: z.array(callSchema).max(16),
});

export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "learner");
  return NextResponse.json(listAuctionDrills());
});

export const POST = withRoute(async (req: NextRequest) => {
  await requireRole(req, "learner");
  const input = runSchema.parse(await req.json());
  return NextResponse.json(runAuctionDrill(input.drillVersionId, input.learnerCalls));
});
