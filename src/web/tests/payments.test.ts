import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

// Booking (which is what creates the payments this file tests) is gated by
// assertVerified (see lib/server/session.ts) — verify immediately so these
// tests exercise payment recording itself, not the gate (that's
// tests/verificationGate.test.ts's job).
async function signup(email: string, role: "learner" | "instructor" | "host" | "seeker" = "learner") {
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
      credential: "",
      bio: "Test instructor bio.",
      levels: ["beginner"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 2, enrolled: 0 }],
      rates: [{ region: "IN", one: 1000, grp: 500 }],
    },
  });
}

async function createVerifiedHost(userId: string) {
  await prisma.hostProfile.create({
    data: {
      userId,
      city: "Bengaluru",
      timezone: "IST",
      credential: "",
      bio: "Test host bio.",
      standard: "improver",
      system: "2/1 Game Force",
      modes: ["online"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Tue", start: 19, end: 20, cap: 1, enrolled: 0 }],
      rates: [{ region: "IN", fee: 400 }],
    },
  });
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST /payments/registration-fee", () => {
  it("records a completed payment with no commission split", async () => {
    const learner = await signup("payfee1@example.in");
    const res = await request()
      .post("/payments/registration-fee")
      .set("Cookie", learner.cookie)
      .send({ amount: 250, region: "IN" });

    expect(res.status).toBe(201);
    expect(res.body.payment.status).toBe("completed");
    expect(res.body.payment.purpose).toBe("registration_fee");
    expect(res.body.payment.commissionAmount).toBeNull();
    expect(res.body.payment.netAmount).toBeNull();
  });

  it("rejects a non-positive amount", async () => {
    const learner = await signup("payfee2@example.in");
    const res = await request()
      .post("/payments/registration-fee")
      .set("Cookie", learner.cookie)
      .send({ amount: 0, region: "IN" });
    expect(res.status).toBe(400); // caught by zod before it ever reaches the mock provider
  });

  it("requires authentication", async () => {
    const res = await request().post("/payments/registration-fee").send({ amount: 250, region: "IN" });
    expect(res.status).toBe(401);
  });
});

describe("instructor booking payment", () => {
  it("records a payment with 10% commission linked to the booking", async () => {
    const instructor = await signup("payinstr1@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("paylearn1@example.in");

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "UPI", amount: 2000, region: "IN" });

    expect(res.status).toBe(201);
    const bookingId = res.body.booking.id as string;

    const payment = await prisma.payment.findFirstOrThrow({ where: { bookingId } });
    expect(payment.amount).toBe(2000);
    expect(payment.commissionAmount).toBe(200); // 10%
    expect(payment.netAmount).toBe(1800);
    expect(payment.status).toBe("completed");
    expect(payment.purpose).toBe("instructor_booking");
    expect(payment.payerId).toBe(learner.userId);
    expect(payment.provider).toBe("mock"); // no RAZORPAY_KEY_ID/SECRET configured in tests
  });

  it("leaves no booking, payment, or slot-capacity change behind when the amount is invalid", async () => {
    // A negative amount never reaches chargeForBooking at all — zod rejects
    // it at the route (400) first, which is the practical guard today since
    // MockPaymentProvider's only failure mode is also "amount <= 0". A real
    // gateway integration would add genuine post-validation failure modes
    // (card declined, etc.) that exercise chargeForBooking's actual 402
    // path and roll back the same transaction from further in — this test
    // instead confirms the property that matters either way: an invalid
    // charge leaves zero trace, not a half-created booking.
    const instructor = await signup("payinstr2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("paylearn2@example.in");

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Netbanking", amount: -5, region: "IN" });
    expect(res.status).toBe(400);

    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    const slots = profile.slots as unknown as { enrolled: number }[];
    expect(slots[0]?.enrolled).toBe(0);
  });
});

describe("host booking payment", () => {
  it("records a payment with 10% commission linked to the host booking", async () => {
    const host = await signup("payhost1@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("payseeker1@example.in", "seeker");

    const res = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 1600, region: "IN" });

    expect(res.status).toBe(201);
    const hostBookingId = res.body.booking.id as string;

    const payment = await prisma.payment.findFirstOrThrow({ where: { hostBookingId } });
    expect(payment.amount).toBe(1600);
    expect(payment.commissionAmount).toBe(160);
    expect(payment.netAmount).toBe(1440);
  });
});

describe("earnings ledgers", () => {
  it("GET /instructors/me/earnings aggregates every completed booking payment", async () => {
    const instructor = await signup("payinstr3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learnerA = await signup("paylearnA3@example.in");

    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerA.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });

    const res = await request().get("/instructors/me/earnings").set("Cookie", instructor.cookie);
    expect(res.status).toBe(200);
    expect(res.body.earnings.grossTotal).toBe(1000);
    expect(res.body.earnings.commissionTotal).toBe(100);
    expect(res.body.earnings.netTotal).toBe(900);
    expect(res.body.earnings.payments).toHaveLength(1);
    expect(res.body.earnings.payments[0].payerName).toBe("Test learner");
  });

  it("GET /hosts/me/earnings aggregates every completed host booking payment", async () => {
    const host = await signup("payhost2@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("payseeker2@example.in", "seeker");

    await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 800, region: "IN" });

    const res = await request().get("/hosts/me/earnings").set("Cookie", host.cookie);
    expect(res.status).toBe(200);
    expect(res.body.earnings.grossTotal).toBe(800);
    expect(res.body.earnings.commissionTotal).toBe(80);
    expect(res.body.earnings.netTotal).toBe(720);
  });

  it("a non-instructor cannot read the instructor earnings endpoint", async () => {
    const learner = await signup("payoutsider1@example.in");
    const res = await request().get("/instructors/me/earnings").set("Cookie", learner.cookie);
    expect(res.status).toBe(403);
  });
});

describe("GET /payments/me", () => {
  it("lists only the signed-in user's own payments, most recent first", async () => {
    const learner = await signup("paymine1@example.in");
    await request().post("/payments/registration-fee").set("Cookie", learner.cookie).send({ amount: 250, region: "IN" });
    await request().post("/payments/registration-fee").set("Cookie", learner.cookie).send({ amount: 250, region: "IN" });

    const other = await signup("paymine2@example.in");
    await request().post("/payments/registration-fee").set("Cookie", other.cookie).send({ amount: 250, region: "IN" });

    const res = await request().get("/payments/me").set("Cookie", learner.cookie);
    expect(res.status).toBe(200);
    expect(res.body.payments).toHaveLength(2);
  });
});

describe("refund on booking cancellation", () => {
  it("refunds the linked payment when an instructor booking is cancelled", async () => {
    const instructor = await signup("payrefund-instr1@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("payrefund-learn1@example.in");

    const booking = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    const bookingId = booking.body.booking.id as string;

    const cancel = await request().post(`/learners/me/bookings/${bookingId}/cancel`).set("Cookie", learner.cookie);
    expect(cancel.status).toBe(204);

    const payment = await prisma.payment.findFirstOrThrow({ where: { bookingId } });
    expect(payment.status).toBe("refunded");
  });

  it("refunds the linked payment when a host booking is cancelled", async () => {
    const host = await signup("payrefund-host1@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("payrefund-seek1@example.in", "seeker");

    const booking = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 800, region: "IN" });
    const bookingId = booking.body.booking.id as string;

    const cancel = await request().post(`/seekers/me/bookings/${bookingId}/cancel`).set("Cookie", seeker.cookie);
    expect(cancel.status).toBe(204);

    const payment = await prisma.payment.findFirstOrThrow({ where: { hostBookingId: bookingId } });
    expect(payment.status).toBe("refunded");
  });

  it("cancellation still succeeds even if there's no completed payment to refund", async () => {
    // e.g. a booking created some other way with no Payment row — the
    // slot-freeing part of cancellation must not be blocked by a missing
    // or already-refunded payment (see refundPaymentForBooking's own doc
    // comment on why this never throws).
    const instructor = await signup("payrefund-instr2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("payrefund-learn2@example.in");

    const booking = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    const bookingId = booking.body.booking.id as string;
    await prisma.payment.deleteMany({ where: { bookingId } });

    const cancel = await request().post(`/learners/me/bookings/${bookingId}/cancel`).set("Cookie", learner.cookie);
    expect(cancel.status).toBe(204);
  });
});
