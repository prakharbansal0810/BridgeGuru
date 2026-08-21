import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { payRegistrationFee } from "@/lib/server/payments/paymentService";

const registrationFeeSchema = z.object({
  amount: z.number().positive(),
  region: z.string().min(1),
});

// POST /api/payments/registration-fee — the "Pay & activate" step at the
// end of every registration flow (learner, seeker, instructor, host).
// Amount is whatever the frontend showed/let the user edit — not
// recomputed here; see paymentService.ts for why that's fine at
// simulated-payment stage.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireAuth(req);
  const input = registrationFeeSchema.parse(await req.json());
  const { payment, checkout } = await payRegistrationFee(session.user.id, input);
  return NextResponse.json({ payment, checkout }, { status: 201 });
});
