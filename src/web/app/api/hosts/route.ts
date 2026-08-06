import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { listHosts } from "@/lib/server/marketplace/hostService";

// GET /api/hosts — public listing, no auth required.
export const GET = withRoute(async () => {
  const hosts = await listHosts();
  return NextResponse.json({ hosts });
});
