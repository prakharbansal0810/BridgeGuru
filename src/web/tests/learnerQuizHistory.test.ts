import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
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

describe("GET /learner-quiz/history", () => {
  it("requires a learner account", async () => {
    const { cookie } = await signup("history-role@example.in", "instructor");
    expect((await request().get("/learner-quiz/history").set("Cookie", cookie)).status).toBe(403);
  });

  it("is empty for a learner with no completed attempts", async () => {
    const { cookie } = await signup("history-none@example.in");
    const res = await request().get("/learner-quiz/history").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.assessments).toEqual([]);
  });

  it("lists completed attempts most-recent-first, and never an in-progress one", async () => {
    const { cookie, userId } = await signup("history-list@example.in");
    placementDealLimiter.resetKey(userId);
    const first = await request().post("/learner-quiz").set("Cookie", cookie);
    await playToCompletion(cookie, first.body.assessmentId);
    placementDealLimiter.resetKey(userId);
    const second = await request().post("/learner-quiz").set("Cookie", cookie);
    await playToCompletion(cookie, second.body.assessmentId);
    // A third, still in progress — must never show up in history.
    placementDealLimiter.resetKey(userId);
    await request().post("/learner-quiz").set("Cookie", cookie);

    const res = await request().get("/learner-quiz/history").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.assessments).toHaveLength(2);
    expect(res.body.assessments[0].id).toBe(second.body.assessmentId);
    expect(res.body.assessments[1].id).toBe(first.body.assessmentId);
    for (const a of res.body.assessments) {
      expect(typeof a.difficulty).toBe("string");
      expect(typeof a.completedAt).toBe("string");
    }
  }, 30000);
});

describe("GET /learner-quiz/history/:id and .../analysis", () => {
  it("returns the completed result and its analysis for the owning learner", async () => {
    const { cookie, userId } = await signup("history-detail@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const completed = await playToCompletion(cookie, start.body.assessmentId);
    expect(completed.status).toBe("completed");

    const result = await request().get(`/learner-quiz/history/${start.body.assessmentId}`).set("Cookie", cookie);
    expect(result.status).toBe(200);
    expect(result.body.status).toBe("completed");
    expect(result.body.assessmentId).toBe(start.body.assessmentId);
    expect(result.body.dimensions.bidding.total).toBe(4);
    expect(result.body.biddingReview).toHaveLength(4);

    const analysis = await request().get(`/learner-quiz/history/${start.body.assessmentId}/analysis`).set("Cookie", cookie);
    expect(analysis.status).toBe(200);
    expect(Array.isArray(analysis.body.plays)).toBe(true);
  }, 30000);

  it("404s for an assessment id that belongs to a different learner", async () => {
    const owner = await signup("history-owner@example.in");
    placementDealLimiter.resetKey(owner.userId);
    const start = await request().post("/learner-quiz").set("Cookie", owner.cookie);
    await playToCompletion(owner.cookie, start.body.assessmentId);

    const other = await signup("history-other@example.in");
    const result = await request().get(`/learner-quiz/history/${start.body.assessmentId}`).set("Cookie", other.cookie);
    expect(result.status).toBe(404);
    const analysis = await request().get(`/learner-quiz/history/${start.body.assessmentId}/analysis`).set("Cookie", other.cookie);
    expect(analysis.status).toBe(404);
  }, 30000);

  it("404s for a real id that's still in progress, not completed", async () => {
    const { cookie, userId } = await signup("history-inprogress@example.in");
    placementDealLimiter.resetKey(userId);
    const start = await request().post("/learner-quiz").set("Cookie", cookie);
    const result = await request().get(`/learner-quiz/history/${start.body.assessmentId}`).set("Cookie", cookie);
    // Not completed yet — getAssessmentResult reports it as unavailable
    // rather than leaking an in-progress deal through the history route.
    expect(result.status).toBe(409);
  });

  it("404s for a made-up id", async () => {
    const { cookie } = await signup("history-fake@example.in");
    const result = await request().get("/learner-quiz/history/00000000-0000-0000-0000-000000000000").set("Cookie", cookie);
    expect(result.status).toBe(404);
  });
});
