import "server-only";
import { prisma } from "../db";
import { logger } from "../logger";
import { sweepLadder } from "../habit/ladder";
import { sendDailyLoopReminder } from "../notify/transactional";

// Scheduled jobs, invoked by an authenticated POST to /api/cron/:job. The
// platform has no in-process scheduler; an external trigger (a k8s CronJob,
// a system crontab, GitHub Actions) calls the endpoint on a schedule. See
// docs/deploy/DEPLOY.md.

export const CRON_JOBS = ["daily-reminders", "ladder-sweep"] as const;
export type CronJob = (typeof CRON_JOBS)[number];

export function isCronJob(name: string): name is CronJob {
  return (CRON_JOBS as readonly string[]).includes(name);
}

/** Auth: constant-time-ish compare of the bearer token against CRON_SECRET. */
export function cronAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // never runs unless explicitly configured
  const token = header?.startsWith("Bearer ") ? header.slice(7) : header;
  if (!token || token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

/** Email every active learner who still has something undone in today's loop. */
async function sendDailyReminders(): Promise<{ considered: number; sent: number }> {
  // "Active" = a learner-role account with a contact channel that has done
  // anything in the loop in the last 30 days (so we don't mail dormant or
  // never-started accounts).
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const active = await prisma.user.findMany({
    where: {
      roles: { some: { role: "learner" } },
      childOf: { is: null }, // child accounts have no contact channel of their own
      OR: [{ email: { not: null } }, { phone: { not: null } }],
    },
    select: { id: true },
  });

  // "Active in the last 30d" spans three tables, so filter here.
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

export async function runCronJob(name: CronJob): Promise<Record<string, unknown>> {
  const startedAt = Date.now();
  let result: Record<string, unknown>;
  switch (name) {
    case "daily-reminders":
      result = await sendDailyReminders();
      break;
    case "ladder-sweep":
      result = await sweepLadder();
      break;
  }
  logger.info({ job: name, ms: Date.now() - startedAt, result }, "cron job finished");
  return { job: name, ...result };
}
