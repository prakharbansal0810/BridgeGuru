-- Rush modes (roadmap item 11): timed one-decision sprints.

CREATE TABLE "RushPosition" (
  "id"              TEXT NOT NULL,
  "mode"            TEXT NOT NULL,
  "band"            INTEGER NOT NULL,
  "themeSlug"       TEXT NOT NULL,
  "dealData"        JSONB NOT NULL,
  "playLog"         JSONB NOT NULL,
  "seat"            TEXT NOT NULL,
  "decisionSuit"    TEXT NOT NULL,
  "bestCardKeys"    JSONB NOT NULL,
  "worstLossTricks" INTEGER NOT NULL DEFAULT 1,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RushPosition_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RushPosition_mode_band_idx" ON "RushPosition"("mode", "band");

CREATE TABLE "rush_sessions" (
  "id"          TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "mode"        TEXT NOT NULL,
  "score"       INTEGER NOT NULL DEFAULT 0,
  "correct"     INTEGER NOT NULL DEFAULT 0,
  "attempted"   INTEGER NOT NULL DEFAULT 0,
  "bestStreak"  INTEGER NOT NULL DEFAULT 0,
  "level"       INTEGER NOT NULL DEFAULT 1,
  "positionIds" JSONB NOT NULL DEFAULT '[]',
  "answers"     JSONB NOT NULL DEFAULT '[]',
  "status"      TEXT NOT NULL DEFAULT 'in_progress',
  "startedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt"  TIMESTAMP(3),
  CONSTRAINT "rush_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "rush_sessions_userId_finishedAt_idx" ON "rush_sessions"("userId", "finishedAt");
ALTER TABLE "rush_sessions" ADD CONSTRAINT "rush_sessions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
