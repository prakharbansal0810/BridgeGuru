# ADR-003: Real payments — reserve, then confirm on a verified webhook

**Status:** Accepted
**Date:** 2026-08-21
**Supersedes:** the "simulated payments" scope note in ADR-001 and the
README, for regions the gateway is live in.

## Context

The app shipped with a `MockPaymentProvider` that recorded a `Payment` row
and returned `completed` instantly. That was a deliberate choice: it let
the whole booking, commission and earnings model be built and tested for
real without a gateway account.

A `RazorpayPaymentProvider` existed alongside it, activated by setting
`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`. It did not work, and its failure
mode was worse than not existing:

- `charge()` created a Razorpay **Order** and returned `completed`. An
  Order is an intent to collect, not a collection. No card is ever debited
  without a client-side Checkout step, which the app did not have.
- Nothing verified capture. There was no webhook endpoint anywhere.
- `refund()` posted to `/v1/payments/{ref}/refund` with an **order** id.
  Razorpay's refund endpoint is keyed on payment ids, so refunds failed
  100% of the time.

Net effect of switching those keys on: unpaid orders accumulating on a live
merchant account, while instructors' earnings pages showed real 10%
commission on money nobody had paid.

The forcing question was whether to keep the synchronous seam. A real
gateway cannot answer "did this succeed?" in the same request — the payer
leaves to authenticate with their bank or UPI app and comes back. Any
design that keeps the old shape has to lie about something.

## Decision

Payments become a two-step lifecycle. **A signature-verified webhook is the
only thing in the system that may mark money as received.**

### Reserve, then confirm

Booking creation reserves capacity and records a `pending` payment, both in
one transaction. The gateway call happens *after* that transaction commits.

```
Booking   pending_payment ──webhook: captured──▶ active
                  │
                  ├── reaper TTL expired ──▶ expired
                  └── learner cancels ────▶ cancelled

Payment   pending ──captured──▶ completed ──refund──▶ refunded
             │
             └── failed / expired ──▶ failed
```

Two alternatives were rejected:

- **Pay-then-book** (create the booking only after payment confirms)
  removes the need for an expiry sweep, but manufactures a "paid and got
  nothing" case when the slot fills meanwhile. With real money that is the
  worst available failure: refunds take days to settle, the gateway keeps
  its fee, and it generates support load precisely at launch.
- **Authorize-then-capture** is the textbook answer and was rejected on
  market fit: UPI dominates payments in this app's primary market and does
  not support authorize-then-capture cleanly, so it would mean a second
  code path for the majority payment method.

Holding a seat for a payer who is mid-checkout is the cost we chose to pay,
bounded by `PAYMENT_HOLD_MINUTES` (15).

### The webhook is the authority

`POST /api/payments/razorpay/webhook` is unauthenticated in the session
sense — the caller is Razorpay. The HMAC-SHA256 signature over the **raw
request body** is the authentication, verified before the body is parsed.
Verifying a re-serialised object is the standard way this check silently
stops working, so `tests/payments.razorpaySignature.test.ts` pins the raw-bytes
behaviour explicitly.

Specific decisions:

- **Fail closed.** No webhook secret configured → 503, every delivery
  refused. A deployment that cannot verify must accept nothing.
- **Idempotent by primary key.** Razorpay's own `x-razorpay-event-id` is
  the primary key of `webhook_events`, inserted before the effect is
  applied. A replayed delivery loses the insert and returns 200 without
  re-applying anything. Duplicates answer 200, not 409 — Razorpay retries
  until it sees a 2xx, so a 409 would retry forever.
- **A webhook cannot create a payment.** An event for an unknown order is
  recorded and acknowledged, but writes nothing.
- **State transitions are conditioned on `pending`.** `confirmPayment` and
  `failPayment` both use `updateMany ... where status = 'pending'`, so a
  late duplicate cannot re-activate a booking the user has since cancelled.

The browser's Checkout success callback is deliberately *not* trusted. It
fires before the webhook arrives; `lib/checkout.ts` uses it only to start
polling our own record for the real verdict.

### Currency scope

`Region` gained an ISO 4217 `currency` (it previously stored only a display
symbol like `£`, which cannot drive a gateway call — several regions share
one). Real Razorpay handles **INR only**; all eight other regions keep the
mock.

This is not conservatism for its own sake. The app has 9 regions and the
provider hardcoded INR, so a UK learner paying "£38" would have been billed
₹38. Widening the set requires two independent things: international
payments enabled on the Razorpay account, and fixing the major→minor
conversion, which assumes two decimal places and is wrong for JPY (zero)
and KWD (three).

`GET /api/regions` now reports `paymentsLive` per region so the UI can say
which of the two a given booking will be, instead of claiming — as it did
everywhere until now — that no gateway is connected at all.

### Expiry

`instrumentation.ts` starts a 60-second sweep calling
`expirePendingPayments()`. It is safe to run in every replica concurrently
because each row is settled with a `pending`-conditioned `updateMany`, so
overlapping sweeps cannot double-release a seat. That property is what lets
this live in the app process rather than needing a leader-elected CronJob.

The sweep is also the safety net for crash-shaped failures: a process that
dies between reserving the slot and creating the order leaves exactly the
same pending row and is cleaned up the same way. This is why the
reservation carries its own deadline instead of relying on the request
handler to tidy up after itself.

## Consequences

**Better.** Money and bookings can no longer disagree. Earnings count only
cleared payments. Refunds work, because `providerRef` now holds a payment
id and is null until capture — it is structurally impossible to call the
refund endpoint with an order id.

**Worse.** More moving parts: a webhook endpoint, an event table, a
background sweep, and a client-side payment step. A seat can be held for up
to 15 minutes by someone who never pays.

**Unchanged.** Every region outside the gateway's scope behaves exactly as
before, and so does a deployment with no Razorpay keys set. The mock is
still the default and still the path the majority of tests exercise.

### Not covered

- **Payouts.** Still a ledger of what has been earned, not a payout
  processor. No bank transfer step exists.
- **Disputes and chargebacks.** Recorded in `webhook_events` if Razorpay
  sends them; no handler acts on them.
- **Partial refunds.** `refund()` refunds the full amount.
- **Proactive reconciliation.** `fetchPayment()` exists for asking Razorpay
  about a payment we were never told about, but nothing calls it on a
  schedule. The *reactive* case is handled — see "late captures" below —
  so this would only catch a delivery that never arrives at all.

### Late captures

A delivery can be lost or delayed past the 15-minute hold. By the time it
lands the reaper has failed the payment and released the seat, but the
money has moved — and because `confirmPayment` only acts on `pending`, the
event would otherwise be a silent no-op. The app would keep money it gave
nothing for.

`reclaimOrRefundLateCapture` resolves this to one of two honest outcomes:
if the seat is still available it is re-taken and the booking activated; if
it is gone the capture is recorded and refunded automatically. A refund
that itself fails leaves the row `completed` — the truthful state, since we
are holding that money — and logs at error level for manual follow-up.
Both paths are covered in `tests/payments.lifecycle.test.ts`.
