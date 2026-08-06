import "server-only";
// Same seam pattern as emailProvider.ts/smsProvider.ts: everything else in
// the app calls getPaymentProvider().charge(...) and never knows or cares
// which concrete implementation is behind it. Today there's only
// MockPaymentProvider — a real Stripe/Razorpay implementation slots in
// later as a second class + one more branch in getPaymentProvider(),
// without touching paymentService.ts or any route.
export interface ChargeResult {
  providerRef: string;
  status: "completed" | "failed";
}

export interface PaymentProvider {
  charge(amountMinorOrMajor: number, description: string): Promise<ChargeResult>;
}

// Deliberately, on direct user request: no real gateway integration yet.
// "Charging" here means recording that a charge happened — instantly,
// always successfully for any positive amount — so the rest of the
// booking/registration workflow (which table rows get written, what an
// instructor's earnings page shows) can be built and tested for real now,
// with the actual money-movement swapped in later without redesigning
// anything downstream of this interface.
class MockPaymentProvider implements PaymentProvider {
  async charge(amount: number, _description: string): Promise<ChargeResult> {
    if (!Number.isFinite(amount) || amount <= 0) {
      return { providerRef: "", status: "failed" };
    }
    return { providerRef: `mock_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`, status: "completed" };
  }
}

export function getPaymentProvider(): PaymentProvider {
  // No env-based branch to a real provider yet — see this file's header
  // comment. When one exists, this becomes the same
  // `if (apiKey) return new StripePaymentProvider(...)` shape as
  // getEmailProvider()/getSmsProvider().
  return new MockPaymentProvider();
}
