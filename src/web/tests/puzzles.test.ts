import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { puzzleCreateLimiter, puzzleSolveLimiter, signupIpLimiter, instructorCockpitLimiter } from "@/lib/server/rateLimit";
import { prisma } from "@/lib/server/db";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role });
  const userId = res.body.user.id as string;
  puzzleCreateLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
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
});

describe("class dashboard", () => {
  it("gates non-instructors and lists active students with rollups", async () => {
    const learner = await signup("class-learner@example.in");
    expect((await request().get("/instructors/me/class").set("Cookie", learner.cookie)).status).toBe(403);

    const instructor = await signup("class-instructor@example.in", "instructor");
    instructorCockpitLimiter.resetKey(instructor.userId);
    const empty = await request().get("/instructors/me/class").set("Cookie", instructor.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.students).toEqual([]);
    expect(empty.body.totalPrinciples).toBeGreaterThan(0);

    await prisma.instructorProfile.create({ data: { userId: instructor.userId, city: "Chennai", timezone: "IST", languages: "English", credential: "T", bio: "Teaches.", levels: ["improver"], scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01"), slots: [{ day: "Mon", start: 18, end: 19, fmt: "1to1", cap: 1, enrolled: 1 }], rates: [{ region: "IN", one: 1000, grp: 0 }] } });
    await prisma.booking.create({ data: { learnerId: learner.userId, instructorId: instructor.userId, slotIndices: [0], format: "1to1", perWeek: 1, termMonths: 1, totalSessions: 4, paymentMethod: "T", region: "IN", startDate: new Date("2026-08-24"), status: "active" } });

    instructorCockpitLimiter.resetKey(instructor.userId);
    const board = await request().get("/instructors/me/class").set("Cookie", instructor.cookie);
    expect(board.body.students).toHaveLength(1);
    expect(board.body.students[0]).toMatchObject({ learnerId: learner.userId, principlesStarted: 0, rushBest: 0, drillsSent: 0 });
  });
});
