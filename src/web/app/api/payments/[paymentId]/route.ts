import { NextRequest, NextResponse } from "next/server";

import { withRoute } from "@/lib/server/http";
import { HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/session";
import { prisma } from "@/lib/server/db";

// GET /api/payments/:paymentId — lets the payer's browser watch a pending
// payment settle.
//
// Needed because Checkout returning success does NOT mean the money is
// captured: the webhook is what decides, and it lands independently of the
// browser. After Checkout closes, the client polls this until the status
// stops being `pending`. Without it the UI would have to either lie
// ("booked!") or leave the payer staring at a spinner with no end.
export const GET = withRoute<{ paymentId: string }>(async (req: NextRequest, ctx) => {
  const session = await requireAuth(req);
  const { paymentId } = await ctx.params;

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { booking: { select: { status: true } }, hostBooking: { select: { status: true } } },
  });

  // Scoped to the payer, and a 404 (not a 403) for anyone else: whether a
  // given payment id exists isn't something to confirm to a stranger.
  if (!payment || payment.payerId !== session.user.id) throw new HttpError(404, "Payment not found");

  return NextResponse.json({
    payment: {
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      failureReason: payment.failureReason,
      bookingStatus: payment.booking?.status ?? payment.hostBooking?.status ?? null,
    },
  });
});
