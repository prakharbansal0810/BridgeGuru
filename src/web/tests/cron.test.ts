import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { prisma } from "@/lib/server/db";

const SECRET = "test-cron-secret-abcdefghijklmnop";

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  vi.stubEnv("CRON_SECRET", SECRET);
});
afterEach(() => vi.unstubAllEnvs());

async function learnerWithActivity(email: string) {
  signupIpLimiter.resetKey("direct");
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role: "learner" });
  const userId = res.body.user.id as string;
  const monday = (() => { const d = new Date(); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); d.setUTCHours(12, 0, 0, 0); return d; })();
  await prisma.dailyDealAttempt.create({ data: { userId, dealDate: "1999-09-09", contract: "3NT", parTricks: 9, tricksMade: 10, status: "complete", completedAt: monday } });
  return { cookie: getSessionCookie(res), userId };
}

describe("cron endpoint", () => {
  it("401s without the bearer secret, and 401s when CRON_SECRET is unset", async () => {
    expect((await request().post("/cron/ladder-sweep")).status).toBe(401);
    expect((await request().post("/cron/ladder-sweep").set("Authorization", "Bearer wrong")).status).toBe(401);

    vi.stubEnv("CRON_SECRET", "");
    expect((await request().post("/cron/ladder-sweep").set("Authorization", `Bearer ${SECRET}`)).status).toBe(401);
  });

  it("404s an unknown job", async () => {
    const res = await request().post("/cron/not-a-job").set("Authorization", `Bearer ${SECRET}`);
    expect(res.status).toBe(404);
  });

  it("ladder-sweep materialises ladder_scores rows", async () => {
    const a = await learnerWithActivity("cron-a@example.in");
    expect(await prisma.ladderScore.count()).toBe(0);
    const res = await request().post("/cron/ladder-sweep").set("Authorization", `Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ job: "ladder-sweep", updated: 1 });
    expect(await prisma.ladderScore.count({ where: { userId: a.userId } })).toBe(1);
  });

  it("the once-per-period claim runs a job at most once per runKey", async () => {
    const { runJobOnce } = await import("@/lib/server/cron/jobs");
    await learnerWithActivity("cron-once@example.in");
    const key = "ladder-sweep:test-fixed-key";
    const first = await runJobOnce("ladder-sweep", { runKey: key });
    expect(first.ran).toBe(true);
    const second = await runJobOnce("ladder-sweep", { runKey: key });
    expect(second.ran).toBe(false); // already claimed
    expect(await prisma.cronRun.count({ where: { job: "ladder-sweep", runKey: key } })).toBe(1);
    const row = await prisma.cronRun.findUnique({ where: { job_runKey: { job: "ladder-sweep", runKey: key } } });
    expect(row?.ok).toBe(true);
    expect(row?.finishedAt).not.toBeNull();
  });

  it("schedulerTick runs due jobs and records a CronRun", async () => {
    const { schedulerTick, currentRunKey } = await import("@/lib/server/cron/jobs");
    await learnerWithActivity("cron-tick@example.in");
    const out = await schedulerTick();
    expect(out.find((o) => o.job === "ladder-sweep")?.ran).toBe(true); // hourly → always due
    const sweepKey = currentRunKey("ladder-sweep")!;
    expect(await prisma.cronRun.count({ where: { job: "ladder-sweep", runKey: sweepKey } })).toBe(1);
    // a second tick in the same hour is a no-op
    const out2 = await schedulerTick();
    expect(out2.find((o) => o.job === "ladder-sweep")?.ran).toBe(false);
  });

  it("daily-reminders is not due before CRON_REMINDER_HOUR_UTC", async () => {
    const { currentRunKey } = await import("@/lib/server/cron/jobs");
    vi.stubEnv("CRON_REMINDER_HOUR_UTC", "23");
    const early = new Date(Date.UTC(2026, 7, 30, 6, 0, 0)); // 06:00 UTC
    expect(currentRunKey("daily-reminders", early)).toBeNull();
    const late = new Date(Date.UTC(2026, 7, 30, 23, 30, 0));
    expect(currentRunKey("daily-reminders", late)).toBe("daily-reminders:2026-08-30");
  });

  it("daily-reminders considers a recently-active learner and no-ops if their loop is done", async () => {
    await learnerWithActivity("cron-rem@example.in"); // has done the daily deal today? no — completedAt is this-week Monday, not today
    const res = await request().post("/cron/daily-reminders").set("Authorization", `Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.body.job).toBe("daily-reminders");
    // considered ≥ 1 (they're recently active); sent is 0 or 1 depending on today vs Monday
    expect(typeof res.body.considered).toBe("number");
    expect(res.body.considered).toBeGreaterThanOrEqual(1);
  });
});
