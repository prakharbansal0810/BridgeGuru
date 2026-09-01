import { beforeEach, describe, expect, it } from "vitest";
import { signupIpLimiter, partnershipLimiter } from "@/lib/server/rateLimit";
import { SYSTEM_CARD } from "@/lib/server/partnership/systemCard";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string) {
  signupIpLimiter.resetKey("direct");
  const res = await request()
    .post("/auth/signup")
    .send({ email, password: "password1", displayName: email.split("@")[0], role: "learner" });
  const userId = res.body.user.id as string;
  partnershipLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

async function pair() {
  const a = await signup("pship-a@example.in");
  const b = await signup("pship-b@example.in");
  const invited = await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "pship-b@example.in" });
  expect(invited.status).toBe(200);
  const id = invited.body.partnership.id as string;
  const accepted = await request().post(`/partnership/${id}/respond`).set("Cookie", b.cookie).send({ accept: true });
  expect(accepted.status).toBe(200);
  expect(accepted.body.partnership.status).toBe("active");
  return { a, b, id };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("partnerships", () => {
  it("requires a login", async () => {
    expect((await request().get("/partnership")).status).toBe(401);
  });

  it("invites by email, shows pending to both sides, then accepts", async () => {
    const a = await signup("pship-inv-a@example.in");
    const b = await signup("pship-inv-b@example.in");

    const invited = await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "PSHIP-INV-B@example.in" });
    expect(invited.status).toBe(200);
    expect(invited.body.partnership).toMatchObject({ status: "pending", role: "inviter", awaitingTheirReply: true, awaitingMyReply: false });
    expect(invited.body.partnership.them.name).toBe("pship-inv-b");

    // inviter sees it as pending-sent
    const mineA = await request().get("/partnership").set("Cookie", a.cookie);
    expect(mineA.body.partnership.awaitingTheirReply).toBe(true);

    // invitee sees it as pending-received
    const mineB = await request().get("/partnership").set("Cookie", b.cookie);
    expect(mineB.body.partnership).toMatchObject({ status: "pending", role: "partner", awaitingMyReply: true });
    expect(mineB.body.partnership.them.name).toBe("pship-inv-a");

    const id = invited.body.partnership.id as string;
    const accepted = await request().post(`/partnership/${id}/respond`).set("Cookie", b.cookie).send({ accept: true });
    expect(accepted.body.partnership.status).toBe("active");
    expect(accepted.body.partnership.card).toHaveLength(SYSTEM_CARD.length);
    expect(accepted.body.partnership.card.every((r: { state: string }) => r.state === "incomplete")).toBe(true);
    expect(accepted.body.partnership.summary).toMatchObject({ agreed: 0, split: 0, incomplete: SYSTEM_CARD.length });
  });

  it("rejects unknown identifier, self-invite, and a busy target", async () => {
    const a = await signup("pship-rej-a@example.in");
    await signup("pship-rej-b@example.in");

    expect((await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "nobody@nowhere.in" })).status).toBe(404);
    partnershipLimiter.resetKey(a.userId);
    expect((await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "pship-rej-a@example.in" })).status).toBe(400);

    // a invites b, then a third person also tries to invite b
    partnershipLimiter.resetKey(a.userId);
    await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "pship-rej-b@example.in" });
    const c = await signup("pship-rej-c@example.in");
    expect((await request().post("/partnership/invite").set("Cookie", c.cookie).send({ identifier: "pship-rej-b@example.in" })).status).toBe(409);

    // and a (already inviting) cannot open a second
    partnershipLimiter.resetKey(a.userId);
    expect((await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "pship-rej-c@example.in" })).status).toBe(409);
  });

  it("declining leaves neither side in a partnership", async () => {
    const a = await signup("pship-dec-a@example.in");
    const b = await signup("pship-dec-b@example.in");
    const invited = await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "pship-dec-b@example.in" });
    const id = invited.body.partnership.id as string;
    const declined = await request().post(`/partnership/${id}/respond`).set("Cookie", b.cookie).send({ accept: false });
    expect(declined.status).toBe(200);
    expect(declined.body.partnership).toBeNull();
    expect((await request().get("/partnership").set("Cookie", a.cookie)).body.partnership).toBeNull();
    expect((await request().get("/partnership").set("Cookie", b.cookie)).body.partnership).toBeNull();
  });

  it("tracks each partner's own answers and flags where they differ", async () => {
    const { a, b } = await pair();
    const key = SYSTEM_CARD[0].key; // nt_range

    // a says option 0, b says option 1 → split
    partnershipLimiter.resetKey(a.userId);
    let res = await request().post("/partnership/agreements").set("Cookie", a.cookie).send({ key, myChoice: 0 });
    expect(res.status).toBe(200);
    const rowA = res.body.partnership.card.find((r: { key: string }) => r.key === key);
    expect(rowA).toMatchObject({ mine: 0, theirs: null, state: "incomplete" });

    partnershipLimiter.resetKey(b.userId);
    res = await request().post("/partnership/agreements").set("Cookie", b.cookie).send({ key, myChoice: 1 });
    const rowB = res.body.partnership.card.find((r: { key: string }) => r.key === key);
    expect(rowB).toMatchObject({ mine: 1, theirs: 0, state: "split" });

    // b's view of the same row from a fresh GET
    const seenByA = await request().get("/partnership").set("Cookie", a.cookie);
    const rowFromA = seenByA.body.partnership.card.find((r: { key: string }) => r.key === key);
    expect(rowFromA).toMatchObject({ mine: 0, theirs: 1, state: "split" });

    // they talk, a changes to 1 → agreed; then pin the agreed value
    partnershipLimiter.resetKey(a.userId);
    res = await request().post("/partnership/agreements").set("Cookie", a.cookie).send({ key, myChoice: 1 });
    expect(res.body.partnership.card.find((r: { key: string }) => r.key === key)).toMatchObject({ state: "agreed" });
    partnershipLimiter.resetKey(a.userId);
    res = await request().post("/partnership/agreements").set("Cookie", a.cookie).send({ key, agreedChoice: 1 });
    expect(res.body.partnership.card.find((r: { key: string }) => r.key === key).agreed).toBe(1);
    expect(res.body.partnership.cardRevision).toBeGreaterThan(0);
  });

  it("rejects an out-of-range choice and an unknown agreement key", async () => {
    const { a } = await pair();
    partnershipLimiter.resetKey(a.userId);
    expect((await request().post("/partnership/agreements").set("Cookie", a.cookie).send({ key: SYSTEM_CARD[0].key, myChoice: 99 })).status).toBe(400);
    partnershipLimiter.resetKey(a.userId);
    expect((await request().post("/partnership/agreements").set("Cookie", a.cookie).send({ key: "not_a_key", myChoice: 0 })).status).toBe(404);
  });

  it("ends a partnership and frees both sides to start a new one", async () => {
    const { a, b, id } = await pair();
    expect((await request().post(`/partnership/${id}/end`).set("Cookie", b.cookie)).status).toBe(200);
    expect((await request().get("/partnership").set("Cookie", a.cookie)).body.partnership).toBeNull();
    expect((await request().get("/partnership").set("Cookie", b.cookie)).body.partnership).toBeNull();

    partnershipLimiter.resetKey(a.userId);
    const c = await signup("pship-end-c@example.in");
    const again = await request().post("/partnership/invite").set("Cookie", a.cookie).send({ identifier: "pship-end-c@example.in" });
    expect(again.status).toBe(200);
    expect(c).toBeTruthy();
  });
});
