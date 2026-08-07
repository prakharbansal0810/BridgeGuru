import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getUnreadCount } from "@/lib/server/messaging/service";

// GET /api/messages/unread-count — total unread messages across every
// thread. Polled on page load (see AppShell) for the nav badge — not
// pushed; see messaging/service.ts's header comment on why.
export const GET = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const count = await getUnreadCount(session.user.id);
  return NextResponse.json({ count });
});
