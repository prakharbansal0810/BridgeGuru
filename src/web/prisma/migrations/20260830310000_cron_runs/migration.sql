-- Scheduled-job run ledger: one row per (job, period), claimed with a unique
-- insert so a job fires at most once per period across replicas and ticks.

CREATE TABLE "cron_runs" (
  "id"         TEXT NOT NULL,
  "job"        TEXT NOT NULL,
  "runKey"     TEXT NOT NULL,
  "startedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "ok"         BOOLEAN NOT NULL DEFAULT false,
  "result"     JSONB,
  CONSTRAINT "cron_runs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "cron_runs_job_runKey_key" ON "cron_runs"("job", "runKey");
CREATE INDEX "cron_runs_job_startedAt_idx" ON "cron_runs"("job", "startedAt");
