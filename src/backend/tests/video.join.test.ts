import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { signupIpLimiter } from "../src/middleware/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

const app = createApp();

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request(app).post("/auth/signup").send({
    email,
    password: "password1",
    displayName: `Test ${role}`,
    role,
  });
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
  signupIpLimiter.resetKey("::ffff:127.0.0.1");
  signupIpLimiter.resetKey("127.0.0.1");
  signupIpLimiter.resetKey("::1");
});

describe("GET /instructors/:userId/occurrences/:slotIndex/:date/join", () => {
  it("lets the instructor into their own class", async () => {
    const instructor = await signup("vinstr1@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("vlearn1@example.in");
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const res = await request(app)
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", instructor.cookie);

    expect(res.status).toBe(200);
    expect(res.body.isInstructor).toBe(true);
    expect(res.body.roomName).toMatch(/^BridgeOS-[0-9a-f]{32}$/);
    expect(res.body.roomUrl).toBe(`https://meet.jit.si/${res.body.roomName}`);
  });

  it("lets a learner booked into that occurrence in", async () => {
    const instructor = await signup("vinstr2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("vlearn2@example.in");
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const res = await request(app)
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", learner.cookie);

    expect(res.status).toBe(200);
    expect(res.body.isInstructor).toBe(false);
  });

  it("gives the exact same room name to the instructor and the booked learner", async () => {
    const instructor = await signup("vinstr3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("vlearn3@example.in");
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const instructorView = await request(app)
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", instructor.cookie);
    const learnerView = await request(app)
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
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", enrolledLearner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });
    const bystander = await signup("vlearn4@example.in");

    const res = await request(app)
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
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [1], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-12" });
    // Someone else IS booked into slot 0, so that occurrence is real —
    // this learner's own (different-slot) booking must not grant access to it.
    const otherLearner = await signup("vother5@example.in");
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", otherLearner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const res = await request(app)
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", learner.cookie);
    expect(res.status).toBe(403);
  });

  it("404s when no booking has an occurrence at that slot/date at all", async () => {
    const instructor = await signup("vinstr6@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request(app)
      .get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`)
      .set("Cookie", instructor.cookie);
    expect(res.status).toBe(404);
  });

  it("requires authentication", async () => {
    const instructor = await signup("vinstr7@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request(app).get(`/instructors/${instructor.userId}/occurrences/0/2026-08-10/join`);
    expect(res.status).toBe(401);
  });
});
