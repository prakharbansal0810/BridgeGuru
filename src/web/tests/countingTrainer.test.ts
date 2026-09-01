import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { countingTrainerLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { prisma } from "@/lib/server/db";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Count Test", role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("counting trainer", () => {
  it("gates non-learners", async () => {
    const instructor = await signup("count-instr@example.in", "instructor");
    expect((await request().get("/counting").set("Cookie", instructor.cookie)).status).toBe(403);
  });

  it("runs a full drill: 8 deterministic-answer questions, score, streak, results", async () => {
    const learner = await signup("count-run@example.in");
    countingTrainerLimiter.resetKey(learner.userId);

    const landing = await request().get("/counting").set("Cookie", learner.cookie);
    expect(landing.status).toBe(200);
    expect(landing.body).toMatchObject({ streak: 0, todayCount: 0, bestScore: null, active: null, recent: [] });

    const started = await request().post("/counting").set("Cookie", learner.cookie);
    expect(started.status).toBe(200);
    const id = started.body.id as string;
    expect(started.body.total).toBe(8);
    expect(started.body.status).toBe("in_progress");
    expect(started.body.current).toBeTruthy();
    expect(started.body.current.board.yourHand.length).toBeGreaterThan(0);

    // The public projection must never leak an unanswered question's answer.
    expect(started.body.current).not.toHaveProperty("answer");

    // Answer every question with the value the engine stored, via a peek at the row.
    let state = started.body;
    for (let i = 0; i < 8; i++) {
      const row = await prisma.countingSession.findUniqueOrThrow({ where: { id } });
      const questions = row.questions as Array<{ index: number; answer: number }>;
      const q = questions.find((x) => x.index === state.current.index)!;
      const res = await request().post(`/counting/${id}/answer`).set("Cookie", learner.cookie).send({ value: q.answer });
      expect(res.status).toBe(200);
      state = res.body;
    }
    expect(state.status).toBe("complete");
    expect(state.score).toBe(8);
    expect(state.current).toBeNull();
    expect(state.history).toHaveLength(8);
    expect(state.history.every((h: { correct: boolean }) => h.correct)).toBe(true);
    expect(state.byType.reduce((n: number, b: { asked: number }) => n + b.asked, 0)).toBe(8);

    // Landing now reflects a completed drill today.
    const after = await request().get("/counting").set("Cookie", learner.cookie);
    expect(after.body.streak).toBe(1);
    expect(after.body.todayCount).toBe(1);
    expect(after.body.bestScore).toBe(8);
    expect(after.body.recent).toHaveLength(1);
  }, 60000);

  it("rejects a wrong answer as incorrect and out-of-range answers as 400", async () => {
    const learner = await signup("count-grade@example.in");
    countingTrainerLimiter.resetKey(learner.userId);
    const started = (await request().post("/counting").set("Cookie", learner.cookie)).body;
    const id = started.id as string;

    const row = await prisma.countingSession.findUniqueOrThrow({ where: { id } });
    const questions = row.questions as Array<{ index: number; answer: number }>;
    const q = questions.find((x) => x.index === started.current.index)!;
    const wrong = q.answer === 0 ? 1 : q.answer - 1;

    const graded = await request().post(`/counting/${id}/answer`).set("Cookie", learner.cookie).send({ value: wrong });
    expect(graded.status).toBe(200);
    expect(graded.body.history[0]).toMatchObject({ yourValue: wrong, correct: false, correctAnswer: q.answer });
    expect(graded.body.history[0].explanation.length).toBeGreaterThan(0);

    expect((await request().post(`/counting/${id}/answer`).set("Cookie", learner.cookie).send({ value: 99 })).status).toBe(400);
  }, 60000);

  it("a trump contract gets a dedicated 'trumps still out' question", async () => {
    const learner = await signup("count-trumps@example.in");
    // Deal at random; a suit contract shows up ~5/8 of the time, so a handful of
    // tries reliably lands one.
    let found = false;
    for (let attempt = 0; attempt < 12 && !found; attempt++) {
      countingTrainerLimiter.resetKey(learner.userId);
      const started = (await request().post("/counting").set("Cookie", learner.cookie)).body;
      const isSuit = /^[0-9][♠♥♦♣] by South$/.test(started.current.board.contract);
      const row = await prisma.countingSession.findUniqueOrThrow({ where: { id: started.id } });
      const questions = row.questions as Array<{ type: string; prompt: string }>;
      if (isSuit) {
        expect(questions.some((q) => q.type === "trumps_out")).toBe(true);
        expect(questions.some((q) => /trumps/i.test(q.prompt))).toBe(true);
        found = true;
      } else {
        expect(questions.every((q) => q.type !== "trumps_out")).toBe(true);
      }
      // clean up so the next attempt starts fresh
      await prisma.countingSession.delete({ where: { id: started.id } });
    }
    expect(found).toBe(true);
  }, 120000);

  it("memory mode: echoes the mode, ships the segment + its start state, and runs to completion", async () => {
    const learner = await signup("count-memory@example.in");
    countingTrainerLimiter.resetKey(learner.userId);

    const started = (await request().post("/counting").set("Cookie", learner.cookie).send({ mode: "memory" })).body;
    const id = started.id as string;
    expect(started.mode).toBe("memory");
    expect(started.current.segmentFromTrickNo).toBe(1); // first question: segment starts at trick 1
    // The board-playback start state is shipped for memory mode.
    expect(started.current.start).toMatchObject({ yourHand: expect.any(Array), dummy: expect.any(Array), remainingE: 13, remainingW: 13, nsWon: 0, ewWon: 0 });

    let state = started;
    let sawMultiTrickSegment = false;
    const total = started.total as number;
    for (let i = 0; i < total; i++) {
      const row = await prisma.countingSession.findUniqueOrThrow({ where: { id } });
      const questions = row.questions as Array<{ index: number; answer: number; freezeAfterTrick: number }>;
      const q = questions.find((x) => x.index === state.current.index)!;
      const prevFreeze = questions[q.index - 1]?.freezeAfterTrick ?? 0;
      // board.tricks is only the segment since the previous freeze — not cumulative.
      expect(state.current.board.tricks.length).toBe(q.freezeAfterTrick - prevFreeze);
      expect(state.current.segmentFromTrickNo).toBe(prevFreeze + 1);
      expect(state.current.start).not.toBeNull();
      if (state.current.board.tricks.length > 1) sawMultiTrickSegment = true;
      const res = await request().post(`/counting/${id}/answer`).set("Cookie", learner.cookie).send({ value: q.answer });
      expect(res.status).toBe(200);
      state = res.body;
    }
    expect(state.status).toBe("complete");
    expect(state.score).toBe(total);
    expect(sawMultiTrickSegment).toBe(true);

    const landing = await request().get("/counting").set("Cookie", learner.cookie);
    expect(landing.body.recent[0]).toMatchObject({ mode: "memory", score: total, total });
  }, 60000);

  it("memory mode never asks its first question after only one trick", async () => {
    const learner = await signup("count-memory-level@example.in");
    countingTrainerLimiter.resetKey(learner.userId);
    const started = (await request().post("/counting").set("Cookie", learner.cookie).send({ mode: "memory" })).body;
    const row = await prisma.countingSession.findUniqueOrThrow({ where: { id: started.id } });
    const questions = row.questions as Array<{ freezeAfterTrick: number }>;
    // Every level's schedule opens with a 3-trick burst, so the first question
    // is never "watch one trick, now answer".
    expect(questions[0].freezeAfterTrick).toBe(3);
    expect(questions[questions.length - 1].freezeAfterTrick).toBeLessThanOrEqual(12);
  }, 60000);

  it("review mode does not ship a memory-playback start state", async () => {
    const learner = await signup("count-review-nostart@example.in");
    countingTrainerLimiter.resetKey(learner.userId);
    const started = (await request().post("/counting").set("Cookie", learner.cookie)).body;
    expect(started.mode).toBe("review");
    expect(started.current.start).toBeNull();
  }, 60000);

  it("resumes an in-progress drill and does not start a second", async () => {
    const learner = await signup("count-resume@example.in");
    countingTrainerLimiter.resetKey(learner.userId);
    const a = (await request().post("/counting").set("Cookie", learner.cookie)).body;
    const b = (await request().post("/counting").set("Cookie", learner.cookie)).body;
    expect(b.id).toBe(a.id); // same session, not a new one
    const resumed = await request().get(`/counting/${a.id}`).set("Cookie", learner.cookie);
    expect(resumed.body.id).toBe(a.id);
    const landing = await request().get("/counting").set("Cookie", learner.cookie);
    expect(landing.body.active).toBe(a.id);
  }, 60000);
});
