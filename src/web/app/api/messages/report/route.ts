import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { fileReport } from "@/lib/server/messaging/service";

const reportSchema = z.object({ reportedId: z.string().min(1), reason: z.string().min(1).max(2000) });

// POST /api/messages/report — the human backstop for whatever the
// automated content filter misses (see contentFilter.ts). Anyone signed in
// can report anyone else; admins triage from /admin/reports.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const { reportedId, reason } = reportSchema.parse(await req.json());
  const report = await fileReport(session.user.id, reportedId, reason);
  return NextResponse.json({ report }, { status: 201 });
});
