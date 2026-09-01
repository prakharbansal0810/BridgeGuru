import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { prisma } from "@/lib/server/db";
import { puzzleCreateLimiter, puzzleSolveLimiter, signupIpLimiter, instructorCockpitLimiter } from "@/lib/server/rateLimit";
import { importDeal } from "@/lib/server/bridge/handImport";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role });
  const userId = res.body.user.id as string;
  puzzleCreateLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

/** A concrete 3NT deal as a full Deal object — West on opening lead is a real
 *  many-card decision, so an empty play log + seat "W" makes a valid puzzle. */
function sampleDeal() {
  const imp = importDeal({
    format: "fields",
    fields: { n: "AQ742.K6.QJ7.T83", e: "KJ9.QJ97.A62.AK6", s: "T85.A854.KT9.QJ5", w: "63.T32.8543.9742", contract: "3NT", declarer: "S" },
  });
  return { hands: imp.hands, contract: imp.contract, dummy: imp.dummy, openingLeader: imp.openingLeader, decisionPoint: { type: "finesse", suit: "S" } };
}

/** Make instructor `coach` an active teacher of learner `student`. */
async function book(instructorId: string, learnerId: string) {
  await prisma.instructorProfile.create({ data: { userId: instructorId, city: "Chennai", timezone: "IST", languages: "English", credential: "T", bio: "Teaches.", levels: ["improver"], scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01"), slots: [{ day: "Mon", start: 18, end: 19, fmt: "1to1", cap: 1, enrolled: 1 }], rates: [{ region: "IN", one: 1000, grp: 0 }] } });
  await prisma.booking.create({ data: { learnerId, instructorId, slotIndices: [0], format: "1to1", perWeek: 1, termMonths: 1, totalSessions: 4, paymentMethod: "T", region: "IN", startDate: new Date("2026-08-24"), status: "active" } });
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  puzzleSolveLimiter.resetKey("direct");
});

describe("shareable puzzles", () => {
  it("generates a puzzle, serves it publicly without the answer, and grades a solve", async () => {
    const { cookie } = await signup("puz-gen@example.in");

    const created = await request().post("/puzzles/generate").set("Cookie", cookie).send({ mode: "declarer" });
    expect(created.status).toBe(200);
    const slug = created.body.puzzle.slug as string;
    expect(slug).toMatch(/^[a-z0-9]{8}$/);
    // the creator's response carries the answer
    expect(Array.isArray(created.body.puzzle.bestCards)).toBe(true);
    expect(created.body.puzzle.bestCards.length).toBeGreaterThan(0);

    // public GET — no auth, no answer
    const pub = await request().get(`/puzzles/${slug}`);
    expect(pub.status).toBe(200);
    expect(pub.body).not.toHaveProperty("bestCards");
    expect(pub.body.legalCardKeys.length).toBeGreaterThan(1);
    expect(pub.body.yourHand.length).toBeGreaterThan(0);

    // solve with a legal card — public, no auth
    const answer = created.body.puzzle.bestCards[0] as string;
    const card = { suit: answer[0], rank: Number(answer.slice(1)) };
    const solved = await request().post(`/puzzles/${slug}/solve`).send({ card });
    expect(solved.status).toBe(200);
    expect(solved.body.correct).toBe(true);
    expect(Array.isArray(solved.body.bestCards)).toBe(true);

    // a wrong (but legal) card is graded false and costs tricks
    const wrongKey = pub.body.legalCardKeys.find((k: string) => !created.body.puzzle.bestCards.includes(k));
    if (wrongKey) {
      const wrong = await request().post(`/puzzles/${slug}/solve`).send({ card: { suit: wrongKey[0], rank: Number(wrongKey.slice(1)) } });
      expect(wrong.body.correct).toBe(false);
      expect(wrong.body.tricksLost).toBeGreaterThanOrEqual(1);
    }

    // counters moved
    const mine = await request().get("/puzzles").set("Cookie", cookie);
    const row = mine.body.puzzles.find((p: { slug: string }) => p.slug === slug);
    expect(row.solveCount).toBeGreaterThanOrEqual(1);
    expect(row.solvedCount).toBeGreaterThanOrEqual(1);
  }, 90000);

  it("404s an unknown slug and rejects an illegal solve card", async () => {
    expect((await request().get("/puzzles/nope0000")).status).toBe(404);
    expect((await request().post("/puzzles/nope0000/solve").send({ card: { suit: "S", rank: 2 } })).status).toBe(404);

    const { cookie } = await signup("puz-404@example.in");
    const created = await request().post("/puzzles/generate").set("Cookie", cookie).send({ mode: "declarer" });
    const slug = created.body.puzzle.slug as string;
    // ♠2 is very unlikely to be legal at the decision; if it is, this still shouldn't 500
    const res = await request().post(`/puzzles/${slug}/solve`).send({ card: { suit: "S", rank: 2 } });
    expect([200, 400]).toContain(res.status);
  }, 90000);

  it("requires a login to create and lists only your own", async () => {
    expect((await request().post("/puzzles/generate").send({ mode: "declarer" })).status).toBe(401);
    const a = await signup("puz-a@example.in");
    const b = await signup("puz-b@example.in");
    await request().post("/puzzles/generate").set("Cookie", a.cookie).send({ mode: "declarer" });
    expect((await request().get("/puzzles").set("Cookie", b.cookie)).body.puzzles).toHaveLength(0);
    expect((await request().get("/puzzles").set("Cookie", a.cookie)).body.puzzles).toHaveLength(1);
  }, 90000);

  it("creates a one-decision puzzle from a deal + play log", async () => {
    const { cookie } = await signup("puz-make@example.in");
    const res = await request().post("/puzzles").set("Cookie", cookie).send({
      title: "Opening lead vs 3NT", source: "analyse", seat: "W", dealData: sampleDeal(), playLog: [],
    });
    expect(res.status).toBe(200);
    expect(res.body.puzzle.slug).toMatch(/^[a-z0-9]{8}$/);
    expect(res.body.puzzle.role).toBe("defender");
    expect(res.body.puzzle.bestCards.length).toBeGreaterThan(0);
  }, 60000);
});

describe("assigned puzzles", () => {
  it("an instructor assigns a puzzle to a student; the student sees it and solving it lands for the coach", async () => {
    const coach = await signup("puz-coach@example.in", "instructor");
    const student = await signup("puz-pupil@example.in");
    const outsider = await signup("puz-outsider@example.in");
    await book(coach.userId, student.userId);

    // Not your student → refused.
    puzzleCreateLimiter.resetKey(coach.userId);
    const bad = await request().post("/puzzles").set("Cookie", coach.cookie).send({
      title: "x", source: "analyse", seat: "W", dealData: sampleDeal(), playLog: [], assignToLearnerId: outsider.userId,
    });
    expect(bad.status).toBe(403);

    // A learner can't assign at all.
    puzzleCreateLimiter.resetKey(student.userId);
    const byLearner = await request().post("/puzzles").set("Cookie", student.cookie).send({
      title: "x", source: "analyse", seat: "W", dealData: sampleDeal(), playLog: [], assignToLearnerId: student.userId,
    });
    expect(byLearner.status).toBe(403);

    // The real thing.
    puzzleCreateLimiter.resetKey(coach.userId);
    const made = await request().post("/puzzles").set("Cookie", coach.cookie).send({
      title: "For you", source: "analyse", seat: "W", dealData: sampleDeal(), playLog: [], assignToLearnerId: student.userId,
    });
    expect(made.status).toBe(200);
    const slug = made.body.puzzle.slug as string;
    const answer = made.body.puzzle.bestCards[0] as string;

    // Student sees it under "assigned", not yet solved.
    const listBefore = await request().get("/puzzles").set("Cookie", student.cookie);
    expect(listBefore.body.assigned).toHaveLength(1);
    expect(listBefore.body.assigned[0]).toMatchObject({ slug, assignedBy: "puz-coach", solved: false });

    // Coach's cockpit detail shows it pending.
    instructorCockpitLimiter.resetKey(coach.userId);
    const detailBefore = await request().get(`/instructors/me/cockpit/${student.userId}`).set("Cookie", coach.cookie);
    expect(detailBefore.body.assignedPuzzles).toHaveLength(1);
    expect(detailBefore.body.assignedPuzzles[0]).toMatchObject({ slug, solved: false });

    // Student solves it correctly while signed in.
    puzzleSolveLimiter.resetKey("direct");
    const solve = await request().post(`/puzzles/${slug}/solve`).set("Cookie", student.cookie)
      .send({ card: { suit: answer[0], rank: Number(answer.slice(1)) } });
    expect(solve.body.correct).toBe(true);

    // Now it reads as solved for both.
    expect((await request().get("/puzzles").set("Cookie", student.cookie)).body.assigned[0].solved).toBe(true);
    instructorCockpitLimiter.resetKey(coach.userId);
    const detailAfter = await request().get(`/instructors/me/cockpit/${student.userId}`).set("Cookie", coach.cookie);
    expect(detailAfter.body.assignedPuzzles[0].solved).toBe(true);
  }, 90000);
});
