import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { sendMessage } from "@/lib/server/messaging/service";

const sendSchema = z.object({ recipientId: z.string().min(1), body: z.string().min(1).max(4000) });

// POST /api/messages — send a direct message. Anyone signed in can message
// anyone else (see sendMessage's own doc comment for why this is more open
// than the booking flow).
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const { recipientId, body } = sendSchema.parse(await req.json());
  const message = await sendMessage(session.user.id, recipientId, body);
  return NextResponse.json({ message }, { status: 201 });
});
