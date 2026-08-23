import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string, role: "learner" | "instructor") {
  const response = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role });
  return { cookie: getSessionCookie(response), userId: response.body.user.id as string };
}

async function setupClass() {
  const instructor = await signup("assignment-instructor@example.in", "instructor");
  const learner = await signup("assignment-learner@example.in", "learner");
  await prisma.instructorProfile.create({ data: {
    userId: instructor.userId, city: "Chennai", timezone: "IST", languages: "English", credential: "Test instructor", bio: "Teaches beginners.", levels: ["beginner"],
    scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01"),
    slots: [{ day: "Mon", start: 18, end: 19, fmt: "1to1", cap: 1, enrolled: 1 }], rates: [{ region: "IN", one: 1000, grp: 0 }],
  } });
  const booking = await prisma.booking.create({ data: {
    learnerId: learner.userId, instructorId: instructor.userId, slotIndices: [0], format: "1to1", perWeek: 1, termMonths: 1, totalSessions: 4,
    paymentMethod: "Test", region: "IN", startDate: new Date("2026-08-24"), status: "active",
  } });
  const lesson = await request().post("/instructor-lessons").set("Cookie", instructor.cookie).send({ level: "beginner", objective: "Explain tricks and following suit", durationMinutes: 30 });
  return { instructor, learner, booking, lesson: lesson.body };
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("instructor lesson assignments", () => {
  it("pins a saved revision to a real booked occurrence and hides instructor notes from the learner", async () => {
    const { instructor, learner, booking, lesson } = await setupClass();
    const assigned = await request().post(`/instructor-lessons/${lesson.id}/assign`).set("Cookie", instructor.cookie).send({ bookingId: booking.id, slotIndex: 0, occurrenceDate: "2026-08-24" });
    expect(assigned.status).toBe(201);
    expect(assigned.body.lesson.revisionNumber).toBe(1);
    expect(assigned.body.lesson.document.sections[0]).not.toHaveProperty("instructorNote");

    const learnerList = await request().get("/learners/me/lessons").set("Cookie", learner.cookie);
    expect(learnerList.status).toBe(200);
    expect(learnerList.body.assignments).toHaveLength(1);
    expect(learnerList.body.assignments[0].lesson.revisionId).toBe(lesson.revision.id);

    const revisedDocument = { ...lesson.revision.document, title: "A later instructor revision" };
    await request().patch(`/instructor-lessons/${lesson.id}`).set("Cookie", instructor.cookie).send({ document: revisedDocument });
    const stillPinned = await request().get("/learners/me/lessons").set("Cookie", learner.cookie);
    expect(stillPinned.body.assignments[0].lesson.revisionNumber).toBe(1);
    expect(stillPinned.body.assignments[0].lesson.document.title).not.toBe("A later instructor revision");
  });

  it("completes an assignment, records reflection and advances reviewed foundation progress", async () => {
    const { instructor, learner, booking, lesson } = await setupClass();
    const assigned = await request().post(`/instructor-lessons/${lesson.id}/assign`).set("Cookie", instructor.cookie).send({ bookingId: booking.id, slotIndex: 0, occurrenceDate: "2026-08-24" });
    const completed = await request().patch(`/learners/me/lessons/${assigned.body.id}`).set("Cookie", learner.cookie).send({ reflection: "I now count the cards in each trick." });
    expect(completed.status).toBe(200);
    expect(completed.body.status).toBe("completed");
    expect(completed.body.reflection).toContain("count the cards");
    const versions = lesson.revision.document.sections.map((section: { conceptVersionId: string }) => section.conceptVersionId);
    const progress = await prisma.foundationProgress.findMany({ where: { learnerId: learner.userId, conceptVersionId: { in: versions } } });
    expect(progress).toHaveLength(new Set(versions).size);
    expect(progress.every((row) => row.completedAt != null)).toBe(true);
    const instructorList = await request().get("/instructor-lessons/assignments").set("Cookie", instructor.cookie);
    expect(instructorList.body.assignments[0].status).toBe("completed");
    expect(instructorList.body.assignments[0].reflection).toContain("count the cards");
  });

  it("enforces occurrence, draft, booking and learner ownership boundaries", async () => {
    const { instructor, learner, booking, lesson } = await setupClass();
    const otherLearner = await signup("assignment-other-learner@example.in", "learner");
    const otherInstructor = await signup("assignment-other-instructor@example.in", "instructor");
    const invalidDate = await request().post(`/instructor-lessons/${lesson.id}/assign`).set("Cookie", instructor.cookie).send({ bookingId: booking.id, slotIndex: 0, occurrenceDate: "2026-08-25" });
    expect(invalidDate.status).toBe(404);
    expect((await request().post(`/instructor-lessons/${lesson.id}/assign`).set("Cookie", otherInstructor.cookie).send({ bookingId: booking.id, slotIndex: 0, occurrenceDate: "2026-08-24" })).status).toBe(404);
    const assigned = await request().post(`/instructor-lessons/${lesson.id}/assign`).set("Cookie", instructor.cookie).send({ bookingId: booking.id, slotIndex: 0, occurrenceDate: "2026-08-24" });
    expect((await request().patch(`/learners/me/lessons/${assigned.body.id}`).set("Cookie", otherLearner.cookie).send({ reflection: "Not mine" })).status).toBe(404);
    expect((await request().get("/learners/me/lessons").set("Cookie", learner.cookie)).body.assignments).toHaveLength(1);
    expect((await request().get("/learners/me/lessons").set("Cookie", otherLearner.cookie)).body.assignments).toHaveLength(0);
  });
});
