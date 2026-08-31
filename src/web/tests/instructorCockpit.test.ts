import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter, instructorCockpitLimiter, weaknessProfileLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string, role: "learner" | "instructor") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function coachAndStudent() {
  const instructor = await signup("cockpit-coach@example.in", "instructor");
  const learner = await signup("cockpit-student@example.in", "learner");
  await prisma.instructorProfile.create({ data: { userId: instructor.userId, city: "Chennai", timezone: "IST", languages: "English", credential: "Test", bio: "Teaches.", levels: ["improver"], scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01"), slots: [{ day: "Mon", start: 18, end: 19, fmt: "1to1", cap: 1, enrolled: 1 }], rates: [{ region: "IN", one: 1000, grp: 0 }] } });
  await prisma.booking.create({ data: { learnerId: learner.userId, instructorId: instructor.userId, slotIndices: [0], format: "1to1", perWeek: 1, termMonths: 1, totalSessions: 4, paymentMethod: "Test", region: "IN", startDate: new Date("2026-08-24"), status: "active" } });
  instructorCockpitLimiter.resetKey(instructor.userId);
  weaknessProfileLimiter.resetKey(learner.userId);
  return { instructor, learner };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("instructor cockpit", () => {
  it("gates non-instructors", async () => {
    const learner = await signup("cockpit-nl@example.in", "learner");
    expect((await request().get("/instructors/me/cockpit").set("Cookie", learner.cookie)).status).toBe(403);
  });

  it("returns an empty roster with the principle total before any student books", async () => {
    const instructor = await signup("cockpit-empty@example.in", "instructor");
    instructorCockpitLimiter.resetKey(instructor.userId);
    const roster = await request().get("/instructors/me/cockpit").set("Cookie", instructor.cookie);
    expect(roster.status).toBe(200);
    expect(roster.body.students).toEqual([]);
    expect(roster.body.totalPrinciples).toBeGreaterThan(0);
  });

  it("lists active students with at-a-glance rollups and their weakness profile", async () => {
    const { instructor, learner } = await coachAndStudent();

    const roster = await request().get("/instructors/me/cockpit").set("Cookie", instructor.cookie);
    expect(roster.status).toBe(200);
    expect(roster.body.students).toHaveLength(1);
    expect(roster.body.totalPrinciples).toBeGreaterThan(0);
    expect(roster.body.students[0]).toMatchObject({
      learnerId: learner.userId,
      principlesStarted: 0,
      principlesKnown: 0,
      reviewsDue: 0,
      rushBest: 0,
      drillsSent: 0,
      drillsCompleted: 0,
      lastActive: null,
    });

    const detail = await request().get(`/instructors/me/cockpit/${learner.userId}`).set("Cookie", instructor.cookie);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ learnerId: learner.userId });
    expect(detail.body.profile.cardPlay).toBeTruthy();
    expect(Array.isArray(detail.body.assignable)).toBe(true);
    expect(Array.isArray(detail.body.sent)).toBe(true);
  }, 60000);

  it("404s a learner who is not an active student", async () => {
    const { instructor } = await coachAndStudent();
    const stranger = await signup("cockpit-stranger@example.in", "learner");
    expect((await request().get(`/instructors/me/cockpit/${stranger.userId}`).set("Cookie", instructor.cookie)).status).toBe(404);
    expect((await request().post(`/instructors/me/cockpit/${stranger.userId}/assign`).set("Cookie", instructor.cookie).send({ theme: "finesse-wrong-card" })).status).toBe(404);
  });

  it("sends a guided drill with a note that the student sees in the replay and on /improve", async () => {
    const { instructor, learner } = await coachAndStudent();

    const sent = await request()
      .post(`/instructors/me/cockpit/${learner.userId}/assign`)
      .set("Cookie", instructor.cookie)
      .send({ theme: "finesse-wrong-card", note: "Lead from the closed hand here." });
    expect(sent.status).toBe(200);
    const assignmentId = sent.body.assignmentId as string;

    // The learner opens it: guided, pre-played, coach note attached.
    const view = await request().get(`/practice-assignments/${assignmentId}`).set("Cookie", learner.cookie);
    expect(view.status).toBe(200);
    expect(view.body.origin).toBe("coach_drill");
    expect(view.body.coachNote).toBe("Lead from the closed hand here.");
    expect(view.body.status).toBe("in_progress");
    expect(["N", "S"]).toContain(view.body.turn);

    // It shows on the learner's /improve as an instructor drill.
    weaknessProfileLimiter.resetKey(learner.userId);
    const improve = await request().get("/improve").set("Cookie", learner.cookie);
    expect(improve.body.coachDrills).toEqual(
      expect.arrayContaining([expect.objectContaining({ assignmentId, coachNote: "Lead from the closed hand here.", status: "in_progress" })]),
    );

    // And the cockpit reflects it as sent, not yet done.
    instructorCockpitLimiter.resetKey(instructor.userId);
    const roster = await request().get("/instructors/me/cockpit").set("Cookie", instructor.cookie);
    expect(roster.body.students[0]).toMatchObject({ drillsSent: 1, drillsCompleted: 0 });

    // Play the one decision → completes → counts as done.
    const legal = new Set(view.body.legalCardKeys as string[]);
    const card = (view.body.hands[view.body.turn] as Array<{ suit: string; rank: number }>).find((c) => legal.has(`${c.suit}${c.rank}`));
    const done = await request().post(`/practice-assignments/${assignmentId}/play`).set("Cookie", learner.cookie).send({ seat: view.body.turn, card });
    expect(done.body.status).toBe("completed");

    instructorCockpitLimiter.resetKey(instructor.userId);
    const roster2 = await request().get("/instructors/me/cockpit").set("Cookie", instructor.cookie);
    expect(roster2.body.students[0]).toMatchObject({ drillsSent: 1, drillsCompleted: 1 });
  }, 90000);

  it("rejects an unknown weakness and an over-long note", async () => {
    const { instructor, learner } = await coachAndStudent();
    expect((await request().post(`/instructors/me/cockpit/${learner.userId}/assign`).set("Cookie", instructor.cookie).send({ theme: "no-such-theme" })).status).toBe(400);
    expect((await request().post(`/instructors/me/cockpit/${learner.userId}/assign`).set("Cookie", instructor.cookie).send({ theme: "finesse-wrong-card", note: "x".repeat(401) })).status).toBe(400);
  });
});
