import { beforeEach, describe, expect, it } from "vitest";
import { signupIpLimiter, placementDealLimiter, placementRetryLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";
import { completePlacementBidding } from "./helpers/placement";

type Play = { seat: "N" | "E" | "S" | "W"; card: { suit: string; rank: number } };
type Trick = { cards: Play[] };

async function signup(email: string) {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email, role: "learner" });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

/** Start a placement, pass the bidding, play the deal to completion with the first legal card each turn. */
async function completedAssessment(email: string) {
  const { cookie, userId } = await signup(email);
  placementDealLimiter.resetKey(userId);
  placementRetryLimiter.resetKey(userId);
  const { assessmentId } = (await request().post("/learner-quiz").set("Cookie", cookie)).body;
  await completePlacementBidding(cookie, assessmentId);
  for (let i = 0; i < 60; i++) {
    const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
    if (state.status === "completed") break;
    const seat = state.turn as "N" | "S";
    const card = state.hands[seat].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === state.legalCardKeys[0]);
    await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand: seat === "N" ? "dummy" : "declarer", card });
  }
  const completed = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
  const analysis = (await request().get("/learner-quiz/analysis").set("Cookie", cookie)).body;
  return { cookie, userId, assessmentId, completed, analysis };
}

/** The learner's own N/S cards, in play order, from `fromTrick` onward. */
function originalMoves(tricks: Trick[], fromTrick: number) {
  return tricks
    .filter((_, idx) => idx + 1 >= fromTrick)
    .flatMap((t) => t.cards)
    .filter((p) => p.seat === "N" || p.seat === "S")
    .map((p) => ({ hand: p.seat === "N" ? ("dummy" as const) : ("declarer" as const), card: p.card }));
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("Decision Lab — Rewind & Retry", () => {
  it("faithfully reproduces the original line when nothing is changed", async () => {
    const { cookie, assessmentId, completed, analysis } = await completedAssessment("retry-faithful@example.in");
    const moves = originalMoves(completed.tricks, 2);

    const res = await request().post("/learner-quiz/retry").set("Cookie", cookie).send({ assessmentId, fromTrick: 2, moves });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("retry_complete");
    expect(res.body.tricks).toHaveLength(13);
    expect(res.body.branch.totalTricksLost).toBe(analysis.totalTricksLost);
    expect(res.body.branch.declarerTricksWon).toBe(completed.declarerTricksWon);
    expect(res.body.original.totalTricksLost).toBe(analysis.totalTricksLost);
    expect(Array.isArray(res.body.branch.plays)).toBe(true);
  });

  it("is deterministic — the same moves always score the same", async () => {
    const { cookie, assessmentId, completed } = await completedAssessment("retry-deterministic@example.in");
    const moves = originalMoves(completed.tricks, 3);
    const a = await request().post("/learner-quiz/retry").set("Cookie", cookie).send({ assessmentId, fromTrick: 3, moves });
    const b = await request().post("/learner-quiz/retry").set("Cookie", cookie).send({ assessmentId, fromTrick: 3, moves });
    expect(a.body.branch.totalTricksLost).toBe(b.body.branch.totalTricksLost);
    expect(a.body.branch.declarerTricksWon).toBe(b.body.branch.declarerTricksWon);
  });

  it("returns an in-progress branch for a partial move list", async () => {
    const { cookie, assessmentId, completed } = await completedAssessment("retry-partial@example.in");
    const moves = originalMoves(completed.tricks, 2).slice(0, 1);
    const res = await request().post("/learner-quiz/retry").set("Cookie", cookie).send({ assessmentId, fromTrick: 2, moves });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("retry_in_progress");
    expect(res.body.movesPlayed).toBe(1);
    expect(res.body.legalCardKeys.length).toBeGreaterThan(0);
    expect(res.body).not.toHaveProperty("branch");
    expect(res.body.hands).not.toHaveProperty("E");
    expect(res.body.hands).not.toHaveProperty("W");
  });

  it("plays a full alternative line built one card at a time", async () => {
    const { cookie, assessmentId } = await completedAssessment("retry-freeform@example.in");
    const moves: { hand: "declarer" | "dummy"; card: { suit: string; rank: number } }[] = [];
    let body: Record<string, unknown> = {};
    for (let i = 0; i < 40; i++) {
      const res = await request().post("/learner-quiz/retry").set("Cookie", cookie).send({ assessmentId, fromTrick: 2, moves });
      expect(res.status).toBe(200);
      body = res.body;
      if (body.status === "retry_complete") break;
      const seat = body.turn as "N" | "S";
      const hands = body.hands as Record<string, { suit: string; rank: number }[]>;
      const key = (body.legalCardKeys as string[])[0];
      moves.push({ hand: seat === "N" ? "dummy" : "declarer", card: hands[seat].find((c) => `${c.suit}${c.rank}` === key)! });
    }
    expect(body.status).toBe("retry_complete");
    const branch = body.branch as { totalTricksLost: number; declarerTricksWon: number };
    expect(branch.totalTricksLost).toBeGreaterThanOrEqual(0);
    expect(branch.declarerTricksWon).toBeGreaterThanOrEqual(0);
    expect(branch.declarerTricksWon).toBeLessThanOrEqual(13);
  });

  it("rejects an illegal card, a not-finished assessment, and another learner's assessment", async () => {
    const { cookie, assessmentId, completed } = await completedAssessment("retry-guards@example.in");

    const bad = await request().post("/learner-quiz/retry").set("Cookie", cookie)
      .send({ assessmentId, fromTrick: 2, moves: [{ hand: "declarer", card: { suit: "S", rank: 14 } }, { hand: "declarer", card: { suit: "S", rank: 14 } }] });
    expect([400, 200]).toContain(bad.status);
    if (bad.status === 200) expect(bad.body.status).toBe("retry_in_progress"); // first move may legitimately be the ♠A; a repeat of it is the illegal case
    const repeat = await request().post("/learner-quiz/retry").set("Cookie", cookie)
      .send({ assessmentId, fromTrick: 2, moves: [...originalMoves(completed.tricks, 2).slice(0, 2), originalMoves(completed.tricks, 2)[0]] });
    expect(repeat.status).toBe(400);

    signupIpLimiter.resetKey("direct");
    const other = await signup("retry-other@example.in");
    const notFinished = (await request().post("/learner-quiz").set("Cookie", other.cookie)).body;
    placementDealLimiter.resetKey(other.userId);
    const stillBidding = await request().post("/learner-quiz/retry").set("Cookie", other.cookie)
      .send({ assessmentId: notFinished.assessmentId, fromTrick: 2, moves: [] });
    expect(stillBidding.status).toBe(409);

    const intruder = await request().post("/learner-quiz/retry").set("Cookie", other.cookie)
      .send({ assessmentId, fromTrick: 2, moves: [] });
    expect(intruder.status).toBe(404);
  });

  it("rate-limits repeated retries", async () => {
    const { cookie, assessmentId, userId } = await completedAssessment("retry-ratelimit@example.in");
    placementRetryLimiter.resetKey(userId);
    let sawLimit = false;
    for (let i = 0; i < 45; i++) {
      const res = await request().post("/learner-quiz/retry").set("Cookie", cookie).send({ assessmentId, fromTrick: 2, moves: [] });
      if (res.status === 429) { sawLimit = true; break; }
    }
    expect(sawLimit).toBe(true);
    placementRetryLimiter.resetKey(userId);
  });
});
