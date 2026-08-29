# ADR-004: Pilot mode — a payments kill switch and admin-vouched verification

**Status:** Accepted
**Date:** 2026-08-29
**Builds on:** ADR-003 (real payments)

## Context

BridgeGuru went live on 2026-08-28 with real Razorpay payments for INR
(ADR-003). The immediate next step is a pilot with a small set of invited
testers, before any real customer traffic.

Two things blocked that, and only the first was obvious:

1. **Bookings charge real money.** A tester completing the booking flow is
   genuinely debited on a live merchant account.
2. **Testers cannot get past signup at all.** No email or SMS provider is
   configured on the deployment, so `ConsoleStubEmailProvider` writes the
   verification link to the server log instead of sending it. The tester
   never receives it, never verifies, and `assertVerified` then refuses
   every booking with a 403.

A payments bypass alone would have fixed nothing: testers would still have
been stuck at verification.

Worth recording, because it shaped the scope: **the registration fee is not
enforced anywhere.** It writes a `Payment` row and the UI says the account
is active, but no server-side check requires it. Only *booking* payments are
a real barrier.

## Decision

### Payments: one environment variable, not a per-user flag

`PAYMENTS_MODE=simulated` forces `getPaymentProvider()` to return the mock,
checked before credentials or currency.

A per-user "tester" flag was considered and rejected. There are two accounts
on the system and no customers transacting, so an allowlist would be
machinery guarding a situation that does not exist. If real customers and
testers ever need to coexist, that flag becomes the right answer — but
adding it now would be paying for it early.

Two properties this buys:

- **The live credentials stay in place, verified and working.** Going to
  production is deleting one line from the manifest, not re-adding secrets
  and re-testing a webhook under time pressure.
- **The UI tells the truth for free.** `/api/regions` reports `paymentsLive`
  per region, and the booking panel already says *"Payments aren't live for
  this region yet"* when false. During the pilot that becomes accurate with
  no copy changes, so testers are never misled about being charged.

The comparison is against the exact string `"simulated"`. Anything else —
`"true"`, `"mock"`, `"SIMULATED"` — is ignored and leaves payments on. The
asymmetry is deliberate: a typo in a production manifest must be inert, not
a silent outage where every booking is quietly free. Pinned by a test.

### Verification: an admin vouches, rather than an email round-trip

`PATCH /api/admin/users/:id` accepts `{"verified": true}`, stamping
`emailVerifiedAt` (or `phoneVerifiedAt` for a phone-only account). The admin
accounts screen shows an `unverified` badge and a **Mark verified** button
on exactly those accounts.

Testers self-register and choose their own password, so no credentials are
distributed. Backend user *creation* was the alternative; it needs password
hashing and role-assignment UI, and would mean handing out passwords.

The field is `true`-only — this endpoint can grant verification, never
revoke it. Un-verifying would be a way to silently lock a real user out, and
no operator workflow needs it.

## Consequences

**Better.** A pilot can run end to end with no money moving and no email
provider. The production cutover is a one-line change against credentials
already proven working.

**Worse.** Two ways to become verified now exist, one of which bypasses a
security control. It is admin-gated and audited by the same `requireRole`
as every other admin route, but it is a real widening of trust.

**Unchanged.** With `PAYMENTS_MODE` unset, behaviour is exactly ADR-003.

### Not covered

- **A real email provider.** This is a stopgap, not a substitute:
  `SENDGRID_API_KEY` is still needed before production, and sender-domain
  authentication takes time to propagate, so it should be started early.
- **Per-user payment bypass**, for a mixed pilot/production population.
- **Any change to the fee's (non-)enforcement.** Noted above as a finding,
  deliberately left alone.
