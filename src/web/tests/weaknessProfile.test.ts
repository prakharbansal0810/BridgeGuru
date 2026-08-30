import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { placementDealLimiter, signupIpLimiter, weaknessProfileLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { completePlacementBidding } from "./helpers/placement";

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
    expect(res.body.cardPlay.themes).toEqual([]);
    expect(res.body.bidding.attempts).toBe(0);
    expect(res.body.focus).toEqual([]);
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
    expect(res.body.cardPlay.dealsPending).toBe(0);
    expect(typeof res.body.cardPlay.totalMistakes).toBe("number");
    expect(typeof res.body.cardPlay.totalTricksBled).toBe("number");
    expect(Array.isArray(res.body.cardPlay.themes)).toBe(true);
    for (const theme of res.body.cardPlay.themes) {
      expect(typeof theme.slug).toBe("string");
      expect(theme.tricksBled).toBeGreaterThanOrEqual(0);
      expect(["declarer", "defence"]).toContain(theme.pillar);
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
