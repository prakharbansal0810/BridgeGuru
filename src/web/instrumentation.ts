/**
 * Server startup hook — runs once per Next.js server instance, before any
 * request is served (see node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md).
 *
 * Two in-process timers hang off it:
 *   - the abandoned-checkout sweep (ADR-003) — releases reserved-but-unpaid
 *     seats past their deadline;
 *   - the scheduled-job tick (ADR-012 / ADR-013) — the daily-loop reminder
 *     email and the weekly-ladder sweep. Each job claims a CronRun row per
 *     period, so racing replicas/ticks run it at most once.
 * Both are safe to run in every replica: the operations are idempotent or
 * claim-guarded, so no leader election / external CronJob is required.
 */

const SWEEP_INTERVAL_MS = 60 * 1000;
const CRON_TICK_MS = 5 * 60 * 1000;

export async function register(): Promise<void> {
  // Guarded on the runtime: instrumentation also runs in the Edge runtime,
  // which has no Prisma and no long-lived process to hang an interval off.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Imported dynamically, inside the guard: a static import would pull
  // Prisma into the Edge bundle too, where it cannot build.
  const { expirePendingPayments } = await import("./lib/server/payments/paymentReaper");
  const { schedulerTick } = await import("./lib/server/cron/jobs");
  const { logger } = await import("./lib/server/logger");

  const sweep = setInterval(() => {
    expirePendingPayments().catch((err) => {
      logger.error({ err }, "Payment expiry sweep failed");
    });
  }, SWEEP_INTERVAL_MS);
  sweep.unref?.();

  // Skip the in-process scheduler with CRON_IN_PROCESS=0 (e.g. when an
  // external k8s CronJob owns the schedule instead).
  if (process.env.CRON_IN_PROCESS !== "0") {
    const runTick = () =>
      schedulerTick().catch((err) => logger.error({ err }, "Scheduler tick failed"));
    const tick = setInterval(runTick, CRON_TICK_MS);
    tick.unref?.();
    void runTick(); // once at boot, so a fresh deploy catches up immediately
    logger.info({ intervalMs: CRON_TICK_MS }, "In-process job scheduler started");
  }

  logger.info({ intervalMs: SWEEP_INTERVAL_MS }, "Payment expiry sweep started");
}
