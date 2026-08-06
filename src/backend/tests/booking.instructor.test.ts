import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
// This file signs up far more than 10 accounts (the production signupIpLimiter
// threshold) across its test cases — resetting the limiter's key for the
// loopback address between tests is the same pattern auth.rateLimit.test.ts
// establishes for testing the limiter itself; here it's just so the limiter
// doesn't interfere with tests that aren't about rate limiting at all.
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

/** Creates a verified InstructorProfile directly (bypassing the apply/approve flow — already covered in marketplace.instructor.test.ts). */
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
      slots: [
        { day: "Mon", start: 18, end: 20, fmt: "group", cap: 2, enrolled: 0 },
        { day: "Wed", start: 10, end: 11, fmt: "1to1", cap: 1, enrolled: 0 },
      ],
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

describe("POST /instructors/:userId/bookings", () => {
  it("creates a booking and increments the slot's enrolled count", async () => {
    const instructor = await signup("instr1@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learner1@example.in");

    const res = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    expect(res.status).toBe(201);
    expect(res.body.booking.totalSessions).toBe(4); // 1 slot * 1 month * 4 weeks
    expect(res.body.booking.perWeek).toBe(1);

    const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    const slots = profile.slots as unknown as { enrolled: number }[];
    expect(slots[0]?.enrolled).toBe(1);
  });

  it("supports booking multiple slots in one call", async () => {
    const instructor = await signup("instr2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learner2@example.in");

    const res = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0, 1], termMonths: 2, paymentMethod: "Card", amount: 1000, region: "IN" });

    expect(res.status).toBe(201);
    expect(res.body.booking.perWeek).toBe(2);
    expect(res.body.booking.totalSessions).toBe(16); // 2 slots * 2 months * 4 weeks
  });

  it("refuses to overbook a full slot", async () => {
    const instructor = await signup("instr3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId); // slot 1 (Wed 1:1) has cap 1
    const learnerA = await signup("learnerA3@example.in");
    const learnerB = await signup("learnerB3@example.in");

    const first = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerA.cookie)
      .send({ slotIndices: [1], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerB.cookie)
      .send({ slotIndices: [1], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(second.status).toBe(409);
  });

  it("rejects a nonexistent slot index", async () => {
    const instructor = await signup("instr4@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learner4@example.in");

    const res = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [99], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(400);
  });

  it("404s against an instructor with no verified profile", async () => {
    const instructor = await signup("instr5@example.in", "instructor"); // never verified
    const learner = await signup("learner5@example.in");

    const res = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(404);
  });

  it("requires authentication", async () => {
    const instructor = await signup("instr6@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);

    const res = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(401);
  });
});

describe("GET /instructors/me/occurrences and /learners/me/sessions", () => {
  it("computes the same dated occurrences on both the instructor and learner side", async () => {
    const instructor = await signup("instr7@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learner7@example.in");

    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const instructorView = await request(app).get("/instructors/me/occurrences").set("Cookie", instructor.cookie);
    expect(instructorView.status).toBe(200);
    expect(instructorView.body.occurrences).toHaveLength(4); // 1 month * 4 weeks
    expect(instructorView.body.occurrences[0].roster).toHaveLength(1);
    expect(instructorView.body.occurrences[0].roster[0].learnerId).toBe(learner.userId);

    const learnerView = await request(app).get("/learners/me/sessions").set("Cookie", learner.cookie);
    expect(learnerView.status).toBe(200);
    expect(learnerView.body.sessions).toHaveLength(4);
    expect(learnerView.body.sessions[0].instructorId).toBe(instructor.userId);
  });

  it("groups two learners in the same group slot into one occurrence roster", async () => {
    const instructor = await signup("instr8@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId); // slot 0 (Mon group) has cap 2
    const learnerA = await signup("learnerA8@example.in");
    const learnerB = await signup("learnerB8@example.in");

    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerA.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });
    await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerB.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });

    const view = await request(app).get("/instructors/me/occurrences").set("Cookie", instructor.cookie);
    expect(view.body.occurrences).toHaveLength(4);
    expect(view.body.occurrences[0].roster).toHaveLength(2);
  });
});

describe("POST /instructors/me/attendance", () => {
  it("marks and persists attendance for a past occurrence", async () => {
    const instructor = await signup("instr9@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learner9@example.in");

    const bookingRes = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2020-01-06" }); // long past
    const bookingId = bookingRes.body.booking.id as string;

    const occ = await request(app).get("/instructors/me/occurrences").set("Cookie", instructor.cookie);
    const firstDate = occ.body.occurrences[0].date as string;

    const mark = await request(app)
      .post("/instructors/me/attendance")
      .set("Cookie", instructor.cookie)
      .send({ bookingId, slotIndex: 0, date: firstDate, present: true });
    expect(mark.status).toBe(204);

    const attendanceRow = await prisma.attendance.findFirst({ where: { bookingId } });
    expect(attendanceRow?.present).toBe(true);
  });

  it("refuses to mark attendance for a future occurrence", async () => {
    const instructor = await signup("instr10@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learner10@example.in");

    const bookingRes = await request(app)
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2099-01-01" });
    const bookingId = bookingRes.body.booking.id as string;

    const mark = await request(app)
      .post("/instructors/me/attendance")
      .set("Cookie", instructor.cookie)
      .send({ bookingId, slotIndex: 0, date: "2099-01-05", present: true });
    expect(mark.status).toBe(400);
  });

  it("refuses to mark attendance for another instructor's booking", async () => {
    const instructorA = await signup("instr11a@example.in", "instructor");
    await createVerifiedInstructor(instructorA.userId);
    const instructorB = await signup("instr11b@example.in", "instructor");
    await createVerifiedInstructor(instructorB.userId);
    const learner = await signup("learner11@example.in");

    const bookingRes = await request(app)
      .post(`/instructors/${instructorA.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2020-01-06" });
    const bookingId = bookingRes.body.booking.id as string;

    const mark = await request(app)
      .post("/instructors/me/attendance")
      .set("Cookie", instructorB.cookie)
      .send({ bookingId, slotIndex: 0, date: "2020-01-06", present: true });
    expect(mark.status).toBe(404);
  });
});
