import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { assertVerified, requireAuth } from "@/lib/server/session";
import { sendMessage } from "@/lib/server/messaging/service";

const sendSchema = z.object({ recipientId: z.string().min(1), body: z.string().min(1).max(4000) });

// POST /api/messages — send a direct message. Anyone signed in AND
// verified can message anyone else (see sendMessage's own doc comment for
// why this is more open than the booking flow) — the content filter and
// report queue (contentFilter.ts, admin/service.ts's resolveReport) are
// the other two layers of this same "don't let this become a spam/abuse
// vector" boundary; requiring a verified contact channel closes the
// cheapest one (throwaway unverified accounts).
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  assertVerified(session);
  const { recipientId, body } = sendSchema.parse(await req.json());
  const message = await sendMessage(session.user.id, recipientId, body);
  return NextResponse.json({ message }, { status: 201 });
});
