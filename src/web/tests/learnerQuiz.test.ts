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
