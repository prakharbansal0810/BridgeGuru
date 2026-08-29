import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string, role: "learner" | "instructor") {
  const response = await request().post("/auth/signup").send({ email, password: "password1", displayName: email, role });
  return { cookie: getSessionCookie(response), userId: response.body.user.id as string };
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("reviewed foundations", () => {
  it("serves one public reviewed corpus without exposing answer keys or instructor guidance", async () => {
    const response = await request().get("/foundations");
    expect(response.status).toBe(200);
    expect(response.body.concepts.length).toBeGreaterThanOrEqual(8);
    expect(response.body.concepts[0].versionId).toMatch(/-v1$/);
    expect(response.body.concepts[0]).not.toHaveProperty("instructorNote");
    expect(response.body.concepts[0].knowledgeCheck).not.toHaveProperty("correctIndex");
  });

  it("checks anonymous answers without creating learner progress", async () => {
    const response = await request().post("/foundations").send({ conceptVersionId: "partnership-objective-v1", selectedIndex: 1 });
    expect(response.status).toBe(200);
    expect(response.body.correct).toBe(true);
    expect(response.body.progress).toBeNull();
    expect(await prisma.foundationProgress.count()).toBe(0);
  });

  it("persists completion against the exact reviewed version for learners", async () => {
    const learner = await signup("foundation-learner@example.in", "learner");
    const answer = await request().post("/foundations").set("Cookie", learner.cookie).send({ conceptVersionId: "auction-contract-v1", selectedIndex: 1 });
    expect(answer.body.correct).toBe(true);
    const refreshed = await request().get("/foundations").set("Cookie", learner.cookie);
    expect(refreshed.body.progress).toEqual([expect.objectContaining({ conceptVersionId: "auction-contract-v1" })]);
  });

  it("serves do-it interactions for first-session concepts, answer key stripped", async () => {
    const { concepts } = (await request().get("/foundations")).body;
    const followSuit = concepts.find((c: { versionId: string }) => c.versionId === "tricks-following-v1");
    expect(followSuit.interaction.mode).toBe("pick_card");
    expect(followSuit.interaction.cards).toHaveLength(4);
    expect(followSuit.interaction).not.toHaveProperty("correctIndex");
    expect(followSuit.interaction).not.toHaveProperty("explanation");
    const finesse = concepts.find((c: { versionId: string }) => c.versionId === "finesse-v1");
    expect(finesse.interaction.mode).toBe("pick_card");
    expect(finesse.interaction.cards).toHaveLength(2);
  });

  it("grades an interaction pick and bounds the index by the interaction's own options", async () => {
    // finesse: two cards, the queen (index 1) is right
    const right = await request().post("/foundations").send({ conceptVersionId: "finesse-v1", selectedIndex: 1 });
    expect(right.body.correct).toBe(true);
    expect(right.body.explanation).toMatch(/queen/i);
    const wrong = await request().post("/foundations").send({ conceptVersionId: "finesse-v1", selectedIndex: 0 });
    expect(wrong.body.correct).toBe(false);
    // index 2 is out of range for a 2-card interaction (the MCQ has 3 options)
    const outOfRange = await request().post("/foundations").send({ conceptVersionId: "finesse-v1", selectedIndex: 2 });
    expect(outOfRange.status).toBe(400);
  });
});

describe("private instructor concept annotations", () => {
  it("keeps different instructors' notes and overlays isolated over the same shared version", async () => {
    const first = await signup("annotation-first@example.in", "instructor");
    signupIpLimiter.resetKey("direct");
    const second = await signup("annotation-second@example.in", "instructor");
    const conceptVersionId = "auction-contract-v1";

    await request().put("/instructor-annotations").set("Cookie", first.cookie).send({ conceptVersionId, note: "Teach with a staircase analogy", overlays: [{ sceneId: "auction", type: "arrow", payload: { direction: "up" } }] });
    await request().put("/instructor-annotations").set("Cookie", second.cookie).send({ conceptVersionId, note: "Teach through target-trick arithmetic", overlays: [{ sceneId: "contract", type: "highlight", payload: { value: "six plus level" } }] });

    const firstView = await request().get("/instructor-annotations").set("Cookie", first.cookie);
    const secondView = await request().get("/instructor-annotations").set("Cookie", second.cookie);
    expect(firstView.body.annotations).toHaveLength(1);
    expect(secondView.body.annotations).toHaveLength(1);
    expect(firstView.body.annotations[0].note).toContain("staircase");
    expect(secondView.body.annotations[0].note).toContain("target-trick");
  });
});
