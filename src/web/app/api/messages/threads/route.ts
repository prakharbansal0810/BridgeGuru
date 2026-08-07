import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { listThreads } from "@/lib/server/messaging/service";

// GET /api/messages/threads — every thread this user has, most recently
// active first. The inbox page's data source.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const threads = await listThreads(session.user.id);
  return NextResponse.json({ threads });
});
