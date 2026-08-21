import type { CheckoutHandoff } from "../checkout";
import { get, post } from "./client";
import type { EarningsSummary, Payment } from "./types";

// Payments are real for regions the gateway is scoped to, and simulated
// elsewhere — see lib/server/payments/paymentProvider.ts and
// docs/founder-book/ADR-003-real-payments.md. Real Payment rows and real
// 10% commission math either way.
export const paymentsApi = {
  // Like bookInstructor/bookHost, a returned `checkout` means the caller
  // must take the payer through Razorpay; its absence means the fee already
  // settled server-side.
  payRegistrationFee: (amount: number, region: string) =>
    post<{ payment: Payment; checkout?: CheckoutHandoff }>("/payments/registration-fee", { amount, region }),
  myPayments: () => get<{ payments: Payment[] }>("/payments/me").then((r) => r.payments),
  instructorEarnings: () =>
    get<{ earnings: EarningsSummary }>("/instructors/me/earnings").then((r) => r.earnings),
  hostEarnings: () => get<{ earnings: EarningsSummary }>("/hosts/me/earnings").then((r) => r.earnings),
};

// paymentMethod is a free-text string on the backend (see
// bookingService.ts's CreateBookingInput) — these are the three values the
// UI offers, matching the values already exercised by the backend test
// suite ("Card") and the legacy frontend's paymentMethodOptionsHTML().
export type PaymentMethod = "Card" | "UPI" | "Netbanking";

export const PAYMENT_METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "Card", label: "Card" },
  { value: "UPI", label: "UPI" },
  { value: "Netbanking", label: "Netbanking" },
];
