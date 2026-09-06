import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { defenceTrainerLimiter, signupIpLimiter, weaknessProfileLimiter } from "@/lib/server/rateLimit";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Drill Test", role });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

type LoosePlay = { suit: string; rank: number };

async function playDefenceToEnd(cookie: string, start: { attemptId: string } & Record<string, unknown>) {
  let state = start as Record<string, unknown>;
  const attemptId = start.attemptId;
  for (let i = 0; i < 40 && state.status === "in_progress"; i++) {
    const key = (state.legalCardKeys as string[])[0];
    const card = (state.yourHand as LoosePlay[]).find((c) => `${c.suit}${c.rank}` === key);
    expect(card, `legal card ${key} in West's hand`).toBeTruthy();
    state = (await request().post(`/defence/${attemptId}/play`).set("Cookie", cookie).send({ card })).body;
  }
  return state;
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("generated drills — defence trainer", () => {
  it("builds, plays and scores a generated West-defends hand, and lists it", async () => {
    const learner = await signup("gen-defence@example.in");
    defenceTrainerLimiter.resetKey(learner.userId);

    const started = await request()
      .post("/defence/generate")
      .set("Cookie", learner.cookie)
      .send({ theme: "didnt-hold-up-on-defence" });
    expect(started.status).toBe(200);
    expect(started.body.generated).toBe(true);
    expect(started.body.dealVersionId).toMatch(/^gen:/);
    expect(started.body.yourHand).toHaveLength(13);
    expect(started.body.status).toBe("in_progress");

    // resume mid-deal
    const resumed = await request().get(`/defence/${started.body.attemptId}`).set("Cookie", learner.cookie);
    expect(resumed.body.attemptId).toBe(started.body.attemptId);
    expect(resumed.body.generated).toBe(true);

    defenceTrainerLimiter.resetKey(learner.userId);
    const done = await playDefenceToEnd(learner.cookie, started.body);
    expect(done.status).toBe("complete");
    expect(typeof done.parDefenderTricks).toBe("number");
    expect(["par", "below_par"]).toContain(done.result);
    expect(Array.isArray(done.postMortem)).toBe(true);

    const ladder = await request().get("/defence").set("Cookie", learner.cookie);
    expect(ladder.status).toBe(200);
    expect(Array.isArray(ladder.body.generated)).toBe(true);
    const entry = ladder.body.generated.find((g: { themeSlug: string }) => g.themeSlug === "didnt-hold-up-on-defence");
    expect(entry).toBeTruthy();
    expect(entry.difficulty).toMatchObject({ score: expect.any(Number), band: expect.any(String) });
  }, 60000);

  it("404s a theme that has no West-defends skeleton", async () => {
    const learner = await signup("gen-defence-miss@example.in");
    defenceTrainerLimiter.resetKey(learner.userId);
    const res = await request()
      .post("/defence/generate")
      .set("Cookie", learner.cookie)
      .send({ theme: "finesse-wrong-card" });
    expect(res.status).toBe(404);
  });
});

describe("generated drills — self-serve declarer practice", () => {
  it("creates a guided one-decision self_drill, plays it, and feeds the weakness profile", async () => {
    const learner = await signup("gen-practice@example.in");

    const created = await request()
      .post("/practice-assignments/self-drill")
      .set("Cookie", learner.cookie)
      .send({ theme: "finesse-wrong-card" });
    expect(created.status).toBe(200);
    const assignmentId = created.body.assignmentId as string;
    expect(assignmentId).toBeTruthy();

    const view = await request().get(`/practice-assignments/${assignmentId}`).set("Cookie", learner.cookie);
    expect(view.status).toBe(200);
    expect(view.body.origin).toBe("self_drill");
    expect(view.body.conceptVersionId).toBeNull();
    expect(view.body.dealVersionId).toMatch(/^gen:/);
    // Guided drill: pre-played to the decision, learner already on turn.
    expect(view.body.status).toBe("in_progress");
    expect(["N", "S"]).toContain(view.body.turn);
    // Deliberately not `>= 1`. driveToDecision can find the graded decision
    // inside the first trick — or on the opening lead — in which case no trick
    // has *completed* yet and tricksSoFar is 0, which the drill supports (the
    // instruction renders "You are 0 tricks in"). Asserting >= 1 made this test
    // seed-dependent and it failed roughly one run in six. What actually
    // distinguishes a guided drill from an unguided one is `status`, asserted
    // above: only the guided branch sets it to in_progress with a play log.
    expect(Array.isArray(view.body.tricks)).toBe(true);

    // One card — the decision — and the drill plays itself out and completes.
    const legal = new Set(view.body.legalCardKeys as string[]);
    const card = (view.body.hands[view.body.turn] as LoosePlay[]).find((c) => legal.has(`${c.suit}${c.rank}`));
    expect(card).toBeTruthy();
    const after = await request()
      .post(`/practice-assignments/${assignmentId}/play`)
      .set("Cookie", learner.cookie)
      .send({ seat: view.body.turn, card });
    expect(after.body.status).toBe("completed");
    expect(after.body.tricks.length).toBe(13);

    weaknessProfileLimiter.resetKey(learner.userId);
    const profile = await request().get("/improve").set("Cookie", learner.cookie);
    expect(profile.status).toBe(200);
    expect(profile.body.cardPlay.bySource.practice).toBeGreaterThanOrEqual(1);
  }, 60000);

  it("404s a theme whose skeleton is not a declarer seat", async () => {
    const learner = await signup("gen-practice-miss@example.in");
    const res = await request()
      .post("/practice-assignments/self-drill")
      .set("Cookie", learner.cookie)
      .send({ theme: "didnt-hold-up-on-defence" });
    expect(res.status).toBe(404);
  });
});
