import { NextRequest, NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { listUsers } from "@/lib/server/admin/service";

// GET /api/admin/users?q=... — every user account (optionally filtered by a
// case-insensitive substring against name/email/phone/username), most
// recently created first. The admin "manage accounts" screen's data source.
export const GET = withRoute(async (req: NextRequest) => {
  await requireRole(req, "admin");
  const query = req.nextUrl.searchParams.get("q") ?? undefined;
  const rows = await listUsers(query);
  const users = rows.map(({ emailVerifiedAt, phoneVerifiedAt, instructorProfile, ...u }) => ({
    ...u,
    roles: u.roles.map((r) => r.role),
    // Collapsed to one flag: the gate (assertVerified) only cares that
    // *some* channel is verified, not which.
    verified: emailVerifiedAt !== null || phoneVerifiedAt !== null,
    // null when the account isn't an approved instructor — the AI toggle
    // is only shown for those (ADR-020).
    aiContentEnabled: instructorProfile ? instructorProfile.aiContentEnabled : null,
  }));
  return NextResponse.json({ users });
});
