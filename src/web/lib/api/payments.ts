import { get, post } from "./client";
import type { EarningsSummary, Payment } from "./types";

// Simulated payments (MockPaymentProvider — no real gateway connected yet).
// Real Payment rows, real 10% commission math. See
// src/backend/src/modules/payments/paymentProvider.ts and
// docs/founder-book/ADR-002-frontend-nextjs.md.
export const paymentsApi = {
  payRegistrationFee: (amount: number, region: string) =>
    post<{ payment: Payment }>("/payments/registration-fee", { amount, region }).then((r) => r.payment),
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
