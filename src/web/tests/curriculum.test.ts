import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { curriculumLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { schedule } from "@/lib/server/curriculum/spacedRepetition";
import { PRINCIPLES } from "@/lib/server/curriculum/principles";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Curric", role });
  const userId = res.body.user.id as string;
  curriculumLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("spaced-repetition scheduler", () => {
  const fresh = { ease: 2.3, intervalDays: 0, reps: 0, lapses: 0 };

  it("first 'good' schedules one day out; 'easy' jumps further; 'again' resets and drops ease", () => {
    const good = schedule(fresh, "good");
    expect(good.intervalDays).toBe(1);
    expect(good.reps).toBe(1);

    const easy = schedule(fresh, "easy");
    expect(easy.intervalDays).toBe(3);
    expect(easy.ease).toBeGreaterThan(2.3);

    const again = schedule({ ease: 2.3, intervalDays: 10, reps: 3, lapses: 0 }, "again");
    expect(again.intervalDays).toBe(0);
    expect(again.reps).toBe(0);
    expect(again.lapses).toBe(1);
    expect(again.ease).toBeLessThan(2.3);
  });

  it("intervals grow by ease on repeated 'good' and never exceed a year", () => {
    let s = schedule(fresh, "good");        // 1
    s = schedule(s, "good");                // 3
    expect(s.intervalDays).toBe(3);
    s = schedule(s, "good");                // ~3 * ease
    expect(s.intervalDays).toBeGreaterThan(3);
    for (let i = 0; i < 20; i++) s = schedule(s, "good");
    expect(s.intervalDays).toBeLessThanOrEqual(365);
  });

  it("ease is clamped to a sane band", () => {
    let s = fresh;
    for (let i = 0; i < 30; i++) s = schedule(s, "again");
    expect(s.ease).toBeGreaterThanOrEqual(1.3);
    let e = fresh;
    for (let i = 0; i < 30; i++) e = schedule(e, "easy");
    expect(e.ease).toBeLessThanOrEqual(2.8);
  });
});

describe("curriculum API", () => {
  it("gates non-learners", async () => {
    const inst = await signup("curric-inst@example.in", "instructor");
    expect((await request().get("/curriculum").set("Cookie", inst.cookie)).status).toBe(403);
  });

  it("shows the whole spine as 'new' for a fresh learner, with a daily new allowance", async () => {
    const { cookie } = await signup("curric-new@example.in");
    const res = await request().get("/curriculum").set("Cookie", cookie);
    expect(res.status).toBe(200);
    const total = res.body.stages.reduce((n: number, s: { principles: unknown[] }) => n + s.principles.length, 0);
    expect(total).toBe(PRINCIPLES.length);
    expect(res.body.summary.started).toBe(0);
    expect(res.body.summary.dueNow).toBe(0);
    expect(res.body.summary.newAvailableToday).toBeGreaterThan(0);
    expect(res.body.stages.every((s: { principles: { status: string }[] }) => s.principles.every((p) => p.status === "new"))).toBe(true);
  });

  it("serves a review queue, grades a card, and advances its schedule + streak", async () => {
    const { cookie, userId } = await signup("curric-grade@example.in");
    const queue = await request().get("/curriculum/review").set("Cookie", cookie);
    expect(queue.status).toBe(200);
    expect(queue.body.cards.length).toBeGreaterThan(0);
    const first = queue.body.cards[0];
    expect(first.kind).toBe("new");
    expect(first.check.options.length).toBeGreaterThanOrEqual(2);

    curriculumLimiter.resetKey(userId);
    const graded = await request().post("/curriculum/review").set("Cookie", cookie).send({ principleKey: first.key, grade: "good" });
    expect(graded.status).toBe(200);
    expect(graded.body.card.status).not.toBe("new");
    expect(graded.body.card.reps).toBe(1);
    expect(graded.body.card.intervalDays).toBe(1);
    expect(typeof graded.body.correctIndex).toBe("number");

    curriculumLimiter.resetKey(userId);
    const after = await request().get("/curriculum").set("Cookie", cookie);
    expect(after.body.summary.started).toBe(1);
    expect(after.body.summary.reviewStreak).toBe(1);
    // graded 'good' → due tomorrow, so not due now
    expect(after.body.summary.dueNow).toBe(0);
  });

  it("caps how many brand-new principles can be started in a day", async () => {
    const { cookie, userId } = await signup("curric-cap@example.in");
    const queue = (await request().get("/curriculum/review").set("Cookie", cookie)).body;
    const newCards = queue.cards.filter((c: { kind: string }) => c.kind === "new");
    expect(newCards.length).toBeLessThanOrEqual(5);

    for (const c of newCards) {
      curriculumLimiter.resetKey(userId);
      expect((await request().post("/curriculum/review").set("Cookie", cookie).send({ principleKey: c.key, grade: "good" })).status).toBe(200);
    }
    // one more brand-new principle beyond the allowance is refused
    const another = PRINCIPLES.find((p) => !newCards.some((c: { key: string }) => c.key === p.key))!;
    curriculumLimiter.resetKey(userId);
    const res = await request().post("/curriculum/review").set("Cookie", cookie).send({ principleKey: another.key, grade: "good" });
    expect(res.status).toBe(429);
  });

  it("rejects an unknown principle and an unknown grade", async () => {
    const { cookie, userId } = await signup("curric-bad@example.in");
    curriculumLimiter.resetKey(userId);
    expect((await request().post("/curriculum/review").set("Cookie", cookie).send({ principleKey: "no-such", grade: "good" })).status).toBe(404);
    curriculumLimiter.resetKey(userId);
    expect((await request().post("/curriculum/review").set("Cookie", cookie).send({ principleKey: PRINCIPLES[0].key, grade: "meh" })).status).toBe(400);
  });
});
