import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

// Messaging is gated by assertVerified (see lib/server/session.ts) — verify
// immediately so these tests exercise messaging itself, not the gate
// (that's tests/verificationGate.test.ts's job).
async function signup(email: string, name: string) {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: name,
    role: "learner",
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST /messages", () => {
  it("sends a message and it appears in the recipient's thread", async () => {
    const a = await signup("msg-a1@example.in", "Alice");
    const b = await signup("msg-b1@example.in", "Bob");

    const res = await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: b.userId, body: "Hi Bob" });
    expect(res.status).toBe(201);
    expect(res.body.message.body).toBe("Hi Bob");
    expect(res.body.message.senderId).toBe(a.userId);
    expect(res.body.message.recipientId).toBe(b.userId);

    const thread = await request().get(`/messages/threads/${a.userId}`).set("Cookie", b.cookie);
    expect(thread.status).toBe(200);
    expect(thread.body.counterpartName).toBe("Alice");
    expect(thread.body.messages).toHaveLength(1);
    expect(thread.body.messages[0].body).toBe("Hi Bob");
  });

  it("refuses to message yourself", async () => {
    const a = await signup("msg-a2@example.in", "Alice");
    const res = await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: a.userId, body: "Hi me" });
    expect(res.status).toBe(400);
  });

  it("404s for a nonexistent recipient", async () => {
    const a = await signup("msg-a3@example.in", "Alice");
    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: "00000000-0000-0000-0000-000000000000", body: "Hello?" });
    expect(res.status).toBe(404);
  });

  it("requires authentication", async () => {
    const b = await signup("msg-b4@example.in", "Bob");
    const res = await request().post("/messages").send({ recipientId: b.userId, body: "Hi" });
    expect(res.status).toBe(401);
  });
});

describe("GET /messages/threads", () => {
  it("lists one thread per counterpart, most recently active first", async () => {
    const a = await signup("msg-a5@example.in", "Alice");
    const b = await signup("msg-b5@example.in", "Bob");
    const c = await signup("msg-c5@example.in", "Carol");

    await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: b.userId, body: "Hi Bob" });
    await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: c.userId, body: "Hi Carol" });
    // messages.createdAt is TIMESTAMP(3) (millisecond) and listThreads sorts
    // by it with no tiebreaker, so two POSTs this close together can land in
    // the same millisecond under load and make the assertion below flaky —
    // this is the message whose relative order the test actually depends on
    // (it must sort after "Hi Carol" for Bob's thread to rank first).
    await new Promise((resolve) => setTimeout(resolve, 5));
    await request().post("/messages").set("Cookie", b.cookie).send({ recipientId: a.userId, body: "Hey Alice" });

    const threads = await request().get("/messages/threads").set("Cookie", a.cookie);
    expect(threads.status).toBe(200);
    expect(threads.body.threads).toHaveLength(2);
    // Bob's thread is most recently active (his reply came last).
    expect(threads.body.threads[0].counterpartName).toBe("Bob");
    expect(threads.body.threads[0].lastMessage).toBe("Hey Alice");
    expect(threads.body.threads[0].lastMessageMine).toBe(false);
    expect(threads.body.threads[1].counterpartName).toBe("Carol");
    expect(threads.body.threads[1].lastMessageMine).toBe(true);
  });

  it("counts unread messages and clears the count once the thread is read", async () => {
    const a = await signup("msg-a6@example.in", "Alice");
    const b = await signup("msg-b6@example.in", "Bob");

    await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: b.userId, body: "One" });
    await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: b.userId, body: "Two" });

    const before = await request().get("/messages/threads").set("Cookie", b.cookie);
    expect(before.body.threads[0].unreadCount).toBe(2);

    const unreadCountRes = await request().get("/messages/unread-count").set("Cookie", b.cookie);
    expect(unreadCountRes.body.count).toBe(2);

    // Viewing the thread marks it read.
    await request().get(`/messages/threads/${a.userId}`).set("Cookie", b.cookie);

    const after = await request().get("/messages/threads").set("Cookie", b.cookie);
    expect(after.body.threads[0].unreadCount).toBe(0);

    const unreadAfter = await request().get("/messages/unread-count").set("Cookie", b.cookie);
    expect(unreadAfter.body.count).toBe(0);
  });

  it("requires authentication", async () => {
    const res = await request().get("/messages/threads");
    expect(res.status).toBe(401);
  });
});
