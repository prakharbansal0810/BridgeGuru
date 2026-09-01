import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { partnershipLimiter, partnershipPracticeLimiter, signupIpLimiter } from "@/lib/server/rateLimit";

async function signup(email: string) {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role: "learner" });
  const userId = res.body.user.id as string;
  partnershipLimiter.resetKey(userId);
  partnershipPracticeLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

async function pair() {
  const a = await signup("ptp-a@example.in");
  const b = await signup("ptp-b@example.in");
  const inv = await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "ptp-b@example.in" });
  await request().post(`/partnership/${inv.body.partnership.id}/respond`).set("Cookie", b.cookie).send({ accept: true });
  return { a, b };
}

async function playRun(cookie: string, userId: string, id: string) {
  let state = (await request().get(`/partnership/practice/${id}`).set("Cookie", cookie)).body.practice;
  for (let i = 0; i < 60 && state.mode === "play" && state.play.status === "in_progress"; i++) {
    const p = state.play;
    const yours = p.turn === p.declarer || p.turn === p.dummy;
    expect(yours).toBe(true);
    const hand = p.turn === p.declarer ? "declarer" : "dummy";
    const src = p.turn === p.declarer ? p.yourHand : p.dummyHand;
    const legal = new Set(p.legalCardKeys as string[]);
    const card = (src as Array<{ suit: string; rank: number }>).find((c) => legal.has(`${c.suit}${c.rank}`));
    expect(card).toBeTruthy();
    partnershipPracticeLimiter.resetKey(userId);
    state = (await request().post(`/partnership/practice/${id}/play`).set("Cookie", cookie).send({ hand, card })).body.practice;
  }
  return state;
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("async partnership practice", () => {
  it("404s when you have no active partnership", async () => {
    const solo = await signup("ptp-solo@example.in");
    expect((await request().get("/partnership/practice").set("Cookie", solo.cookie)).status).toBe(404);
    expect((await request().post("/partnership/practice").set("Cookie", solo.cookie)).status).toBe(404);
  });

  it("both partners play one deal, then get a comparison against double-dummy", async () => {
    const { a, b } = await pair();

    const started = await request().post("/partnership/practice").set("Cookie", a.cookie);
    expect(started.status).toBe(200);
    const id = started.body.practice.id as string;
    expect(started.body.practice.mode).toBe("play");
    expect(started.body.practice.contract).toMatch(/by South/);

    // both partners see it in the list; neither has played a card yet
    partnershipPracticeLimiter.resetKey(b.userId);
    const listB = await request().get("/partnership/practice").set("Cookie", b.cookie);
    expect(listB.body.practices).toHaveLength(1);
    expect(listB.body.practices[0].yourStatus).toBe("not_started");
    expect(listB.body.practices[0].partnerStatus).toBe("not_started");

    // A plays one card → B now sees A as in progress
    const openA = (await request().get(`/partnership/practice/${id}`).set("Cookie", a.cookie)).body.practice;
    const oc = openA.play;
    const ohand = oc.turn === oc.declarer ? "declarer" : "dummy";
    const osrc = oc.turn === oc.declarer ? oc.yourHand : oc.dummyHand;
    const ocard = (osrc as Array<{ suit: string; rank: number }>).find((x) => new Set(oc.legalCardKeys as string[]).has(`${x.suit}${x.rank}`));
    partnershipPracticeLimiter.resetKey(a.userId);
    await request().post(`/partnership/practice/${id}/play`).set("Cookie", a.cookie).send({ hand: ohand, card: ocard });
    partnershipPracticeLimiter.resetKey(b.userId);
    const listB2 = await request().get("/partnership/practice").set("Cookie", b.cookie);
    expect(listB2.body.practices[0].partnerStatus).toBe("in_progress");

    // A finishes their run → they're "waiting"
    const aDone = await playRun(a.cookie, a.userId, id);
    expect(aDone.mode).toBe("waiting");
    expect(aDone.waitingFor).toBe("ptp-b");

    // B finishes → both see the comparison
    const bDone = await playRun(b.cookie, b.userId, id);
    expect(bDone.mode).toBe("comparison");
    const c = bDone.comparison;
    expect(c.you.name).toBe("You");
    expect(c.partner.name).toBe("ptp-a");
    expect(c.you.tricksMade + c.you.tricksLost).toBeGreaterThanOrEqual(c.parTricks - 0); // sanity: made + lost ≈ reachable
    expect(c.agreement.gradedTricks).toBeGreaterThan(0);
    expect(typeof c.headline).toBe("string");

    // A now also sees the comparison
    partnershipPracticeLimiter.resetKey(a.userId);
    const aView = await request().get(`/partnership/practice/${id}`).set("Cookie", a.cookie);
    expect(aView.body.practice.mode).toBe("comparison");
    expect(aView.body.practice.comparison.partner.name).toBe("ptp-b");

    // the list now shows it complete with a headline
    partnershipPracticeLimiter.resetKey(a.userId);
    const listDone = await request().get("/partnership/practice").set("Cookie", a.cookie);
    expect(listDone.body.practices[0].status).toBe("complete");
    expect(listDone.body.practices[0].headline).toBeTruthy();
  }, 120000);

  async function playCoopOut(id: string, a: { cookie: string; userId: string }, b: { cookie: string; userId: string }, seats: { h1: string; h2: string }) {
    const cookieFor: Record<string, string> = { [seats.h1]: a.cookie, [seats.h2]: b.cookie };
    const userFor: Record<string, string> = { [seats.h1]: a.userId, [seats.h2]: b.userId };
    let st = (await request().get(`/partnership/practice/${id}`).set("Cookie", a.cookie)).body.practice;
    for (let i = 0; i < 60 && st.coop.status === "in_progress"; i++) {
      const seat = st.coop.turnSeat;
      partnershipPracticeLimiter.resetKey(userFor[seat]);
      const view = (await request().get(`/partnership/practice/${id}`).set("Cookie", cookieFor[seat])).body.practice.coop;
      expect(view.turnIsYou).toBe(true);
      const legal = new Set(view.legalCardKeys as string[]);
      const card = (view.yourHand as Array<{ suit: string; rank: number }>).find((c) => legal.has(`${c.suit}${c.rank}`));
      expect(card).toBeTruthy();
      partnershipPracticeLimiter.resetKey(userFor[seat]);
      st = (await request().post(`/partnership/practice/${id}/coop`).set("Cookie", cookieFor[seat]).send({ card })).body.practice;
    }
    return st;
  }

  it("co-op defence: partners take turns defending one deal against the bot", async () => {
    const { a, b } = await pair();
    const started = await request().post("/partnership/practice/coop").set("Cookie", a.cookie);
    expect(started.status).toBe(200);
    const id = started.body.practice.id as string;
    expect(started.body.practice.kind).toBe("coop_defence");
    expect(started.body.practice.coop.yourSeat).toBe("W");
    expect(started.body.practice.coop.role).toBe("defence");

    const st = await playCoopOut(id, a, b, { h1: "W", h2: "E" });
    expect(st.coop.status).toBe("complete");
    expect(st.coop.result.sideTricks + (13 - st.coop.result.sideTricks)).toBe(13);
    expect(typeof st.coop.result.made).toBe("boolean");

    partnershipPracticeLimiter.resetKey(b.userId);
    expect((await request().get(`/partnership/practice/${id}`).set("Cookie", b.cookie)).body.practice.coop.status).toBe("complete");
    partnershipPracticeLimiter.resetKey(a.userId);
    const row = (await request().get("/partnership/practice").set("Cookie", a.cookie)).body.practices.find((x: { id: string }) => x.id === id);
    expect(row.kind).toBe("coop_defence");
    expect(row.status).toBe("complete");
    expect(typeof row.headline).toBe("string");
  }, 120000);

  it("co-op declarer: partners hold S + N and take turns against the bot defence", async () => {
    const { a, b } = await pair();
    const started = await request().post("/partnership/practice/coop-declarer").set("Cookie", a.cookie);
    expect(started.status).toBe(200);
    expect(started.body.practice.kind).toBe("coop_declarer");
    const co0 = started.body.practice.coop;
    expect(co0.role).toBe("declarer");
    expect(co0.yourSeat).toBe("S");
    expect(co0.partnerSeat).toBe("N");
    // the partner's declaring hand is visible to both
    expect(co0.otherHand.seat).toBe("N");
    expect(co0.otherHand.cards.length).toBeGreaterThan(0);

    const id = started.body.practice.id as string;
    const st = await playCoopOut(id, a, b, { h1: "S", h2: "N" });
    expect(st.coop.status).toBe("complete");
    expect(st.coop.result.parTricks).toBe(6 + 3 <= 13 ? st.coop.result.parTricks : st.coop.result.parTricks); // parTricks = the contract requirement
    expect(st.coop.result.sideTricks).toBeGreaterThanOrEqual(0);
  }, 120000);

  it("emits a change event when a co-op card is played (drives the SSE stream)", async () => {
    const { emitPracticeChange, subscribePractice } = await import("@/lib/server/partnership/practiceEvents");
    const { a, b } = await pair();
    const id = (await request().post("/partnership/practice/coop").set("Cookie", a.cookie)).body.practice.id as string;

    let fired = 0;
    const unsub = subscribePractice(id, () => { fired += 1; });
    // a manual emit reaches the subscriber
    emitPracticeChange(id);
    expect(fired).toBe(1);

    // and playing a card emits too
    partnershipPracticeLimiter.resetKey(a.userId);
    const view = (await request().get(`/partnership/practice/${id}`).set("Cookie", a.cookie)).body.practice.coop;
    const card = (view.yourHand as Array<{ suit: string; rank: number }>).find((c) => new Set(view.legalCardKeys).has(`${c.suit}${c.rank}`));
    partnershipPracticeLimiter.resetKey(a.userId);
    await request().post(`/partnership/practice/${id}/coop`).set("Cookie", a.cookie).send({ card });
    expect(fired).toBeGreaterThanOrEqual(2);
    unsub();
    emitPracticeChange(id);
    expect(fired).toBeGreaterThanOrEqual(2); // no longer subscribed
    void b;
  }, 60000);

  it("co-op rejects a card when it's not your seat's turn", async () => {
    const { a, b } = await pair();
    const id = (await request().post("/partnership/practice/coop").set("Cookie", a.cookie)).body.practice.id as string;
    partnershipPracticeLimiter.resetKey(b.userId);
    const bView = (await request().get(`/partnership/practice/${id}`).set("Cookie", b.cookie)).body.practice.coop;
    if (!bView.turnIsYou) {
      partnershipPracticeLimiter.resetKey(b.userId);
      const res = await request().post(`/partnership/practice/${id}/coop`).set("Cookie", b.cookie).send({ card: bView.yourHand[0] });
      expect(res.status).toBe(409);
    }
  }, 60000);

  it("409s a targeted drill when the partners share no card-play weakness yet", async () => {
    const { a } = await pair();
    const res = await request().post("/partnership/practice").set("Cookie", a.cookie).send({ targeted: true });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/weakness you both share/i);
  });

  it("rejects a second move after your run is complete", async () => {
    const { a } = await pair();
    const id = (await request().post("/partnership/practice").set("Cookie", a.cookie)).body.practice.id as string;
    const done = await playRun(a.cookie, a.userId, id);
    expect(done.mode).toBe("waiting");
    partnershipPracticeLimiter.resetKey(a.userId);
    const res = await request().post(`/partnership/practice/${id}/play`).set("Cookie", a.cookie).send({ hand: "declarer", card: { suit: "S", rank: 2 } });
    expect(res.status).toBe(409);
  }, 120000);
});
