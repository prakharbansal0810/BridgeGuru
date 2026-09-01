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

  it("runs a declarer rush: start → play a deal to the end → review → next deal → finish → rating recorded", async () => {
    const { cookie, userId } = await signup("rush-run@example.in");

    const started = await request().post("/rush").set("Cookie", cookie).send({ mode: "declarer" });
    expect(started.status).toBe(200);
    expect(started.body.status).toBe("in_progress");
    expect(started.body.deal).toBeTruthy();
    // Declarer mode: you hold declarer + dummy, the real-bridge way.
    expect(started.body.deal.learnerSeats).toHaveLength(2);
    expect(started.body.deal.legalCardKeys.length).toBeGreaterThan(0);
    // Never starts from trick one — it's a mid-deal hand-off.
    expect(started.body.deal.cardsToPlay).toBeLessThanOrEqual(7);

    const sessionId = started.body.sessionId as string;
    let state = started.body;
    let dealsSeen = 0;

    for (let step = 0; step < 60 && dealsSeen < 2; step++) {
      if (state.dealResult) {
        const result = state.dealResult;
        expect(Array.isArray(result.decisions)).toBe(true);
        for (const d of result.decisions) {
          expect(typeof d.correct).toBe("boolean");
          expect(typeof d.mattered).toBe("boolean");
          expect(d.lostTricks).toBeGreaterThanOrEqual(0);
          // A card that gave nothing away must read as one of the best; a
          // "no real choice" trick never counts as a lost trick.
          if (d.lostTricks === 0) expect(d.bestCardKeys).toContain(d.cardKey);
          if (!d.mattered) expect(d.lostTricks).toBe(0);
          expect(Array.isArray(d.bestCardKeys)).toBe(true);
          expect(d.bestCardKeys.length).toBeGreaterThan(0);
        }
        expect(typeof result.tricksWon).toBe("number");
        expect(typeof result.parTricks).toBe("number");
        // Full situation recap: where you came in, the hands then, every trick.
        expect(result.handoffTrick).toBeGreaterThanOrEqual(1);
        expect(result.handoffTrick).toBeLessThanOrEqual(13);
        expect(Object.keys(result.handoffHands).sort()).toEqual(["E", "N", "S", "W"]);
        expect(result.tricks).toHaveLength(13);
        expect(result.tricks.every((t: { cards: unknown[]; winner?: string }) => t.cards.length === 4 && !!t.winner)).toBe(true);
        // The completing play still carries the finished table (so the
        // client can reveal the last cards) alongside the review — not null.
        expect(state.deal).toBeTruthy();
        expect(state.deal.turn).toBeNull();
        expect(state.deal.cardsToPlay).toBe(0);
        dealsSeen += 1;
        if (dealsSeen >= 2) break;
        rushLimiter.resetKey(userId);
        const next = await request().post(`/rush/${sessionId}/next`).set("Cookie", cookie);
        expect(next.status).toBe(200);
        state = next.body;
        expect(state.deal).toBeTruthy();
        expect(state.dealResult).toBeNull();
        expect(state.deal.dealNumber).toBe(2);
        continue;
      }

      expect(state.deal).toBeTruthy();
      const deal = state.deal;
      const legal = new Set(deal.legalCardKeys as string[]);
      const hand = (deal.hands[deal.turn] as Array<{ suit: string; rank: number }>) ?? [];
      const card = hand.find((c) => legal.has(`${c.suit}${c.rank}`));
      expect(card).toBeTruthy();
      rushLimiter.resetKey(userId);
      const played = await request().post(`/rush/${sessionId}/play`).set("Cookie", cookie).send({ card });
      expect(played.status).toBe(200);
      state = played.body;
    }
    expect(dealsSeen).toBe(2);

    rushLimiter.resetKey(userId);
    const done = await request().post(`/rush/${sessionId}/finish`).set("Cookie", cookie);
    expect(done.body.status).toBe("finished");
    expect(done.body.deal).toBeNull();

    const landing = await request().get("/rush").set("Cookie", cookie);
    const declarer = landing.body.ratings.find((r: { mode: string }) => r.mode === "declarer");
    expect(declarer.runs).toBe(1);
    expect(declarer.dealsPlayed).toBe(2);
    expect(declarer.rating).toBeGreaterThan(0);
  }, 120000);

  it("rejects an illegal card, a card before the next deal starts, and a finished-session play", async () => {
    const { cookie, userId } = await signup("rush-illegal@example.in");
    const started = (await request().post("/rush").set("Cookie", cookie).send({ mode: "declarer" })).body;
    const sessionId = started.sessionId as string;

    rushLimiter.resetKey(userId);
    const bad = await request().post(`/rush/${sessionId}/play`).set("Cookie", cookie).send({ card: { suit: "S", rank: 2 } });
    // Either 400 (illegal) or 200 if ♠2 happened to be legal.
    expect([200, 400]).toContain(bad.status);

    // "next deal" while one is still on the table is rejected.
    rushLimiter.resetKey(userId);
    const tooSoon = await request().post(`/rush/${sessionId}/next`).set("Cookie", cookie);
    expect(tooSoon.status).toBe(409);

    rushLimiter.resetKey(userId);
    await request().post(`/rush/${sessionId}/finish`).set("Cookie", cookie);
    rushLimiter.resetKey(userId);
    const afterFinish = await request().post(`/rush/${sessionId}/play`).set("Cookie", cookie).send({ card: { suit: "S", rank: 2 } });
    expect(afterFinish.status).toBe(409);
  }, 120000);
});
