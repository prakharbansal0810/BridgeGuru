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

async function playFirstLegal(cookie: string, assessmentId: string) {
  const state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
  const seat = state.turn as "N" | "S";
  const key = state.legalCardKeys[0] as string;
  const card = state.hands[seat].find((c: { suit: string; rank: number }) => `${c.suit}${c.rank}` === key);
  return request().post("/learner-quiz/play").set("Cookie", cookie).send({ assessmentId, hand: seat === "N" ? "dummy" : "declarer", card });
}

async function playToCompletion(cookie: string, assessmentId: string) {
  await completePlacementBidding(cookie, assessmentId);
  let last;
  for (let i = 0; i < 60; i++) {
    const mid = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
    if (mid.status === "completed") { last = mid; break; }
    last = (await playFirstLegal(cookie, assessmentId)).body;
    if (last.status === "completed") break;
  }
  return last;
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("GET /learner-quiz/analysis", () => {
  it("requires a learner account", async () => {
    const { cookie } = await signup("analysis-role@example.in", "instructor");
    expect((await request().get("/learner-quiz/analysis").set("Cookie", cookie)).status).toBe(403);
  });

  it("404s when the learner has no assessment at all", async () => {
    const { cookie } = await signup("analysis-none@example.in");
    expect((await request().get("/learner-quiz/analysis").set("Cookie", cookie)).status).toBe(404);
  });

  it("409s while the current assessment is still in progress", async () => {
    const { cookie, userId } = await signup("analysis-progress@example.in");
    placementDealLimiter.resetKey(userId);
    await request().post("/learner-quiz").set("Cookie", cookie);
    const res = await request().get("/learner-quiz/analysis").set("Cookie", cookie);
    expect(res.status).toBe(409);
  });

  it("analyzes a completed deal and caches the result on the row", async () => {
    const { cookie, userId } = await signup("analysis-complete@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const completed = await playToCompletion(cookie, start.body.assessmentId);
    expect(completed.status).toBe("completed");

    const res = await request().get("/learner-quiz/analysis").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.plays)).toBe(true);
    expect(res.body.plays.length).toBeGreaterThan(0);
    expect(typeof res.body.totalTricksLost).toBe("number");
    for (const play of res.body.plays) {
      expect(["N", "S"]).toContain(play.seat);
      expect(["dummy", "declarer"]).toContain(play.handRole);
      expect(play.trickNumber).toBeGreaterThanOrEqual(1);
      expect(play.trickNumber).toBeLessThanOrEqual(13);
      expect(play.actualTricksRemaining).toBeLessThanOrEqual(play.bestTricksRemaining);
      expect(play.wasOptimal).toBe(play.tricksLost === 0);
      // Every mistake gets grounded, rule-based prose (commentary.ts);
      // an optimal play has nothing to explain.
      if (play.wasOptimal) expect(play.commentary).toBeUndefined();
      else expect(typeof play.commentary).toBe("string");
      if (!play.wasOptimal) expect((play.commentary as string).length).toBeGreaterThan(10);
    }

    // Cached on the row, not recomputed silently on a second read.
    const row = await prisma.placementAssessment.findUniqueOrThrow({ where: { id: start.body.assessmentId } });
    expect(row.dealAnalysis).not.toBeNull();

    const res2 = await request().get("/learner-quiz/analysis").set("Cookie", cookie);
    expect(res2.status).toBe(200);
    expect(res2.body).toEqual(res.body);
  }, 30000);

  it("rejects a stale assessment once a fresh one has been started", async () => {
    const { cookie, userId } = await signup("analysis-stale@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    await playToCompletion(cookie, start.body.assessmentId);
    // Starting a fresh attempt makes the completed one no longer "current" —
    // getDealAnalysis always looks at the most recent row, matching
    // getPlacementState's own convention.
    await request().post("/learner-quiz").set("Cookie", cookie);
    const res = await request().get("/learner-quiz/analysis").set("Cookie", cookie);
    expect(res.status).toBe(409);
  }, 30000);
});
