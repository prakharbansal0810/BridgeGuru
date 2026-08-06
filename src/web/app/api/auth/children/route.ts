import { NextRequest, NextResponse } from "next/server";
import { childSignupSchema } from "@/lib/server/identity/validation";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { signupChild } from "@/lib/server/identity/service";

export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const input = childSignupSchema.parse(await req.json());
  // username/PIN are always server-generated (matches the original
  // prototype's createChildAccount) — never accepted from the client.
  const child = await signupChild({ guardianId: session.user.id, name: input.name, relationship: input.relationship });
  // Returned once here — the guardian must save them now.
  return NextResponse.json({ child }, { status: 201 });
});
