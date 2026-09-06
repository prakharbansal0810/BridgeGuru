import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";
import { verifyEmail } from "./helpers/verify";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const response = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: `Feedback ${role}`,
    role,
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(response), userId: response.body.user.id as string };
}

async function createInstructor(userId: string) {
  await prisma.instructorProfile.create({
    data: {
      userId,
      city: "Chennai",
      timezone: "IST",
      languages: "English",
      credential: "Test instructor",
      bio: "Teaches thoughtful Bridge decisions.",
      levels: ["beginner"],
      scheduleFrom: new Date("2020-01-01"),
      scheduleTo: new Date("2030-01-01"),
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 4, enrolled: 0 }],
      rates: [{ region: "IN", one: 1000, grp: 500 }],
    },
  });
}

async function book(learnerCookie: string, instructorId: string, startDate = "2020-01-06") {
  return request()
    .post(`/instructors/${instructorId}/bookings`)
    .set("Cookie", learnerCookie)
    .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate });
}

const feedback = {
  rating: 5,
  confidenceChange: "higher",
  pace: "about_right",
  renewalIntent: "likely",
  note: "Please use another opening-bid example next time.",
};

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST learner session feedback", () => {
  it("upserts feedback for a real completed occurrence and projects it to both participants", async () => {
    const instructor = await signup("feedback-instructor@example.in", "instructor");
    await createInstructor(instructor.userId);
    const learner = await signup("feedback-learner@example.in");
    const booking = await book(learner.cookie, instructor.userId);
    const bookingId = booking.body.booking.id as string;
    const path = `/learners/me/sessions/${bookingId}/0/2020-01-06/feedback`;

    const created = await request().post(path).set("Cookie", learner.cookie).send(feedback);
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject(feedback);

    const revised = await request().post(path).set("Cookie", learner.cookie).send({
      ...feedback,
      rating: 4,
      renewalIntent: "maybe",
      note: "A second opening-bid example would help.",
    });
    expect(revised.status).toBe(200);
    expect(await prisma.sessionFeedback.count()).toBe(1);

    const learnerView = await request().get("/learners/me/sessions").set("Cookie", learner.cookie);
    const learnerOccurrence = learnerView.body.sessions.find((item: { date: string }) => item.date === "2020-01-06");
    expect(learnerOccurrence.feedback).toMatchObject({ rating: 4, renewalIntent: "maybe" });
    expect(learnerOccurrence.feedbackEligible).toBe(true);

    const instructorView = await request().get("/instructors/me/occurrences").set("Cookie", instructor.cookie);
    const instructorOccurrence = instructorView.body.occurrences.find((item: { date: string }) => item.date === "2020-01-06");
    expect(instructorOccurrence.roster[0].feedback).toMatchObject({
      rating: 4,
      note: "A second opening-bid example would help.",
    });
  });

  it("rejects another learner, an invented occurrence, and invalid field values", async () => {
    const instructor = await signup("feedback-sec-instructor@example.in", "instructor");
    await createInstructor(instructor.userId);
    const owner = await signup("feedback-owner@example.in");
    const outsider = await signup("feedback-outsider@example.in");
    const booking = await book(owner.cookie, instructor.userId);
    const bookingId = booking.body.booking.id as string;

    const outsiderAttempt = await request()
      .post(`/learners/me/sessions/${bookingId}/0/2020-01-06/feedback`)
      .set("Cookie", outsider.cookie)
      .send(feedback);
    expect(outsiderAttempt.status).toBe(404);

    const invented = await request()
      .post(`/learners/me/sessions/${bookingId}/0/2020-01-07/feedback`)
      .set("Cookie", owner.cookie)
      .send(feedback);
    expect(invented.status).toBe(404);

    const invalid = await request()
      .post(`/learners/me/sessions/${bookingId}/0/2020-01-06/feedback`)
      .set("Cookie", owner.cookie)
      .send({ ...feedback, rating: 6 });
    expect(invalid.status).toBe(400);
  });

  it("rejects future sessions and sessions marked absent", async () => {
    const instructor = await signup("feedback-time-instructor@example.in", "instructor");
    await createInstructor(instructor.userId);
    const learner = await signup("feedback-time-learner@example.in");
    const futureBooking = await book(learner.cookie, instructor.userId, "2099-01-05");
    const future = await request()
      .post(`/learners/me/sessions/${futureBooking.body.booking.id}/0/2099-01-05/feedback`)
      .set("Cookie", learner.cookie)
      .send(feedback);
    expect(future.status).toBe(400);

    const pastBooking = await book(learner.cookie, instructor.userId);
    const bookingId = pastBooking.body.booking.id as string;
    await request().post("/instructors/me/attendance").set("Cookie", instructor.cookie).send({
      bookingId,
      slotIndex: 0,
      date: "2020-01-06",
      present: false,
    });
    const learnerView = await request().get("/learners/me/sessions").set("Cookie", learner.cookie);
    const absentOccurrence = learnerView.body.sessions.find((item: { date: string }) => item.date === "2020-01-06");
    expect(absentOccurrence.feedbackEligible).toBe(false);
    const absent = await request()
      .post(`/learners/me/sessions/${bookingId}/0/2020-01-06/feedback`)
      .set("Cookie", learner.cookie)
      .send(feedback);
    expect(absent.status).toBe(400);
  });

  it("requires an authenticated learner role", async () => {
    const instructor = await signup("feedback-role-instructor@example.in", "instructor");
    await createInstructor(instructor.userId);
    const learner = await signup("feedback-role-learner@example.in");
    const booking = await book(learner.cookie, instructor.userId);
    const path = `/learners/me/sessions/${booking.body.booking.id}/0/2020-01-06/feedback`;

    expect((await request().post(path).send(feedback)).status).toBe(401);
    expect((await request().post(path).set("Cookie", instructor.cookie).send(feedback)).status).toBe(403);
  });
});
