import { beforeEach, describe, expect, it } from "vitest";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const response = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Auction Drill Test", role });
  return { cookie: getSessionCookie(response), userId: response.body.user.id as string };
}
beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("auction drill route", () => {
  it("requires a learner and lists the reviewed drills without an answer key", async () => {
    const instructor = await signup("auction-drill-instructor@example.in", "instructor");
    expect((await request().get("/bidding-practice/auction").set("Cookie", instructor.cookie)).status).toBe(403);
    signupIpLimiter.resetKey("direct");

    const learner = await signup("auction-drill-learner@example.in");
    const response = await request().get("/bidding-practice/auction").set("Cookie", learner.cookie);
    expect(response.status).toBe(200);
    expect(response.body.system.versionId).toBe("bridgeguru-pilot-natural-v1");
    expect(response.body.drills.length).toBeGreaterThan(0);
    expect(response.body.drills[0]).not.toHaveProperty("hands");
    expect(response.body.drills[0]).not.toHaveProperty("par");
  });

  it("runs the bot for the other three seats and pauses for the learner", async () => {
    const learner = await signup("auction-drill-run@example.in");
    const response = await request().post("/bidding-practice/auction").set("Cookie", learner.cookie)
      .send({ drillVersionId: "respond-with-stayman-v1", learnerCalls: [] });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("in_progress");
    expect(response.body.turn).toBe("S");
    expect(response.body.waitingForLearner).toBe(true);
    expect(response.body.legalCallKeys).toContain("2C");
    expect(response.body).not.toHaveProperty("par");
  });

  it("scores the completed auction against par", async () => {
    const learner = await signup("auction-drill-par@example.in");
    const response = await request().post("/bidding-practice/auction").set("Cookie", learner.cookie)
      .send({ drillVersionId: "open-and-raise-v1", learnerCalls: [{ type: "bid", level: 1, strain: "S" }, { type: "bid", level: 4, strain: "S" }] });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("complete");
    expect(response.body.par.reached).toBe(true);
    expect(response.body.contractLabel).toBe(response.body.par.label);
    expect(response.body.learnerReview.every((entry: { result: string }) => entry.result === "preferred")).toBe(true);
  });

  it("rejects an illegal learner call", async () => {
    const learner = await signup("auction-drill-illegal@example.in");
    const response = await request().post("/bidding-practice/auction").set("Cookie", learner.cookie)
      .send({ drillVersionId: "respond-with-stayman-v1", learnerCalls: [{ type: "bid", level: 1, strain: "S" }] });
    expect(response.status).toBe(400);
  });
});
