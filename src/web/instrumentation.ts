/**
 * Server startup hook — runs once per Next.js server instance, before any
 * request is served (see node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md).
 *
 * Its one job today is starting the abandoned-checkout sweep introduced by
 * ADR-003. Every reserved-but-unpaid seat carries a deadline, and something
 * has to come along and act on it; without this the reservations are
 * written but never released.
 */

const SWEEP_INTERVAL_MS = 60 * 1000;

export async function register(): Promise<void> {
  // Guarded on the runtime: instrumentation also runs in the Edge runtime,
  // which has no Prisma and no long-lived process to hang an interval off.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Imported dynamically, inside the guard: a static import would pull
  // Prisma into the Edge bundle too, where it cannot build.
  const { expirePendingPayments } = await import("./lib/server/payments/paymentReaper");
  const { logger } = await import("./lib/server/logger");

  // Safe to run in every replica concurrently: expirePendingPayments
  // settles each row with an updateMany conditioned on it still being
  // `pending`, so two overlapping sweeps cannot double-release a seat —
  // the second one simply updates nothing. That property is what lets this
  // live in the app process instead of needing a leader-elected CronJob.
  const timer = setInterval(() => {
    expirePendingPayments().catch((err) => {
      // Never let a sweep failure take the server down — the next tick
      // retries, and the rows it missed keep their deadlines.
      logger.error({ err }, "Payment expiry sweep failed");
    });
  }, SWEEP_INTERVAL_MS);

  // Don't hold the process open on shutdown just for a timer; in-flight
  // requests should decide when the server exits, not this.
  timer.unref?.();

  logger.info({ intervalMs: SWEEP_INTERVAL_MS }, "Payment expiry sweep started");
}
