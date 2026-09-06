import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { logger } from "../logger";
import { sweepLadder } from "../habit/ladder";
import { sendDailyLoopReminder } from "../notify/transactional";

// Scheduled jobs. Two ways in, both funnelling through `runJobOnce`:
//   1. the in-process scheduler (instrumentation.ts), on a timer — no
//      external cron needed for the platform to work;
//   2. an authenticated POST /api/cron/:job, for a manual run or an
//      external scheduler that wants tighter timing.
// A CronRun row per (job, period) is claimed with a unique insert, so a job
// fires at most once per period no matter how many replicas or ticks race
// for it. See docs/deploy/DEPLOY.md §9.

export const CRON_JOBS = ["daily-reminders", "ladder-sweep"] as const;
export type CronJob = (typeof CRON_JOBS)[number];

export function isCronJob(name: string): name is CronJob {
  return (CRON_JOBS as readonly string[]).includes(name);
}

/** Auth: constant-length compare of the bearer token against CRON_SECRET. */
export function cronAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // the HTTP endpoint never runs unless configured
  const token = header?.startsWith("Bearer ") ? header.slice(7) : header;
  if (!token || token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

// ---- the jobs themselves --------------------------------------------------

/** Email every recently-active learner who still has something undone today. */
async function sendDailyReminders(): Promise<{ considered: number; sent: number }> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const active = await prisma.user.findMany({
    where: {
      roles: { some: { role: "learner" } },
      childOf: { is: null }, // child accounts have no contact channel of their own
      OR: [{ email: { not: null } }, { phone: { not: null } }],
    },
    select: { id: true },
  });
  const [d, r, s] = await Promise.all([
    prisma.dailyDealAttempt.findMany({ where: { completedAt: { gte: since } }, select: { userId: true } }),
    prisma.principleReview.findMany({ where: { lastReviewedAt: { gte: since } }, select: { userId: true } }),
    prisma.rushSession.findMany({ where: { finishedAt: { gte: since } }, select: { userId: true } }),
  ]);
  const recentlyActive = new Set<string>([...d, ...r, ...s].map((x) => x.userId));
  const targets = active.filter((u) => recentlyActive.has(u.id));

  let sent = 0;
  for (const u of targets) {
    try {
      await sendDailyLoopReminder(u.id); // no-op if their loop is already done
      sent += 1;
    } catch (err) {
      logger.error({ err, userId: u.id }, "daily-reminder send failed");
    }
  }
  return { considered: targets.length, sent };
}

async function runJobBody(name: CronJob): Promise<Record<string, unknown>> {
  switch (name) {
    case "daily-reminders":
      return sendDailyReminders();
    case "ladder-sweep":
      return sweepLadder();
  }
}

// ---- scheduling + the once-per-period claim -----------------------------

const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
const utcHour = (d = new Date()) => d.toISOString().slice(0, 13); // "YYYY-MM-DDTHH"

/** The reminder fires once per UTC day, at/after this hour (default 17:00 UTC). */
export function reminderHourUtc(): number {
  const n = Number(process.env.CRON_REMINDER_HOUR_UTC);
  return Number.isFinite(n) && n >= 0 && n <= 23 ? n : 17;
}

/** The runKey for a job's current period, or null if it should not run yet. */
export function currentRunKey(job: CronJob, now = new Date()): string | null {
  if (job === "ladder-sweep") return `ladder-sweep:${utcHour(now)}`; // hourly
  // daily-reminders: once a day, only from the configured hour onward
  if (now.getUTCHours() < reminderHourUtc()) return null;
  return `daily-reminders:${utcDay(now)}`;
}

/**
 * Claim (job, runKey) and run the body. Returns { ran: false } if another
 * replica/tick already claimed this period, or if the job isn't due yet.
 */
export async function runJobOnce(
  job: CronJob,
  opts: { runKey?: string; force?: boolean } = {},
): Promise<{ ran: boolean; runKey: string | null; result?: Record<string, unknown> }> {
  const runKey = opts.runKey ?? currentRunKey(job);
  if (!runKey) return { ran: false, runKey: null };

  if (!opts.force) {
    // skipDuplicates rather than catching P2002: the claim losing a race is
    // the normal path (every tick after the first in a period), and letting
    // it throw made Prisma log `prisma:error` on each one — ~288 lines/day of
    // noise that buries real errors in `kubectl logs`. count === 0 means
    // another replica/tick already holds this period.
    const { count } = await prisma.cronRun.createMany({ data: [{ job, runKey }], skipDuplicates: true });
    if (count === 0) return { ran: false, runKey };
  } else {
    await prisma.cronRun.upsert({ where: { job_runKey: { job, runKey } }, create: { job, runKey }, update: { startedAt: new Date(), finishedAt: null, ok: false } });
  }

  const startedAt = Date.now();
  try {
    const result = await runJobBody(job);
    await prisma.cronRun.update({
      where: { job_runKey: { job, runKey } },
      data: { finishedAt: new Date(), ok: true, result: result as unknown as Prisma.InputJsonValue },
    });
    logger.info({ job, runKey, ms: Date.now() - startedAt, result }, "cron job finished");
    return { ran: true, runKey, result: { job, ...result } };
  } catch (err) {
    await prisma.cronRun.update({
      where: { job_runKey: { job, runKey } },
      data: { finishedAt: new Date(), ok: false, result: { error: String(err) } },
    }).catch(() => {});
    logger.error({ err, job, runKey }, "cron job failed");
    throw err;
  }
}

/** One scheduler tick: attempt every job that's due. Safe to call often. */
export async function schedulerTick(now = new Date()): Promise<Array<{ job: CronJob; ran: boolean }>> {
  const out: Array<{ job: CronJob; ran: boolean }> = [];
  for (const job of CRON_JOBS) {
    try {
      const { ran } = await runJobOnce(job, { runKey: currentRunKey(job, now) ?? undefined });
      out.push({ job, ran });
    } catch (err) {
      logger.error({ err, job }, "scheduler tick: job threw");
      out.push({ job, ran: false });
    }
  }
  return out;
}

/**
 * The manual/external entry point (POST /api/cron/:job). Runs the job now,
 * forcing past the once-per-period lock so an operator can always trigger it.
 */
export async function runCronJob(name: CronJob): Promise<Record<string, unknown>> {
  const { result } = await runJobOnce(name, { runKey: currentRunKey(name) ?? `${name}:manual:${new Date().toISOString()}`, force: true });
  return result ?? { job: name, ran: false };
}
