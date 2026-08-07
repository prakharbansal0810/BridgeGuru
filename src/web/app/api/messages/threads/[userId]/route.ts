import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { getThread } from "@/lib/server/messaging/service";

// GET /api/messages/threads/:userId — full message history with one
// counterpart, oldest first. Marks every unread message TO this user in
// the thread as read (see getThread's own doc comment).
export const GET = withRoute<{ userId: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  const { userId } = await ctx.params;
  const { counterpartName, messages } = await getThread(session.user.id, userId);
  return NextResponse.json({ counterpartName, messages });
});
