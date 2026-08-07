import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { assertVerified, requireAuth } from "@/lib/server/session";
import { proposeMeeting } from "@/lib/server/messaging/service";

// location is deliberately not further constrained here (max length only)
// — proposeMeeting itself checks it against the recipient's real declared
// locations, which is the actual whitelist; duplicating it here would just
// be two sources of truth that can drift.
const proposeSchema = z.object({
  recipientId: z.string().min(1),
  location: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Invalid time"),
});

// POST /api/messages/propose-meeting — the structured, filter-free
// alternative to POST /messages for agreeing on a real address (see
// proposeMeeting's own doc comment for why no free text is involved).
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  assertVerified(session);
  const { recipientId, location, date, time } = proposeSchema.parse(await req.json());
  const message = await proposeMeeting(session.user.id, recipientId, location, date, time);
  return NextResponse.json({ message }, { status: 201 });
});
