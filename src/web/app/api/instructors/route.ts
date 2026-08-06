import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { listInstructors } from "@/lib/server/marketplace/instructorService";

// GET /api/instructors — public listing, no auth required.
export const GET = withRoute(async () => {
  const instructors = await listInstructors();
  return NextResponse.json({ instructors });
});
