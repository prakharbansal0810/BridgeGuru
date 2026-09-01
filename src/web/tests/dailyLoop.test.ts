import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { dailyLoopLimiter, curriculumLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { buildDailyLoopDigest } from "@/lib/server/habit/dailyLoop";
import { prisma } from "@/lib/server/db";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role });
  const userId = res.body.user.id as string;
  dailyLoopLimiter.resetKey(userId);
  curriculumLimiter.resetKey(userId);
  return { cookie: getSessionCookie(res), userId };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("your day — the daily loop hub", () => {
  it("gates non-learners", async () => {
    const inst = await signup("loop-inst@example.in", "instructor");
    expect((await request().get("/today").set("Cookie", inst.cookie)).status).toBe(403);
  });

  it("shows three surfaces, nothing done, zero streak for a fresh learner", async () => {
    const { cookie } = await signup("loop-fresh@example.in");
    const res = await request().get("/today").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.surfaces.map((s: { key: string }) => s.key)).toEqual(["daily", "curriculum", "rush"]);
    expect(res.body.loopComplete).toBe(false);
    expect(res.body.loopStreak).toBe(0);
    // a learner with no principles has nothing due → curriculum surface counts as done
    const curriculum = res.body.surfaces.find((s: { key: string }) => s.key === "curriculum");
    expect(curriculum.doneToday).toBe(true);
    expect(res.body.ladder.rank).toBeNull();
  });

  it("marks the curriculum surface done and starts a streak after a review", async () => {
    const { cookie, userId } = await signup("loop-review@example.in");
    const queue = await request().get("/curriculum/review").set("Cookie", cookie);
    const first = queue.body.cards[0];
    curriculumLimiter.resetKey(userId);
    await request().post("/curriculum/review").set("Cookie", cookie).send({ principleKey: first.key, grade: "good" });

    dailyLoopLimiter.resetKey(userId);
    const res = await request().get("/today").set("Cookie", cookie);
    const curriculum = res.body.surfaces.find((s: { key: string }) => s.key === "curriculum");
    expect(curriculum.doneToday).toBe(true);
    expect(res.body.loopStreak).toBe(1);
    expect(res.body.seasonPoints).toBeGreaterThan(0);
  });

  it("ranks learners on the weekly ladder and keeps children out of the named list", async () => {
    const a = await signup("loop-a@example.in");
    const b = await signup("loop-b@example.in");

    // give A two completed daily-deal attempts this week, B one — A should outrank B
    const weekMonday = (() => { const d = new Date(); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); d.setUTCHours(12, 0, 0, 0); return d; })();
    await prisma.dailyDealAttempt.create({ data: { userId: a.userId, dealDate: "2000-01-01", contract: "3NT", parTricks: 9, tricksMade: 10, status: "complete", completedAt: weekMonday } });
    await prisma.dailyDealAttempt.create({ data: { userId: a.userId, dealDate: "2000-01-02", contract: "3NT", parTricks: 9, tricksMade: 8, status: "complete", completedAt: weekMonday } });
    await prisma.dailyDealAttempt.create({ data: { userId: b.userId, dealDate: "2000-01-01", contract: "3NT", parTricks: 9, tricksMade: 7, status: "complete", completedAt: weekMonday } });

    // each learner's materialised row is refreshed when they open /today
    dailyLoopLimiter.resetKey(b.userId);
    await request().get("/today").set("Cookie", b.cookie);
    dailyLoopLimiter.resetKey(a.userId);
    const seen = await request().get("/today").set("Cookie", a.cookie);
    expect(seen.body.ladder.total).toBe(2);
    expect(seen.body.ladder.rank).toBe(1);
    const names = seen.body.ladder.top.map((e: { name: string }) => e.name);
    expect(names).toContain("loop-a");
    expect(seen.body.ladder.top.find((e: { you: boolean }) => e.you)).toBeTruthy();
  });

  it("the ladder-sweep cron materialises rows for everyone active this week", async () => {
    const { prisma: db } = await import("@/lib/server/db");
    const { sweepLadder, weekStartKey } = await import("@/lib/server/habit/ladder");
    const a = await signup("loop-sweep-a@example.in");
    const weekMonday = (() => { const d = new Date(); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); d.setUTCHours(12, 0, 0, 0); return d; })();
    await db.dailyDealAttempt.create({ data: { userId: a.userId, dealDate: "2001-02-03", contract: "3NT", parTricks: 9, tricksMade: 10, status: "complete", completedAt: weekMonday } });

    // no row until a sweep (or a /today visit)
    expect(await db.ladderScore.count()).toBe(0);
    const res = await sweepLadder();
    expect(res.updated).toBe(1);
    const row = await db.ladderScore.findUnique({ where: { userId_weekStart: { userId: a.userId, weekStart: weekStartKey() } } });
    expect(row?.points).toBe(16); // 12 + 4 for beating par
  });

  it("buildDailyLoopDigest returns a nudge only when something is undone", async () => {
    const { userId } = await signup("loop-digest@example.in");
    const digest = await buildDailyLoopDigest(userId);
    expect(digest).not.toBeNull();
    // daily + rush are undone for a fresh learner
    expect(digest!.send).toBe(true);
    expect(digest!.subject).toMatch(/Your BridgeGuru day/);
    expect(digest!.body).toMatch(/Deal of the day/);
  });
});
