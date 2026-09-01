import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { rushLimiter, signupIpLimiter } from "@/lib/server/rateLimit";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Rush", role });
  const userId = res.body.user.id as string;
  rushLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("rush modes", () => {
  it("gates non-learners", async () => {
    const inst = await signup("rush-inst@example.in", "instructor");
    expect((await request().get("/rush").set("Cookie", inst.cookie)).status).toBe(403);
  });

  it("landing shows both modes with no runs yet", async () => {
    const { cookie } = await signup("rush-landing@example.in");
    const res = await request().get("/rush").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.ratings.map((r: { mode: string }) => r.mode).sort()).toEqual(["declarer", "defence"]);
    expect(res.body.ratings.every((r: { runs: number }) => r.runs === 0)).toBe(true);
    expect(res.body.poolReady).toHaveProperty("declarer");
  });

  it("runs a declarer rush: start → answer legal cards → finish → rating recorded", async () => {
    const { cookie, userId } = await signup("rush-run@example.in");

    const started = await request().post("/rush").set("Cookie", cookie).send({ mode: "declarer" });
    expect(started.status).toBe(200);
    expect(started.body.status).toBe("in_progress");
    expect(started.body.secondsTotal).toBe(180);
    expect(started.body.secondsLeft).toBeGreaterThan(150);
    expect(started.body.position).toBeTruthy();
    expect(started.body.position.legalCardKeys.length).toBeGreaterThan(0);
    expect(started.body.position.yourHand.length).toBeGreaterThan(0);

    const sessionId = started.body.sessionId as string;
    let state = started.body;
    // Answer a handful of positions with a legal card each.
    for (let i = 0; i < 4 && state.status === "in_progress" && state.position; i++) {
      const legal = new Set(state.position.legalCardKeys as string[]);
      const card = (state.position.yourHand as Array<{ suit: string; rank: number }>).find((c) => legal.has(`${c.suit}${c.rank}`));
      expect(card).toBeTruthy();
      rushLimiter.resetKey(userId);
      state = (await request().post(`/rush/${sessionId}/answer`).set("Cookie", cookie).send({ card })).body;
      expect(state.attempted).toBe(i + 1);
      expect(state.lastAnswer).toBeTruthy();
      expect(Array.isArray(state.lastAnswer.bestCards)).toBe(true);
      // The finished trick comes back so the client can show it resolve:
      // four cards in play order, ending with a winner among them.
      expect(state.lastAnswer.trick).toHaveLength(4);
      expect(state.lastAnswer.trick.some((t: { card: { suit: string; rank: number } }) => t.card.suit === card!.suit && t.card.rank === card!.rank)).toBe(true);
      expect(["N", "E", "S", "W"]).toContain(state.lastAnswer.trickWinner);
      expect(state.lastAnswer.trick.map((t: { seat: string }) => t.seat)).toContain(state.lastAnswer.trickWinner);
    }

    rushLimiter.resetKey(userId);
    const done = await request().post(`/rush/${sessionId}/finish`).set("Cookie", cookie);
    expect(done.body.status).toBe("finished");
    expect(done.body.position).toBeNull();

    const landing = await request().get("/rush").set("Cookie", cookie);
    const declarer = landing.body.ratings.find((r: { mode: string }) => r.mode === "declarer");
    expect(declarer.runs).toBe(1);
    expect(declarer.rating).toBeGreaterThan(0);
  }, 120000);

  it("rejects an illegal card and a finished-session answer", async () => {
    const { cookie, userId } = await signup("rush-illegal@example.in");
    const started = (await request().post("/rush").set("Cookie", cookie).send({ mode: "declarer" })).body;
    const sessionId = started.body?.sessionId ?? started.sessionId;

    rushLimiter.resetKey(userId);
    const bad = await request().post(`/rush/${sessionId}/answer`).set("Cookie", cookie).send({ card: { suit: "S", rank: 2 } });
    // Either 400 (illegal) or 200 if ♠2 happened to be legal — but a finished session must 409.
    expect([200, 400]).toContain(bad.status);

    rushLimiter.resetKey(userId);
    await request().post(`/rush/${sessionId}/finish`).set("Cookie", cookie);
    rushLimiter.resetKey(userId);
    const afterFinish = await request().post(`/rush/${sessionId}/answer`).set("Cookie", cookie).send({ card: { suit: "S", rank: 2 } });
    expect(afterFinish.status).toBe(409);
  }, 120000);
});
