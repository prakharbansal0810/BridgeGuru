import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { PRACTICE_DEALS } from "@/lib/server/content/practiceDeals";

export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "instructor");
  return NextResponse.json({ deals: PRACTICE_DEALS });
});
