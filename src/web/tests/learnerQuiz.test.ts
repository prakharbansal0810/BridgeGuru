import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { prisma } from "@/lib/server/db";
import { placementDealLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Test User", role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("adaptive learner placement", () => {
  it("describes the deal-based assessment without returning a question bank", async () => {
    const { cookie } = await signup("adaptive-a@example.in");
    const res = await request().get("/learner-quiz").set("Cookie", cookie);
    expect(res.status).toBe(200); expect(res.body.mode).toBe("adaptive_deal"); expect(res.body).not.toHaveProperty("questions");
  });
  it("creates a fresh generated deal without immediately assigning a level", async () => {
    const { cookie, userId } = await signup("adaptive-b@example.in"); placementDealLimiter.resetKey(userId);
    const res = await request().post("/learner-quiz").set("Cookie", cookie);
    expect(res.status).toBe(200); expect(res.body.status).toBe("deal_in_progress");
    expect(res.body.hands.N).toHaveLength(13); expect(res.body.hands.S).toHaveLength(13);
    expect(res.body.hands).not.toHaveProperty("E"); expect(res.body.hands).not.toHaveProperty("W");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).learnerLevel).toBeNull();
  });
  it("replaces an incomplete attempt with a fresh generated deal", async () => {
    const { cookie, userId } = await signup("adaptive-c@example.in"); placementDealLimiter.resetKey(userId);
    const first = await request().post("/learner-quiz").set("Cookie", cookie);
    const second = await request().post("/learner-quiz").set("Cookie", cookie);
    expect(second.body.assessmentId).not.toBe(first.body.assessmentId);
    expect(await prisma.placementAssessment.count({ where: { userId, status: "deal_in_progress" } })).toBe(1);
  });
  it("requires a learner account", async () => {
    const { cookie } = await signup("adaptive-d@example.in", "instructor");
    expect((await request().post("/learner-quiz").set("Cookie", cookie)).status).toBe(403);
  });
});

// Reads a card straight from the response's legalCardKeys and plays it —
// used where the test only needs the hand to reach completion, not to
// steer a specific line (that's the deterministic tests below instead).
async function playFirstLegal(cookie: string, assessmentId: string) {
  const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
  const seat = state.turn as "N" | "S";
  const key = state.legalCardKeys[0] as string;
  const card = state.hands[seat].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
  return request()
    .post("/learner-quiz/play")
    .set("Cookie", cookie)
    .send({ assessmentId, hand: seat === "N" ? "dummy" : "declarer", card });
}

describe("adaptive learner placement — full play-through", () => {
  it("completes a full 13-trick hand, records a level, and never exposes East/West hands before completion", async () => {
    const { cookie, userId } = await signup("playthrough-a@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const { assessmentId } = start.body;

    let last;
    for (let i = 0; i < 60; i++) {
      const mid = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
      expect(mid.hands).not.toHaveProperty("E");
      expect(mid.hands).not.toHaveProperty("W");
      if (mid.status === "completed") { last = mid; break; }
      last = (await playFirstLegal(cookie, assessmentId)).body;
      if (last.status === "completed") break;
    }

    expect(last.status).toBe("completed");
    expect(last.tricks).toHaveLength(13);
    expect(["beginner", "improver", "competitive"]).toContain(last.resultLevel);
    expect(["correct", "incorrect", "not_reached"]).toContain(last.decisionPointStatus);
    expect(last.hands.E).toHaveLength(13 - last.tricks.flatMap((t: { cards: unknown[] }) => t.cards).filter((c: { seat: string }) => c.seat === "E").length);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.learnerLevel).toBe(last.resultLevel);
    expect(user.learnerLevelAssessedAt).not.toBeNull();
  });

  it("rejects playing another learner's assessment", async () => {
    const owner = await signup("playthrough-owner@example.in");
    const intruder = await signup("playthrough-intruder@example.in");
    placementDealLimiter.resetKey(owner.userId);
    const start = await request().post("/learner-quiz").set("Cookie", owner.cookie);
    const state = (await request().get("/learner-quiz/deal").set("Cookie", owner.cookie)).body;
    const key = state.legalCardKeys[0];
    const card = state.hands[state.turn].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
    const res = await request()
      .post("/learner-quiz/play")
      .set("Cookie", intruder.cookie)
      .send({ assessmentId: start.body.assessmentId, hand: state.turn === "N" ? "dummy" : "declarer", card });
    expect(res.status).toBe(404);
  });

  it("rejects a card the seat is not actually holding, and an out-of-turn play, without corrupting state", async () => {
    const { cookie, userId } = await signup("playthrough-illegal@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const { assessmentId } = start.body;
    const before = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;

    // A card that's essentially never legally playable by the active seat this early (not held / wrong suit forced).
    const bogus = await request().post("/learner-quiz/play").set("Cookie", cookie)
      .send({ assessmentId, hand: before.turn === "N" ? "dummy" : "declarer", card: { suit: "C", rank: 2 } });
    // Either 400 (illegal/not held) — never a 200 that silently accepts an unverified card.
    if (bogus.status === 200) {
      expect(before.hands[before.turn].some((c: { suit: string; rank: number }) => c.suit === "C" && c.rank === 2)).toBe(true);
    } else {
      expect(bogus.status).toBe(400);
    }

    // Playing from the seat that is NOT currently on turn is always illegal.
    const wrongSeatHand = before.turn === "N" ? "declarer" : "dummy";
    const wrongSeatCards = before.hands[before.turn === "N" ? "S" : "N"];
    const res = await request().post("/learner-quiz/play").set("Cookie", cookie)
      .send({ assessmentId, hand: wrongSeatHand, card: wrongSeatCards[0] });
    expect(res.status).toBe(400);

    // State is unchanged after the rejected attempts.
    const after = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
    expect(after.turn).toBe(before.turn);
    expect(after.tricks.length).toBe(before.tricks.length);
  });
});

describe("adaptive learner placement — deterministic decision-point grading", () => {
  it("grades the correct line (North leads low, South plays the Queen) as correct and levels up accordingly", async () => {
    const { cookie, userId } = await signup("deterministic-correct@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const { assessmentId } = start.body;
    const deal = (await prisma.placementAssessment.findUniqueOrThrow({ where: { id: assessmentId } })).dealData as {
      decisionPoint: { suit: string };
      hands: Record<string, { suit: string; rank: number }[]>;
    };
    const suit = deal.decisionPoint.suit;
    const northLow = deal.hands.N.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank)[0];
    const southQueen = deal.hands.S.find((c) => c.suit === suit && c.rank === 12)!;

    let led = false;
    let last;
    for (let i = 0; i < 60; i++) {
      const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
      if (state.status === "completed") { last = state; break; }
      let hand: "declarer" | "dummy";
      let card;
      if (state.turn === "N" && !led && !state.currentTrick.length) {
        led = true; hand = "dummy"; card = northLow;
      } else if (state.turn === "S" && led && state.currentTrick.length === 2 && state.currentTrick[0].card.suit === suit) {
        hand = "declarer"; card = southQueen;
      } else {
        hand = state.turn === "N" ? "dummy" : "declarer";
        const key = state.legalCardKeys[0];
        card = state.hands[state.turn].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
      }
      last = (await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand, card })).body;
    }
    expect(last.status).toBe("completed");
    expect(last.decisionPointStatus).toBe("correct");
  });

  it("grades cashing the suit outright (South leads it before North does) as incorrect", async () => {
    const { cookie, userId } = await signup("deterministic-incorrect@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const { assessmentId } = start.body;
    const deal = (await prisma.placementAssessment.findUniqueOrThrow({ where: { id: assessmentId } })).dealData as {
      decisionPoint: { suit: string };
      hands: Record<string, { suit: string; rank: number }[]>;
    };
    const suit = deal.decisionPoint.suit;
    const southAce = deal.hands.S.find((c) => c.suit === suit && c.rank === 14)!;

    let cashed = false;
    let last;
    for (let i = 0; i < 60; i++) {
      const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
      if (state.status === "completed") { last = state; break; }
      let hand: "declarer" | "dummy";
      let card;
      if (state.turn === "S" && !cashed && !state.currentTrick.length) {
        cashed = true; hand = "declarer"; card = southAce;
      } else {
        hand = state.turn === "N" ? "dummy" : "declarer";
        const key = state.legalCardKeys[0];
        card = state.hands[state.turn].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
      }
      last = (await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand, card })).body;
    }
    expect(last.status).toBe("completed");
    expect(last.decisionPointStatus).toBe("incorrect");
  });
});
