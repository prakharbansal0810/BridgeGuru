import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { markUserVerified, setInstructorAiAccess, setUserStatus } from "@/lib/server/admin/service";

// Every field is optional, but at least one must be present — a body
// carrying none is a mistake worth surfacing as a 400 rather than
// answering 204 for having done nothing.
const patchSchema = z
  .object({
    status: z.enum(["active", "suspended", "deactivated"]).optional(),
    verified: z.literal(true).optional(),
    aiContentEnabled: z.boolean().optional(),
  })
  .refine((b) => b.status !== undefined || b.verified !== undefined || b.aiContentEnabled !== undefined, {
    message: "Provide `status`, `verified`, and/or `aiContentEnabled`",
  });

// PATCH /api/admin/users/:id — account administration.
//
//   {"status": "active" | "suspended" | "deactivated"}
//     suspend, deactivate, or reactivate an account (see setUserStatus).
//
//   {"verified": true}
//     vouch for the account's contact channel without an email round-trip.
//     Needed because outbound email is a console stub unless SendGrid is
//     configured, which otherwise leaves pilot testers permanently stuck
//     behind the verification gate. See markUserVerified and ADR-004.
//
// `verified` is deliberately `true`-only: this endpoint can grant
// verification but not revoke it. Un-verifying someone would be a way to
// silently lock a real user out, and no operator workflow needs it.
export const PATCH = withRoute<{ id: string }>(async (req: NextRequest, ctx) => {
  await requireRole(req, "admin");
  const { id } = await ctx.params;
  const body = patchSchema.parse(await req.json());

  if (body.status) await setUserStatus(id, body.status);
  if (body.verified) await markUserVerified(id);
  if (body.aiContentEnabled !== undefined) await setInstructorAiAccess(id, body.aiContentEnabled);

  return new NextResponse(null, { status: 204 });
});
