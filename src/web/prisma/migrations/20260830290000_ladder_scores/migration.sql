-- Materialised weekly ladder totals (roadmap: habit-loop scale).

CREATE TABLE "ladder_scores" (
  "id"        TEXT NOT NULL,
  "userId"    TEXT NOT NULL,
  "weekStart" TEXT NOT NULL,
  "points"    INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ladder_scores_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ladder_scores_userId_weekStart_key" ON "ladder_scores"("userId", "weekStart");
CREATE INDEX "ladder_scores_weekStart_points_idx" ON "ladder_scores"("weekStart", "points");
ALTER TABLE "ladder_scores" ADD CONSTRAINT "ladder_scores_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
