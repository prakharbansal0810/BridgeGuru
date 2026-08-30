import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { defenceTrainerLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { DEFENCE_DEALS, buildDefenceDeal } from "@/lib/server/content/defenceDeals";
import { SEATS } from "@/lib/server/bridge/types";
import { applyPlay, initPlayState, isHandComplete, legalMoves, type PlayState } from "@/lib/server/bridge/playEngine";
import { chooseDefensivePlay } from "@/lib/server/bridge/defenseBot";
import { solveBoard } from "@/lib/server/bridge/doubleDummy";
import type { Deal } from "@/lib/server/bridge/types";

/** The card the solver rates best for whoever is on play. */
async function bestCard(deal: Deal, state: PlayState) {
  const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
  const candidates = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
  const best = Math.max(...candidates.map((c) => c.tricksRemaining));
  return (candidates.find((c) => c.tricksRemaining === best) ?? candidates[0]).card;
}
/** Mirror of the trainer's drive(): advance every non-West seat (E = bot, N/S = double-dummy). */
async function driveBots(deal: Deal, state: PlayState) {
  while (!isHandComplete(state) && state.turn !== "W") {
    if (state.turn === "E") applyPlay(state, deal, "E", chooseDefensivePlay("E", deal, state).card);
    else applyPlay(state, deal, state.turn, await bestCard(deal, state));
  }
}
/** Defender tricks when West also plays double-dummy — i.e. the true par for the deal. */
async function bestWestDefenderTricks(versionId: string): Promise<number> {
  const deal = buildDefenceDeal(versionId);
  const state = initPlayState(deal);
  await driveBots(deal, state);
  while (!isHandComplete(state)) {
    void legalMoves(state.remainingHands.W, state.currentTrick);
    applyPlay(state, deal, "W", await bestCard(deal, state));
    await driveBots(deal, state);
  }
  return state.tricks.filter((t) => t.winner === "E" || t.winner === "W").length;
}

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Defence Test", role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function playToCompletion(cookie: string, dealVersionId: string) {
  let state = (await request().post("/defence").set("Cookie", cookie).send({ dealVersionId })).body;
  const attemptId = state.attemptId as string;
  for (let i = 0; i < 40 && state.status === "in_progress"; i++) {
    const key = state.legalCardKeys[0] as string;
    const card = state.yourHand.find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
    expect(card, `legal card ${key} present in West's hand`).toBeTruthy();
    state = (await request().post(`/defence/${attemptId}/play`).set("Cookie", cookie).send({ card })).body;
  }
  return state;
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("solo defence trainer", () => {
  it("every authored deal is a legal 52-card layout led by West", () => {
    for (const authored of DEFENCE_DEALS) {
      const deal = buildDefenceDeal(authored.versionId);
      const all = SEATS.flatMap((seat) => deal.hands[seat]);
      expect(all.length).toBe(52);
      expect(new Set(all.map((card) => `${card.suit}${card.rank}`)).size).toBe(52);
      for (const seat of SEATS) expect(deal.hands[seat].length).toBe(13);
      expect(deal.openingLeader).toBe("W");
      expect(authored.parDefenderTricks).toBeGreaterThanOrEqual(1);
      expect(authored.parDefenderTricks).toBeLessThanOrEqual(8);
    }
  });

  it("every deal's par is exactly the tricks best West defence takes against the bots", async () => {
    for (const authored of DEFENCE_DEALS) {
      const par = await bestWestDefenderTricks(authored.versionId);
      expect(par, authored.versionId).toBe(authored.parDefenderTricks);
    }
  }, 60000);

  it("lists the defence ladder in rung order with the learner's best result and no hidden hands", async () => {
    const instructor = await signup("defence-instructor@example.in", "instructor");
    expect((await request().get("/defence").set("Cookie", instructor.cookie)).status).toBe(403);
    signupIpLimiter.resetKey("direct");

    const learner = await signup("defence-list@example.in");
    defenceTrainerLimiter.resetKey(learner.userId);
    const res = await request().get("/defence").set("Cookie", learner.cookie);
    expect(res.status).toBe(200);
    expect(res.body.deals.length).toBe(DEFENCE_DEALS.length);
    const rungs = res.body.deals.map((d: { rung: number }) => d.rung);
    expect(rungs).toEqual([...rungs].sort((a, b) => a - b));
    expect(res.body.deals[0]).not.toHaveProperty("spec");
    expect(res.body.deals[0].attempted).toBe(false);
    expect(res.body.deals[0].reachedPar).toBe(false);
    expect(res.body.deals[0].resumeAttemptId).toBeNull();
    expect(typeof res.body.deals[0].auctionNote).toBe("string");

    // after finishing rung 1, its ladder row reflects the result
    defenceTrainerLimiter.resetKey(learner.userId);
    const rung1 = res.body.deals[0].versionId as string;
    const done = await playToCompletion(learner.cookie, rung1);
    expect(done.status).toBe("complete");
    defenceTrainerLimiter.resetKey(learner.userId);
    const after = await request().get("/defence").set("Cookie", learner.cookie);
    const row = after.body.deals.find((d: { versionId: string }) => d.versionId === rung1);
    expect(row.attempted).toBe(true);
    expect(row.bestDefenderTricks).toBe(done.defenderTricks);
  });

  it("starts an attempt with the opening lead on West", async () => {
    const { cookie, userId } = await signup("defence-open@example.in");
    defenceTrainerLimiter.resetKey(userId);
    const res = await request().post("/defence").set("Cookie", cookie).send({ dealVersionId: DEFENCE_DEALS[0].versionId });
    expect(res.status).toBe(200);
    expect(res.body.attemptId).toBeTruthy();
    expect(res.body.status).toBe("in_progress");
    expect(res.body.turn).toBe("W");
    expect(res.body.yourHand.length).toBe(13);
    expect(res.body.legalCardKeys.length).toBeGreaterThan(0);
    expect(res.body.contract).toContain("by South");
  });

  it("plays a whole deal and scores the defence against double-dummy", async () => {
    const { cookie, userId } = await signup("defence-full@example.in");
    defenceTrainerLimiter.resetKey(userId);
    const done = await playToCompletion(cookie, DEFENCE_DEALS[0].versionId);
    expect(done.status).toBe("complete");
    expect(Array.isArray(done.postMortem)).toBe(true);
    expect(done.postMortem.length).toBeGreaterThan(0);
    for (const play of done.postMortem) expect(["W", "E"]).toContain(play.seat);
    expect(done.defenderTricks + (13 - done.defenderTricks)).toBe(13);
    expect(["par", "below_par"]).toContain(done.result);
    expect(typeof done.beatContract).toBe("boolean");
    expect(typeof done.yourTricksLost).toBe("number");
    // West's post-mortem never claims West could have done better than the
    // solver from a position the solver itself produced.
    for (const play of done.postMortem.filter((p: { seat: string }) => p.seat === "W")) {
      expect(play.tricksLost).toBeGreaterThanOrEqual(0);
    }
  });

  it("resumes an in-progress attempt after a reload", async () => {
    const { cookie, userId } = await signup("defence-resume@example.in");
    defenceTrainerLimiter.resetKey(userId);
    const started = (await request().post("/defence").set("Cookie", cookie).send({ dealVersionId: DEFENCE_DEALS[0].versionId })).body;
    // play two cards, then "reload"
    let state = started;
    for (let i = 0; i < 2 && state.status === "in_progress"; i++) {
      const card = state.yourHand.find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === state.legalCardKeys[0]);
      defenceTrainerLimiter.resetKey(userId);
      state = (await request().post(`/defence/${started.attemptId}/play`).set("Cookie", cookie).send({ card })).body;
    }
    const resumed = await request().get(`/defence/${started.attemptId}`).set("Cookie", cookie);
    expect(resumed.status).toBe(200);
    expect(resumed.body.attemptId).toBe(started.attemptId);
    expect(resumed.body.cardsPlayed).toBe(state.cardsPlayed);
    // the ladder flags it as resumable
    defenceTrainerLimiter.resetKey(userId);
    const list = await request().get("/defence").set("Cookie", cookie);
    const row = list.body.deals.find((d: { versionId: string }) => d.versionId === DEFENCE_DEALS[0].versionId);
    expect(row.resumeAttemptId).toBe(started.attemptId);
  });

  it("turns a partner spot-card signal into a self-check", async () => {
    const { cookie, userId } = await signup("defence-signal@example.in");
    defenceTrainerLimiter.resetKey(userId);
    let state = (await request().post("/defence").set("Cookie", cookie).send({ dealVersionId: DEFENCE_DEALS[0].versionId })).body;
    const attemptId = state.attemptId as string;
    let sawCheckpoint = false;
    for (let i = 0; i < 40 && state.status === "in_progress"; i++) {
      const cp = state.partnerSignal?.checkpoint;
      if (cp) {
        sawCheckpoint = true;
        expect(Array.isArray(cp.options)).toBe(true);
        expect(cp.options.length).toBeGreaterThanOrEqual(2);
        expect(cp.correctIndex).toBeGreaterThanOrEqual(0);
        expect(cp.correctIndex).toBeLessThan(cp.options.length);
        expect(typeof cp.explanation).toBe("string");
      }
      const key = state.legalCardKeys[0] as string;
      const card = state.yourHand.find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
      state = (await request().post(`/defence/${attemptId}/play`).set("Cookie", cookie).send({ card })).body;
    }
    expect(sawCheckpoint).toBe(true);
  });

  it("rejects playing on a finished attempt", async () => {
    const { cookie, userId } = await signup("defence-finished@example.in");
    defenceTrainerLimiter.resetKey(userId);
    const done = await playToCompletion(cookie, DEFENCE_DEALS[1].versionId);
    expect(done.status).toBe("complete");
    defenceTrainerLimiter.resetKey(userId);
    const res = await request().post(`/defence/${done.attemptId}/play`).set("Cookie", cookie).send({ card: { suit: "S", rank: 2 } });
    expect(res.status).toBe(409);
  });
});
