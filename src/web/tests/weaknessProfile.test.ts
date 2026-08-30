import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { defenceTrainerLimiter, placementDealLimiter, signupIpLimiter, weaknessProfileLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { completePlacementBidding } from "./helpers/placement";
import { DEFENCE_DEALS } from "@/lib/server/content/defenceDeals";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Improve Test", role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function playToCompletion(cookie: string, assessmentId: string) {
  await completePlacementBidding(cookie, assessmentId);
  for (let i = 0; i < 60; i++) {
    const mid = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
    if (mid.status === "completed") return mid;
    const seat = mid.turn as "N" | "S";
    const key = mid.legalCardKeys[0] as string;
    const card = mid.hands[seat].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
    const res = (await request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand: seat === "N" ? "dummy" : "declarer", card })).body;
    if (res.status === "completed") return res;
  }
  throw new Error("placement deal did not complete");
}

async function playDefenceToCompletion(cookie: string, dealVersionId: string) {
  let state = (await request().post("/defence").set("Cookie", cookie).send({ dealVersionId })).body;
  const attemptId = state.attemptId as string;
  for (let i = 0; i < 40 && state.status === "in_progress"; i++) {
    const key = state.legalCardKeys[0] as string;
    const card = state.yourHand.find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
    state = (await request().post(`/defence/${attemptId}/play`).set("Cookie", cookie).send({ card })).body;
  }
  return state;
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("GET /improve — weakness profile", () => {
  it("requires a learner account", async () => {
    const { cookie } = await signup("improve-role@example.in", "instructor");
    expect((await request().get("/improve").set("Cookie", cookie)).status).toBe(403);
  });

  it("returns an empty profile for a learner with no completed deals", async () => {
    const { cookie, userId } = await signup("improve-empty@example.in");
    weaknessProfileLimiter.resetKey(userId);
    const res = await request().get("/improve").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.cardPlay.dealsAnalysed).toBe(0);
    expect(res.body.cardPlay.bySource).toEqual({ placement: 0, defence: 0, practice: 0 });
    expect(res.body.cardPlay.themes).toEqual([]);
    expect(res.body.drills).toEqual([]);
    expect(res.body.generatedDrill).toBeNull();
    expect(res.body.trend).toEqual({ recent: [], direction: "not_enough_data" });
    expect(res.body.bidding.attempts).toBe(0);
    expect(res.body.focus).toEqual([]);
  });

  it("folds solo defence trainer mistakes into the same profile", async () => {
    const { cookie, userId } = await signup("improve-defence@example.in");
    defenceTrainerLimiter.resetKey(userId);
    weaknessProfileLimiter.resetKey(userId);
    // A deal where cashing the ace first (the naive first-legal line) bleeds tricks.
    const bleeder = DEFENCE_DEALS.find((d) => d.versionId === "defence-third-hand-high-return-v1")!;
    const done = await playDefenceToCompletion(cookie, bleeder.versionId);
    expect(done.status).toBe("complete");

    const res = await request().get("/improve").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.cardPlay.bySource.defence).toBe(1);
    expect(res.body.cardPlay.bySource.placement).toBe(0);
    expect(res.body.cardPlay.dealsAnalysed).toBe(1);
    expect(res.body.trend.recent.length).toBe(1);
    expect(res.body.trend.recent[0].source).toBe("defence");
    // the first-legal defence line loses tricks, so the profile has content
    expect(res.body.cardPlay.totalMistakes).toBeGreaterThan(0);
    expect(res.body.cardPlay.themes.every((t: { pillar: string }) => ["declarer", "defence"].includes(t.pillar))).toBe(true);
    // a generative drill is produced from the learner's own worst mistake
    if (res.body.cardPlay.themes.length > 0) {
      expect(res.body.drills.length).toBeGreaterThan(0);
      const drill = res.body.drills[0];
      expect(drill.source).toBe("defence");
      expect(drill.href).toBe("/defence");
      expect(drill.trickNumber).toBeGreaterThanOrEqual(1);
      expect(typeof drill.cardPlayed).toBe("string");
    }
  });

  it("aggregates card-play mistakes and bidding reviews after a completed placement", async () => {
    const { cookie, userId } = await signup("improve-data@example.in");
    placementDealLimiter.resetKey(userId);
    weaknessProfileLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const done = await playToCompletion(cookie, start.body.assessmentId);
    expect(done.status).toBe("completed");

    const res = await request().get("/improve").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.cardPlay.dealsAnalysed).toBe(1);
    expect(res.body.cardPlay.bySource.placement).toBe(1);
    expect(res.body.cardPlay.dealsPending).toBe(0);
    expect(typeof res.body.cardPlay.totalMistakes).toBe("number");
    expect(typeof res.body.cardPlay.totalTricksBled).toBe("number");
    expect(Array.isArray(res.body.cardPlay.themes)).toBe(true);
    for (const theme of res.body.cardPlay.themes) {
      expect(typeof theme.slug).toBe("string");
      expect(theme.tricksBled).toBeGreaterThanOrEqual(0);
      expect(["declarer", "defence"]).toContain(theme.pillar);
      expect(Array.isArray(theme.progress.series)).toBe(true);
      expect(theme.progress.series.every((n: number) => typeof n === "number" && n >= 0)).toBe(true);
      expect(["improving", "holding", "slipping", "too_new"]).toContain(theme.progress.direction);
      expect(typeof theme.progress.firstSeen).toBe("string");
    }
    // four placement bids were made (all "pass"), so the bidding view is populated
    expect(res.body.bidding.attempts).toBeGreaterThanOrEqual(4);
    expect(Array.isArray(res.body.bidding.byConcept)).toBe(true);
    expect(Array.isArray(res.body.focus)).toBe(true);
  });

  it("rate-limits repeated profile builds", async () => {
    const { cookie, userId } = await signup("improve-rl@example.in");
    weaknessProfileLimiter.resetKey(userId);
    for (let i = 0; i < 30; i++) {
      expect((await request().get("/improve").set("Cookie", cookie)).status).toBe(200);
    }
    expect((await request().get("/improve").set("Cookie", cookie)).status).toBe(429);
  });
});
