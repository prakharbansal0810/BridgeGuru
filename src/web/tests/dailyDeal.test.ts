import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { dailyDealLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { dealForDate, todayKey } from "@/lib/server/daily/dailyDeal";
import { SEATS } from "@/lib/server/bridge/types";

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
  }, 60000);

  it("allows only one attempt per day and 409s replay", async () => {
    const learner = await signup("daily-once@example.in");
    dailyDealLimiter.resetKey(learner.userId);
    await playToEnd(learner.cookie);
    dailyDealLimiter.resetKey(learner.userId);
    const replay = await request().post("/daily/play").set("Cookie", learner.cookie).send({ hand: "S", card: { suit: "S", rank: 2 } });
    expect(replay.status).toBe(409);
  }, 60000);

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
