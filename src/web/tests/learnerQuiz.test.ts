import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { prisma } from "@/lib/server/db";
import { placementDealLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { completePlacementBidding } from "./helpers/placement";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Test User", role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("adaptive learner placement", () => {
  it("describes the bidding-and-deal assessment without returning a question bank", async () => {
    const { cookie } = await signup("adaptive-a@example.in");
    const res = await request().get("/learner-quiz").set("Cookie", cookie);
    expect(res.status).toBe(200); expect(res.body.mode).toBe("bidding_and_adaptive_deal"); expect(res.body).not.toHaveProperty("questions");
  });
  it("starts with a short bidding diagnostic without immediately assigning a level", async () => {
    const { cookie, userId } = await signup("adaptive-b@example.in"); placementDealLimiter.resetKey(userId);
    const res = await request().post("/learner-quiz").set("Cookie", cookie);
    expect(res.status).toBe(200); expect(res.body.status).toBe("bidding_in_progress");
    expect(res.body.bidding.current).toBe(1); expect(res.body.bidding.total).toBe(4);
    expect(res.body.bidding.item).not.toHaveProperty("preferredCall");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).learnerLevel).toBeNull();
  });
  it("replaces an incomplete attempt with a fresh generated deal", async () => {
    const { cookie, userId } = await signup("adaptive-c@example.in"); placementDealLimiter.resetKey(userId);
    const first = await request().post("/learner-quiz").set("Cookie", cookie);
    const second = await request().post("/learner-quiz").set("Cookie", cookie);
    expect(second.body.assessmentId).not.toBe(first.body.assessmentId);
    expect(await prisma.placementAssessment.count({ where: { userId, status: "bidding_in_progress" } })).toBe(1);
  });
  it("requires a learner account", async () => {
    const { cookie } = await signup("adaptive-d@example.in", "instructor");
    expect((await request().post("/learner-quiz").set("Cookie", cookie)).status).toBe(403);
  });
});

describe("adaptive learner placement — bidding stage", () => {
  it("records four version-pinned calls before revealing the fixed-contract deal", async () => {
    const { cookie, userId } = await signup("placement-bids@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const assessmentId = start.body.assessmentId as string;

    const prematurePlay = await request().post("/learner-quiz/play").set("Cookie", cookie).send({
      assessmentId, hand: "declarer", card: { suit: "C", rank: 2 },
    });
    expect(prematurePlay.status).toBe(409);

    let state = start.body;
    for (let decision = 1; decision <= 4; decision++) {
      expect(state.status).toBe("bidding_in_progress");
      expect(state.bidding.current).toBe(decision);
      expect(state.bidding.item).not.toHaveProperty("preferredCall");
      const response = await request().post("/learner-quiz/bid").set("Cookie", cookie).send({
        assessmentId,
        itemVersionId: state.bidding.item.versionId,
        call: { type: "pass" },
      });
      expect(response.status).toBe(200);
      expect(response.body).not.toHaveProperty("feedback");
      state = response.body;
    }

    expect(state.status).toBe("deal_in_progress");
    expect(state.hands.N).toHaveLength(13);
    expect(state.hands.S).toHaveLength(13);
    expect(state.hands).not.toHaveProperty("E");
    expect(state.hands).not.toHaveProperty("W");
    const attempts = await prisma.biddingAttempt.findMany({ where: { placementAssessmentId: assessmentId }, orderBy: { createdAt: "asc" } });
    expect(attempts).toHaveLength(4);
    expect(attempts.every((attempt) => attempt.context === "placement")).toBe(true);
    expect(attempts.every((attempt) => attempt.systemVersionId === "bridgeguru-pilot-natural-v1")).toBe(true);
  });

  it("rejects illegal, stale and cross-learner placement calls without advancing", async () => {
    const owner = await signup("placement-owner@example.in");
    const other = await signup("placement-other@example.in");
    placementDealLimiter.resetKey(owner.userId);
    const start = await request().post("/learner-quiz").set("Cookie", owner.cookie);
    const body = { assessmentId: start.body.assessmentId, itemVersionId: start.body.bidding.item.versionId };

    expect((await request().post("/learner-quiz/bid").set("Cookie", other.cookie).send({ ...body, call: { type: "pass" } })).status).toBe(404);
    expect((await request().post("/learner-quiz/bid").set("Cookie", owner.cookie).send({ ...body, call: { type: "redouble" } })).status).toBe(400);
    const accepted = await request().post("/learner-quiz/bid").set("Cookie", owner.cookie).send({ ...body, call: { type: "pass" } });
    expect(accepted.status).toBe(200);
    expect((await request().post("/learner-quiz/bid").set("Cookie", owner.cookie).send({ ...body, call: { type: "pass" } })).status).toBe(409);
    const row = await prisma.placementAssessment.findUniqueOrThrow({ where: { id: start.body.assessmentId } });
    expect(row.biddingIndex).toBe(1);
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
    await completePlacementBidding(cookie, assessmentId);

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
    // Once completed, "hands" switches meaning: mid-deal it's "what's
    // left to play" (necessarily shrinking to nothing by the end), but a
    // finished deal has nothing left to play — the replay instead needs
    // each seat's full original 13 cards, to show what was genuinely
    // available at any point (see toPublicState's own comment).
    expect(last.hands.E).toHaveLength(13);
    expect(last.hands.W).toHaveLength(13);
    expect(last.hands.N).toHaveLength(13);
    expect(last.hands.S).toHaveLength(13);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.learnerLevel).toBe(last.resultLevel);
    expect(user.learnerLevelAssessedAt).not.toBeNull();
    expect(last.dimensions.bidding.total).toBe(4);
    expect(last.dimensions.cardPlay.indicativeLevel).toBe(last.resultLevel);
    expect(last.biddingReview).toHaveLength(4);
    expect(last.biddingReview.every((decision: { explanationVersionId?: string }) => !!decision.explanationVersionId)).toBe(true);
  });

  it("rejects playing another learner's assessment", async () => {
    const owner = await signup("playthrough-owner@example.in");
    const intruder = await signup("playthrough-intruder@example.in");
    placementDealLimiter.resetKey(owner.userId);
    const start = await request().post("/learner-quiz").set("Cookie", owner.cookie);
    await completePlacementBidding(owner.cookie, start.body.assessmentId);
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
    await completePlacementBidding(cookie, assessmentId);
    const before = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;

    // A card the active seat genuinely does not hold — computed from its
    // own real (random) hand rather than a fixed guess like {C,2}, which
    // occasionally *was* a legal play by chance depending on the random
    // deal's shape (that seat happening to hold it and it being a legal
    // follow), silently invalidating this whole test on some runs.
    const suits = ["S", "H", "D", "C"] as const;
    const holding = new Set(before.hands[before.turn].map((c: { suit: string; rank: number }) => `${c.suit}${c.rank}`));
    let notHeld: { suit: string; rank: number } | undefined;
    for (const suit of suits) {
      for (let rank = 2; rank <= 14 && !notHeld; rank++) {
        if (!holding.has(`${suit}${rank}`)) notHeld = { suit, rank };
      }
    }
    const bogus = await request().post("/learner-quiz/play").set("Cookie", cookie)
      .send({ assessmentId, hand: before.turn === "N" ? "dummy" : "declarer", card: notHeld });
    expect(bogus.status).toBe(400);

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

// The two tests below used to steer a normally-dealt, randomly-shuffled
// hand toward one specific trick, waiting for North (or South) to
// naturally get a chance to lead the decision suit and forcing the right
// card at that moment. That was the actual source of this suite's
// intermittent failures, for two compounding reasons neither of which a
// smarter "avoid the suit" fallback can fully rule out:
//
// 1. evaluateDecisionPoint (decisionPoint.ts, now covered directly and
//    exhaustively by bridgeDecisionPoint.test.ts) grades on the FIRST
//    trick N/S ever leads the decision suit — a defender can be forced
//    to lead it too (defenseBot.ts only avoids it "unless forced"),
//    which makes N/S follow suit involuntarily. Depending on the random
//    deal's shape, that can happen zero, one, or several times before
//    North/South's own natural turn to lead ever comes up.
// 2. Enough of those forced follows can exhaust a hand's entire holding
//    of the decision suit before its own deliberate turn arrives, making
//    the intended later play (a specific card no longer even held)
//    outright impossible.
//
// Both depend on how the random deal happens to be shaped, which is
// exactly why this only failed sometimes. Fixed by not depending on a
// random deal's shape at all: after starting an assessment normally
// (exercising the real creation path), overwrite the row's dealData with
// a small, fully controlled deal whose opening leader is set directly to
// whichever seat this test needs to strike first — the decision trick
// then happens as literally the first card played, deterministically,
// every time.
function controlledDecisionDeal(openingLeader: "N" | "S") {
  // Minimal, valid 52-card partition — only North (a low club) and South
  // (the club queen and ace) need specific decision-suit cards; the rest
  // is arbitrary filler split across the other three suits.
  return {
    hands: {
      N: [...ranks(3, 14, "S"), { suit: "C", rank: 2 }], // 12 spades + the low club to lead
      E: [{ suit: "S", rank: 2 }, ...ranks(3, 14, "H")], // 1 spade + 12 hearts
      S: [...ranks(4, 14, "D"), { suit: "C", rank: 12 }, { suit: "C", rank: 14 }], // 11 diamonds + club Q + club A
      W: [{ suit: "H", rank: 2 }, { suit: "D", rank: 3 }, { suit: "D", rank: 2 }, ...ranks(3, 13, "C")], // 1 heart + 2 diamonds + 10 clubs
    },
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader,
    decisionPoint: { type: "finesse", suit: "C" },
  };
}
function ranks(from: number, to: number, suit: "S" | "H" | "D" | "C") {
  const cards = [];
  for (let r = from; r <= to; r++) cards.push({ suit, rank: r });
  return cards;
}
async function seedControlledDeal(assessmentId: string, openingLeader: "N" | "S") {
  const deal = controlledDecisionDeal(openingLeader);
  await prisma.placementAssessment.update({ where: { id: assessmentId }, data: { dealData: deal, playLog: [], currentTurn: openingLeader } });
  return deal;
}
async function playFirstLegalToCompletion(cookie: string, assessmentId: string) {
  let last;
  for (let i = 0; i < 60; i++) {
    const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
    if (state.status === "completed") return state;
    last = (await playFirstLegal(cookie, assessmentId)).body;
    if (last.status === "completed") return last;
  }
  return last;
}

describe("adaptive learner placement — deterministic decision-point grading", () => {
  it("grades the correct line (North leads low, South plays the Queen) as correct and levels up accordingly", async () => {
    const { cookie, userId } = await signup("deterministic-correct@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const { assessmentId } = start.body;
    await completePlacementBidding(cookie, assessmentId);
    await seedControlledDeal(assessmentId, "N");

    // North's opening lead — the very first card of the deal, so there's
    // no earlier trick that could have touched the decision suit first.
    await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand: "dummy", card: { suit: "C", rank: 2 } });
    // East follows automatically (void in clubs, discards freely).
    const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
    expect(state.turn).toBe("S");
    expect(state.currentTrick[0].card).toEqual({ suit: "C", rank: 2 });
    await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand: "declarer", card: { suit: "C", rank: 12 } });

    const last = await playFirstLegalToCompletion(cookie, assessmentId);
    expect(last.status).toBe("completed");
    expect(last.decisionPointStatus).toBe("correct");
  });

  it("grades cashing the suit outright (South leads it before North does) as incorrect", async () => {
    const { cookie, userId } = await signup("deterministic-incorrect@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const { assessmentId } = start.body;
    await completePlacementBidding(cookie, assessmentId);
    await seedControlledDeal(assessmentId, "S");

    // South's opening lead, cashing the suit outright — already
    // "incorrect" the instant this lands, regardless of anything after.
    await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand: "declarer", card: { suit: "C", rank: 14 } });

    const last = await playFirstLegalToCompletion(cookie, assessmentId);
    expect(last.status).toBe("completed");
    expect(last.decisionPointStatus).toBe("incorrect");
  });
});
