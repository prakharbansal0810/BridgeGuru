import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getContentReviewBoard, setContentReview } from "@/lib/server/admin/contentReview";

const bodySchema = z.object({
  itemKind: z.enum(["foundation", "mistake_theme", "skeleton", "defence_deal", "bidding_item"]),
  itemId: z.string().min(1).max(120),
  status: z.enum(["pending", "reviewed", "flagged"]),
  note: z.string().max(600).optional(),
});

// GET /api/admin/content-review — the launch content sign-off checklist.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  return NextResponse.json(await getContentReviewBoard());
});

// POST /api/admin/content-review — set one item's review status.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "admin");
  const b = bodySchema.parse(await req.json());
  return NextResponse.json(await setContentReview(session.user.id, b.itemKind, b.itemId, b.status, b.note));
});
