import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter, verifyLimiter, classNotesLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: `Test ${role}`, role });
  await verifyEmail(email);
  const userId = res.body.user.id as string;
  classNotesLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

async function verifiedInstructor(userId: string) {
  await prisma.instructorProfile.create({
    data: {
      userId, city: "Chennai", timezone: "IST", languages: "English", credential: "BFI 480",
      bio: "Test.", levels: ["beginner"],
      scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 3, enrolled: 0 }],
      rates: [{ region: "IN", one: 1000, grp: 500 }],
    },
  });
}

const DATE = "2026-08-10"; // a Monday, matching the slot + startDate
const notesUrl = (instrId: string) => `/instructors/${instrId}/occurrences/0/${DATE}/notes`;

async function setup(prefix: string) {
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
  const instructor = await signup(`${prefix}-instr@example.in`, "instructor");
  await verifiedInstructor(instructor.userId);
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
  const learner = await signup(`${prefix}-learn@example.in`);
  await request().post(`/instructors/${instructor.userId}/bookings`).set("Cookie", learner.cookie)
    .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: DATE });
  return { instructor, learner };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("class notes", () => {
  it("instructor gets a blank editable template; a learner sees nothing until it's published", async () => {
    const { instructor, learner } = await setup("cn-blank");

    classNotesLimiter.resetKey(instructor.userId);
    const iView = await request().get(notesUrl(instructor.userId)).set("Cookie", instructor.cookie);
    expect(iView.status).toBe(200);
    expect(iView.body).toMatchObject({ canEdit: true, exists: false, published: false });
    expect(iView.body.subject).toMatch(/2026-08-10/);

    classNotesLimiter.resetKey(learner.userId);
    const lView = await request().get(notesUrl(instructor.userId)).set("Cookie", learner.cookie);
    expect(lView.status).toBe(200);
    expect(lView.body).toMatchObject({ canEdit: false, exists: false });
  });

  it("instructor writes a draft (hidden), then publishes (visible), with parsed lists + action items", async () => {
    const { instructor, learner } = await setup("cn-write");

    classNotesLimiter.resetKey(instructor.userId);
    const draft = await request().put(notesUrl(instructor.userId)).set("Cookie", instructor.cookie).send({
      summary: "Defence against notrump",
      discussionPoints: "Fourth best from length\nTop of a sequence\n\nHold-up with the ace",
      learnings: "Length wins the race in NT",
      actionItems: [{ text: "Play 10 defence-trainer hands" }, { text: "" }, { text: "Re-read the hold-up section" }],
      published: false,
    });
    expect(draft.status).toBe(200);
    expect(draft.body.discussionPoints).toEqual(["Fourth best from length", "Top of a sequence", "Hold-up with the ace"]);
    expect(draft.body.actionItems).toEqual([{ text: "Play 10 defence-trainer hands" }, { text: "Re-read the hold-up section" }]);
    expect(draft.body.published).toBe(false);

    // learner still sees nothing (draft)
    classNotesLimiter.resetKey(learner.userId);
    const beforePub = await request().get(notesUrl(instructor.userId)).set("Cookie", learner.cookie);
    expect(beforePub.body.exists).toBe(false);
    expect(beforePub.body.summary).toBe("");

    // publish
    classNotesLimiter.resetKey(instructor.userId);
    await request().put(notesUrl(instructor.userId)).set("Cookie", instructor.cookie).send({
      summary: "Defence against notrump",
      discussionPoints: "Fourth best from length\nTop of a sequence",
      learnings: "Length wins the race in NT",
      actionItems: [{ text: "Play 10 defence-trainer hands" }],
      published: true,
    });

    classNotesLimiter.resetKey(learner.userId);
    const afterPub = await request().get(notesUrl(instructor.userId)).set("Cookie", learner.cookie);
    expect(afterPub.body.exists).toBe(true);
    expect(afterPub.body.canEdit).toBe(false);
    expect(afterPub.body.summary).toBe("Defence against notrump");
    expect(afterPub.body.discussionPoints).toEqual(["Fourth best from length", "Top of a sequence"]);
    expect(afterPub.body.actionItems).toEqual([{ text: "Play 10 defence-trainer hands" }]);

    // it appears in the learner's class-notes list
    classNotesLimiter.resetKey(learner.userId);
    const list = await request().get("/learners/me/class-notes").set("Cookie", learner.cookie);
    expect(list.body.notes).toHaveLength(1);
    expect(list.body.notes[0]).toMatchObject({ instructorId: instructor.userId, slotIndex: 0, date: DATE, summary: "Defence against notrump" });

    // and in the instructor's index
    classNotesLimiter.resetKey(instructor.userId);
    const iList = await request().get("/instructors/me/class-notes").set("Cookie", instructor.cookie);
    expect(iList.body.notes[0]).toMatchObject({ slotIndex: 0, date: DATE, published: true, hasContent: true });
  });

  it("a stranger can neither read nor write the notes", async () => {
    const { instructor } = await setup("cn-stranger");
    signupIpLimiter.resetKey("direct");
    verifyLimiter.resetKey("direct");
    const stranger = await signup("cn-stranger-x@example.in");

    classNotesLimiter.resetKey(stranger.userId);
    const read = await request().get(notesUrl(instructor.userId)).set("Cookie", stranger.cookie);
    expect(read.status).toBe(403);

    classNotesLimiter.resetKey(stranger.userId);
    const write = await request().put(notesUrl(instructor.userId)).set("Cookie", stranger.cookie).send({ summary: "hi" });
    expect(write.status).toBe(403);
  });

  it("a learner in the class cannot write the notes", async () => {
    const { instructor, learner } = await setup("cn-nowrite");
    classNotesLimiter.resetKey(learner.userId);
    const res = await request().put(notesUrl(instructor.userId)).set("Cookie", learner.cookie).send({ summary: "nope" });
    expect(res.status).toBe(403);
  });

  it("404s an occurrence that no booking covers", async () => {
    const { instructor } = await setup("cn-404");
    classNotesLimiter.resetKey(instructor.userId);
    const res = await request().get(`/instructors/${instructor.userId}/occurrences/0/2026-09-14/notes`).set("Cookie", instructor.cookie);
    // 2026-09-14 is a Monday but well past the 1-month term, so no booking covers it
    expect(res.status).toBe(404);
  });
});
