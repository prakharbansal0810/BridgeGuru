import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { prisma } from "@/lib/server/db";
// This file signs up two accounts per test, well past the production
// signupIpLimiter threshold across the whole file — same reset pattern
// tests/booking.instructor.test.ts uses so the limiter doesn't interfere
// with tests that aren't about rate limiting.
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { expirePendingPayments } from "@/lib/server/payments/paymentReaper";
import { getInstructorEarnings } from "@/lib/server/payments/paymentService";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

// End-to-end lifecycle of a real-gateway payment: reserve → order → webhook
// → confirm, plus every way that can go wrong. Razorpay's HTTP API is
// stubbed at fetch (no network, no account needed); the crypto is real, so
// signature handling is exercised for true rather than mocked past.

const KEY_ID = "rzp_test_lifecycle";
const KEY_SECRET = "secret_lifecycle";
const WEBHOOK_SECRET = "whsec_lifecycle";

/** Stubs the slice of Razorpay's REST API this flow touches. */
function stubRazorpay(opts: { failOrderCreation?: boolean } = {}) {
  let orderSeq = 0;
  const created: { amount: number; currency: string; receipt: string }[] = [];
  const refunded: { paymentId: string; amount: number }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = typeof url === "string" ? url : url.toString();
      const body = init?.body ? JSON.parse(init.body as string) : {};

      if (href.endsWith("/v1/orders")) {
        if (opts.failOrderCreation) return new Response("gateway down", { status: 502 });
        created.push({ amount: body.amount, currency: body.currency, receipt: body.receipt });
        orderSeq += 1;
        return Response.json({
          id: `order_stub${orderSeq}`,
          amount: body.amount,
          currency: body.currency,
          status: "created",
        });
      }
      if (/\/v1\/payments\/[^/]+\/refund$/.test(href)) {
        const paymentId = href.split("/v1/payments/")[1].split("/")[0];
        refunded.push({ paymentId, amount: body.amount });
        return Response.json({ id: "rfnd_stub", status: "processed" });
      }
      throw new Error(`unexpected fetch in test: ${href}`);
    })
  );

  return { created, refunded };
}

function webhookBody(event: string, entity: Record<string, unknown>) {
  return JSON.stringify({
    event,
    payload: { payment: { entity } },
  });
}

/** Posts a webhook exactly the way Razorpay would, signature and all. */
function postWebhook(raw: string, eventId: string, secret = WEBHOOK_SECRET) {
  const signature = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  return request()
    .post("/payments/razorpay/webhook")
    .set("x-razorpay-signature", signature)
    .set("x-razorpay-event-id", eventId)
    .send(JSON.parse(raw));
}

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: `Test ${role}`,
    role,
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function createVerifiedInstructor(userId: string) {
  await prisma.instructorProfile.create({
    data: {
      userId,
      city: "Chennai",
      timezone: "IST",
      languages: "English",
      credential: "BFI 480 master points",
      bio: "Test instructor bio.",
      levels: ["beginner"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 2, enrolled: 0 }],
      rates: [{ region: "IN", one: 1000, grp: 500 }],
      holidays: [],
    },
  });
}

async function seedRegions() {
  await prisma.region.createMany({
    data: [
      { code: "IN", name: "India", sym: "₹", currency: "INR", tz: 5.5 },
      { code: "GB", name: "UK & Europe", sym: "£", currency: "GBP", tz: 0 },
    ],
    skipDuplicates: true,
  });
}

function bookingPayload(region = "IN") {
  return {
    slotIndices: [0],
    termMonths: 1,
    paymentMethod: "Card",
    region,
    amount: 500,
    startDate: "2026-09-01",
  };
}

describe("real-gateway payment lifecycle", () => {
  beforeEach(async () => {
    await resetDb();
    signupIpLimiter.resetKey("direct");
    verifyLimiter.resetKey("direct");
    await seedRegions();
    process.env.RAZORPAY_KEY_ID = KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  it("reserves the slot and leaves the booking pending until the webhook confirms", async () => {
    const stub = stubRazorpay();
    const learner = await signup("pending-learner@example.in");
    const instructor = await signup("pending-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    expect(res.status).toBe(201);
    // The client needs everything Checkout requires, and nothing secret.
    expect(res.body.checkout).toMatchObject({ orderId: "order_stub1", keyId: KEY_ID, amount: 500, currency: "INR" });
    expect(JSON.stringify(res.body)).not.toContain(KEY_SECRET);

    const booking = await prisma.booking.findFirstOrThrow();
    expect(booking.status).toBe("pending_payment");

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.status).toBe("pending");
    expect(payment.providerOrderId).toBe("order_stub1");
    expect(payment.providerRef).toBeNull(); // no captured payment id yet
    expect(payment.expiresAt).not.toBeNull();

    // Razorpay is charged in minor units even though we store major ones.
    expect(stub.created[0]).toMatchObject({ amount: 50000, currency: "INR" });

    // The seat is held for the duration of the pending window.
    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((profile.slots as unknown as { enrolled: number }[])[0].enrolled).toBe(1);

    // ...and a pending payment is worth nothing to anyone's earnings.
    const earnings = await getInstructorEarnings(instructor.userId);
    expect(earnings.grossTotal).toBe(0);
  });

  it("activates the booking on a signature-verified capture", async () => {
    stubRazorpay();
    const learner = await signup("capture-learner@example.in");
    const instructor = await signup("capture-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    const res = await postWebhook(
      webhookBody("payment.captured", { id: "pay_captured1", order_id: "order_stub1", status: "captured" }),
      "evt_capture_1"
    );
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.status).toBe("completed");
    // The refundable id — a payment id, never the order id.
    expect(payment.providerRef).toBe("pay_captured1");
    expect(payment.capturedAt).not.toBeNull();

    const booking = await prisma.booking.findFirstOrThrow();
    expect(booking.status).toBe("active");

    const earnings = await getInstructorEarnings(instructor.userId);
    expect(earnings.grossTotal).toBe(500);
    expect(earnings.commissionTotal).toBe(50);
    expect(earnings.netTotal).toBe(450);
  });

  it("processes a replayed webhook exactly once", async () => {
    stubRazorpay();
    const learner = await signup("replay-learner@example.in");
    const instructor = await signup("replay-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    const raw = webhookBody("payment.captured", {
      id: "pay_replay1",
      order_id: "order_stub1",
      status: "captured",
    });
    const first = await postWebhook(raw, "evt_replay_1");
    const second = await postWebhook(raw, "evt_replay_1");

    // Razorpay retries until it sees a 2xx — a duplicate must be accepted,
    // not 409'd, or it will keep retrying forever.
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.webhookEvent.count()).toBe(1);
    const earnings = await getInstructorEarnings(instructor.userId);
    expect(earnings.grossTotal).toBe(500); // not 1000
  });

  it("rejects a webhook whose signature does not verify, changing nothing", async () => {
    stubRazorpay();
    const learner = await signup("forged-learner@example.in");
    const instructor = await signup("forged-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    const raw = webhookBody("payment.captured", { id: "pay_forged", order_id: "order_stub1", status: "captured" });
    const res = await postWebhook(raw, "evt_forged_1", "the-wrong-secret");

    expect(res.status).toBe(400);
    expect((await prisma.payment.findFirstOrThrow()).status).toBe("pending");
    expect((await prisma.booking.findFirstOrThrow()).status).toBe("pending_payment");
    expect(await prisma.webhookEvent.count()).toBe(0);
  });

  it("expires an abandoned checkout and gives the seat back", async () => {
    stubRazorpay();
    const learner = await signup("expire-learner@example.in");
    const instructor = await signup("expire-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    // Nobody paid; the window closes.
    const released = await expirePendingPayments(new Date(Date.now() + 60 * 60 * 1000));
    expect(released).toBe(1);

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.status).toBe("failed");
    expect(payment.failureReason).toBe("expired");

    const booking = await prisma.booking.findFirstOrThrow();
    // `expired`, not `cancelled` — an abandoned checkout is not a cancellation.
    expect(booking.status).toBe("expired");

    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((profile.slots as unknown as { enrolled: number }[])[0].enrolled).toBe(0);
  });

  it("does not expire a payment that was captured in the meantime", async () => {
    stubRazorpay();
    const learner = await signup("noexpire-learner@example.in");
    const instructor = await signup("noexpire-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());
    await postWebhook(
      webhookBody("payment.captured", { id: "pay_ok", order_id: "order_stub1", status: "captured" }),
      "evt_noexpire_1"
    );

    const released = await expirePendingPayments(new Date(Date.now() + 60 * 60 * 1000));
    expect(released).toBe(0);
    expect((await prisma.booking.findFirstOrThrow()).status).toBe("active");
  });

  it("releases the reservation when the gateway refuses to create an order", async () => {
    stubRazorpay({ failOrderCreation: true });
    const learner = await signup("orderfail-learner@example.in");
    const instructor = await signup("orderfail-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    expect(res.status).toBe(502);
    // No half-built reservation may survive a failed order creation.
    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((profile.slots as unknown as { enrolled: number }[])[0].enrolled).toBe(0);
    const booking = await prisma.booking.findFirst();
    expect(booking === null || booking.status === "expired").toBe(true);
  });

  it("marks the payment failed and frees the seat on payment.failed", async () => {
    stubRazorpay();
    const learner = await signup("failed-learner@example.in");
    const instructor = await signup("failed-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    const res = await postWebhook(
      webhookBody("payment.failed", {
        id: "pay_failed1",
        order_id: "order_stub1",
        status: "failed",
        error_description: "card declined",
      }),
      "evt_failed_1"
    );
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.status).toBe("failed");
    expect(payment.failureReason).toBe("card declined");
    expect((await prisma.booking.findFirstOrThrow()).status).toBe("expired");
    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((profile.slots as unknown as { enrolled: number }[])[0].enrolled).toBe(0);
  });

  // A webhook delivery can be lost or delayed past the hold window. By then
  // the reaper has failed the payment and released the seat — but Razorpay
  // has taken the money. Doing nothing here means silently keeping it.
  it("honours a capture that arrives after the reservation expired, if the seat is still free", async () => {
    stubRazorpay();
    const learner = await signup("late-learner@example.in");
    const instructor = await signup("late-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());

    await expirePendingPayments(new Date(Date.now() + 60 * 60 * 1000));
    expect((await prisma.booking.findFirstOrThrow()).status).toBe("expired");

    // ...and only now does the capture land.
    const res = await postWebhook(
      webhookBody("payment.captured", { id: "pay_late1", order_id: "order_stub1", status: "captured" }),
      "evt_late_1"
    );
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.status).toBe("completed");
    expect(payment.providerRef).toBe("pay_late1");
    // The learner paid, the seat was free — they get what they paid for.
    expect((await prisma.booking.findFirstOrThrow()).status).toBe("active");
    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((profile.slots as unknown as { enrolled: number }[])[0].enrolled).toBe(1);
  });

  it("refunds a late capture when the seat has since been taken", async () => {
    const stub = stubRazorpay();
    const learner = await signup("lost-learner@example.in");
    const instructor = await signup("lost-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    // Cap is 2 — fill it after the first learner's reservation expires.
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload());
    await expirePendingPayments(new Date(Date.now() + 60 * 60 * 1000));

    // Two other learners take both seats.
    for (const n of [1, 2]) {
      const other = await signup(`taker${n}-learner@example.in`);
      await request()
        .post(`/instructors/${instructor.userId}/bookings`)
        .set("cookie", other.cookie)
        .send(bookingPayload());
      await postWebhook(
        webhookBody("payment.captured", { id: `pay_taker${n}`, order_id: `order_stub${n + 1}`, status: "captured" }),
        `evt_taker_${n}`
      );
    }

    const res = await postWebhook(
      webhookBody("payment.captured", { id: "pay_lost1", order_id: "order_stub1", status: "captured" }),
      "evt_lost_1"
    );
    expect(res.status).toBe(200);

    // No seat to give, so the money goes straight back — never silently kept.
    expect(stub.refunded).toContainEqual({ paymentId: "pay_lost1", amount: 50000 });
    const payment = await prisma.payment.findFirstOrThrow({ where: { providerOrderId: "order_stub1" } });
    expect(payment.status).toBe("refunded");
    expect(payment.providerRef).toBe("pay_lost1");
  });

  it("ignores a capture for an order it has never heard of", async () => {
    stubRazorpay();
    const res = await postWebhook(
      webhookBody("payment.captured", { id: "pay_ghost", order_id: "order_never_seen", status: "captured" }),
      "evt_ghost_1"
    );
    // Accepted (so Razorpay stops retrying) but nothing is created from it —
    // a webhook must never be able to conjure a Payment row into existence.
    expect(res.status).toBe(200);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("keeps non-INR regions on the mock provider and settles them immediately", async () => {
    stubRazorpay();
    const learner = await signup("gbp-learner@example.in");
    const instructor = await signup("gbp-instructor@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("cookie", learner.cookie)
      .send(bookingPayload("GB"));

    expect(res.status).toBe(201);
    expect(res.body.checkout).toBeUndefined(); // nothing to pay through Razorpay
    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.provider).toBe("mock");
    expect(payment.status).toBe("completed");
    expect((await prisma.booking.findFirstOrThrow()).status).toBe("active");
  });
});
