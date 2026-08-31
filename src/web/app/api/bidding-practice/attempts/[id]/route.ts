import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { undoBiddingAttempt } from "@/lib/server/bidding/service";

// Undo a just-recorded practice call — see undoBiddingAttempt. Scoped to the
// caller's own recent practice/retry rows; a no-op if the row is gone or old.
export const DELETE = withRoute<{ id: string }>(async (req, ctx) => {
  const session = await requireRole(req, "learner");
  return NextResponse.json(await undoBiddingAttempt(session.user.id, (await ctx.params).id));
});
