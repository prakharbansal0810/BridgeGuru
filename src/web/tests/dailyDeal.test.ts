import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { dailyDealLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { dealForDate, todayKey } from "@/lib/server/daily/dailyDeal";
import { SEATS } from "@/lib/server/bridge/types";
import { prisma } from "@/lib/server/db";

async function signup(email: string) {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Daily", role: "learner" });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function playToEnd(cookie: string) {
  let state = (await request().post("/daily").set("Cookie", cookie)).body;
  for (let i = 0; i < 60 && state.status === "in_progress"; i++) {
    if (!state.turn || (state.turn !== "N" && state.turn !== "S")) break;
    const legal = new Set(state.legalCardKeys as string[]);
    const src = state.turn === "N" ? state.dummy : state.yourHand;
    const card = (src as Array<{ suit: string; rank: number }>).find((c) => legal.has(`${c.suit}${c.rank}`));
    expect(card).toBeTruthy();
    state = (await request().post("/daily/play").set("Cookie", cookie).send({ hand: state.turn, card })).body;
  }
  return state;
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("deal of the day", () => {
  it("is the same deal for a given date, everywhere", () => {
    const a = dealForDate("2026-08-30");
    const b = dealForDate("2026-08-30");
    expect(a).toEqual(b);
    expect(a).not.toEqual(dealForDate("2026-08-31"));
    const all = SEATS.flatMap((s) => a.hands[s]);
    expect(all.length).toBe(52);
    expect(new Set(all.map((c) => `${c.suit}${c.rank}`)).size).toBe(52);
    expect(a.contract.declarer).toBe("S");
  });

  it("picks a contract North/South's strength can plausibly attempt", () => {
    const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
    const seen = new Set<string>();
    for (let d = 1; d <= 45; d++) {
      const deal = dealForDate(`2026-10-${String(d).padStart(2, "0")}`);
      const combined = [...deal.hands.N, ...deal.hands.S].reduce((n, c) => n + (HCP[c.rank] ?? 0), 0);
      const target = 6 + deal.contract.level;
      expect(deal.contract.level).toBeLessThanOrEqual(6);
      // No game bid on a weak pack, no slam bid without real values.
      if (target >= 10) expect(combined).toBeGreaterThanOrEqual(20);
      if (target >= 12) expect(combined).toBeGreaterThanOrEqual(28);
      seen.add(`${deal.contract.level}${deal.contract.strain}`);
    }
    expect(seen.size).toBeGreaterThan(2); // the heuristic still varies day to day
  });

  it("plays through, scores vs par, and builds a shareable result + streak", async () => {
    const learner = await signup("daily-run@example.in");
    dailyDealLimiter.resetKey(learner.userId);

    const landing = await request().get("/daily").set("Cookie", learner.cookie);
    expect(landing.status).toBe(200);
    expect(landing.body.date).toBe(todayKey());
    expect(landing.body.attempt).toBeNull();

    const done = await playToEnd(learner.cookie);
    expect(done.status).toBe("complete");
    expect(done.tricksMade).toBeGreaterThanOrEqual(0);
    expect(done.tricksMade).toBeLessThanOrEqual(13);

    const result = await request().get("/daily/result").set("Cookie", learner.cookie);
    expect(result.status).toBe(200);
    expect(result.body.tricksMade).toBe(done.tricksMade);
    expect(typeof result.body.parTricks).toBe("number");
    expect(result.body.shareText).toMatch(/BridgeGuru Deal/);
    expect(result.body.streak).toBe(1);
    // only player today → no percentile yet
    expect(result.body.beatPct).toBeNull();

    // a second GET /daily now shows the completed attempt and streak
    const after = await request().get("/daily").set("Cookie", learner.cookie);
    expect(after.body.streak).toBe(1);
    expect(after.body.attempt.status).toBe("complete");

    // "Walk through this deal" — all four hands + the graded N/S decisions
    const walk = await request().get("/daily/analysis").set("Cookie", learner.cookie);
    expect(walk.status).toBe(200);
    expect(walk.body.tricks).toHaveLength(13);
    expect(Object.keys(walk.body.hands).sort()).toEqual(["E", "N", "S", "W"]);
    expect(walk.body.hands.S).toHaveLength(13);
    expect(Array.isArray(walk.body.analysis.plays)).toBe(true);
    expect(typeof walk.body.analysis.totalTricksLost).toBe("number");
  }, 60000);

  it("409s the walk-through before the deal is finished", async () => {
    const learner = await signup("daily-walk-early@example.in");
    dailyDealLimiter.resetKey(learner.userId);
    await request().post("/daily").set("Cookie", learner.cookie);
    expect((await request().get("/daily/analysis").set("Cookie", learner.cookie)).status).toBe(409);
  });

  it("allows only one attempt per day and 409s replay", async () => {
    const learner = await signup("daily-once@example.in");
    dailyDealLimiter.resetKey(learner.userId);
    await playToEnd(learner.cookie);
    dailyDealLimiter.resetKey(learner.userId);
    const replay = await request().post("/daily/play").set("Cookie", learner.cookie).send({ hand: "S", card: { suit: "S", rank: 2 } });
    expect(replay.status).toBe(409);
  }, 60000);

  it("lets a logged-out visitor play the same deal statelessly", async () => {
    const open = await request().get("/daily/public");
    expect(open.status).toBe(200);
    expect(open.body.state.guest).toBe(true);
    expect(open.body.contract).toBe((await request().get("/daily/public")).body.contract); // deterministic

    let s = open.body.state;
    for (let i = 0; i < 60 && s.status === "in_progress"; i++) {
      if (s.turn !== "N" && s.turn !== "S") break;
      const legal = new Set(s.legalCardKeys as string[]);
      const src = s.turn === "N" ? s.dummy : s.yourHand;
      const card = (src as Array<{ suit: string; rank: number }>).find((c) => legal.has(`${c.suit}${c.rank}`));
      expect(card).toBeTruthy();
      s = (await request().post("/daily/public/play").send({ playLog: s.playLog, hand: s.turn, card })).body;
    }
    expect(s.status).toBe("complete");
    expect(s.outcome).toMatch(/tricks/);
    expect(s.shareText).toMatch(/BridgeGuru Deal/);
    // no DB rows for a guest
    expect(await prisma.dailyDealAttempt.count()).toBe(0);
  }, 60000);

  it("rejects a tampered guest play log", async () => {
    const open = (await request().get("/daily/public")).body.state;
    const res = await request().post("/daily/public/play").send({
      playLog: [{ seat: "S", card: { suit: "S", rank: 2 } }, { seat: "S", card: { suit: "S", rank: 3 } }],
      hand: "S",
      card: open.yourHand[0],
    });
    expect(res.status).toBe(400);
  });

  it("computes a percentile once two players have finished", async () => {
    const a = await signup("daily-a@example.in");
    signupIpLimiter.resetKey("direct");
    const b = await signup("daily-b@example.in");
    dailyDealLimiter.resetKey(a.userId);
    dailyDealLimiter.resetKey(b.userId);
    await playToEnd(a.cookie);
    await playToEnd(b.cookie);
    const ra = await request().get("/daily/result").set("Cookie", a.cookie);
    expect(ra.body.playersToday).toBe(2);
    expect(ra.body.beatPct === null || (ra.body.beatPct >= 0 && ra.body.beatPct <= 100)).toBe(true);
  }, 90000);
});
