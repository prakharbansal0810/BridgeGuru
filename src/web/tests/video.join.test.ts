import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import crypto from "crypto";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";
import { BRAND_NAME } from "@/lib/brand";

// Booking (which is how a learner gets into an occurrence's roster) is
// gated by assertVerified (see lib/server/session.ts) — verify immediately
// so these tests exercise join access itself, not the gate (that's
// tests/verificationGate.test.ts's job).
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
    },
  });
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("GET /instructors/:userId/occurrences/:slotIndex/:date/join", () => {
  it("lets the instructor into their own class", async () => {
    const instructor = await signup("vinstr1@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("vlearn1@example.in");
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const res = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", instructor.cookie);

    expect(res.status).toBe(200);
    expect(res.body.isInstructor).toBe(true);
    expect(res.body.roomName).toMatch(new RegExp(`^${BRAND_NAME}-[0-9a-f]{32}$`));
    expect(res.body.roomUrl).toBe(`https://meet.jit.si/${res.body.roomName}`);
    // Without JaaS env vars set (the default test/dev state), this is the
    // plain meet.jit.si fallback — see jaasProvider.ts.
    expect(res.body.domain).toBe("meet.jit.si");
    expect(res.body.jwt).toBeNull();
    expect(res.body.mode).toBe("public_demo");
  });

  it("lets a learner booked into that occurrence in", async () => {
    const instructor = await signup("vinstr2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("vlearn2@example.in");
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const res = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", learner.cookie);

    expect(res.status).toBe(200);
    expect(res.body.isInstructor).toBe(false);
  });

  it("gives the exact same room name to the instructor and the booked learner", async () => {
    const instructor = await signup("vinstr3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("vlearn3@example.in");
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const instructorView = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", instructor.cookie);
    const learnerView = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", learner.cookie);

    expect(instructorView.body.roomName).toBe(learnerView.body.roomName);
  });

  it("refuses a learner who was never booked into this instructor's class", async () => {
    const instructor = await signup("vinstr4@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    // Someone else IS booked into this exact occurrence, so it's a real
    // class — the bystander is refused for lack of authorization (403), not
    // because the class doesn't exist (404, covered separately below).
    const enrolledLearner = await signup("venrolled4@example.in");
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", enrolledLearner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });
    const bystander = await signup("vlearn4@example.in");

    const res = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", bystander.cookie);
    expect(res.status).toBe(403);
  });

  it("refuses a learner booked into a different slot of the same instructor", async () => {
    const instructor = await signup("vinstr5@example.in", "instructor");
    await prisma.instructorProfile.create({
      data: {
        userId: instructor.userId,
        city: "Chennai",
        timezone: "IST",
        languages: "English",
        credential: "",
        bio: "bio",
        levels: ["beginner"],
        scheduleFrom: new Date("2026-08-01"),
        scheduleTo: new Date("2027-02-01"),
        slots: [
          { day: "Mon", start: 18, end: 20, fmt: "group", cap: 2, enrolled: 0 },
          { day: "Wed", start: 10, end: 11, fmt: "1to1", cap: 1, enrolled: 0 },
        ],
        rates: [{ region: "IN", one: 1000, grp: 500 }],
      },
    });
    const learner = await signup("vlearn5@example.in");
    // Booked into slot 1 (Wed), not slot 0 (Mon).
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [1], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-12" });
    // Someone else IS booked into slot 0, so that occurrence is real —
    // this learner's own (different-slot) booking must not grant access to it.
    const otherLearner = await signup("vother5@example.in");
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", otherLearner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const res = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", learner.cookie);
    expect(res.status).toBe(403);
  });

  it("404s when no booking has an occurrence at that slot/date at all", async () => {
    const instructor = await signup("vinstr6@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request()
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", instructor.cookie);
    expect(res.status).toBe(404);
  });

  it("requires authentication", async () => {
    const instructor = await signup("vinstr7@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request().get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`);
    expect(res.status).toBe(401);
  });

  describe("with JaaS configured", () => {
    const ORIGINAL_ENV = { ...process.env };

    afterEach(() => {
      process.env = { ...ORIGINAL_ENV };
    });

    it("returns an 8x8.vc room and a JWT instead of the meet.jit.si fallback", async () => {
      const { privateKey } = crypto.generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs1", format: "pem" },
      });
      process.env.JAAS_APP_ID = "vpaas-magic-cookie-test";
      process.env.JAAS_API_KEY_ID = "test-kid";
      process.env.JAAS_PRIVATE_KEY = privateKey;

      const instructor = await signup("vinstr8@example.in", "instructor");
      await createVerifiedInstructor(instructor.userId);
      const learner = await signup("vlearn8@example.in");
      await request()
        .post(`/instructors/${instructor.userId}/bookings`)
        .set("Cookie", learner.cookie)
        .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

      const res = await request()
        .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
        .set("Cookie", instructor.cookie);

      expect(res.status).toBe(200);
      expect(res.body.domain).toBe("8x8.vc");
      expect(res.body.roomName).toBe(`vpaas-magic-cookie-test/${res.body.roomName.split("/")[1]}`);
      expect(typeof res.body.jwt).toBe("string");
      expect(res.body.roomUrl).toBe(`https://8x8.vc/${res.body.roomName}`);
    });
  });
});
