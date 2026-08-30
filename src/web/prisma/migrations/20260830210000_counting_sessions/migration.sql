-- Counting trainer: a "count the hand" drill session.
CREATE TABLE "counting_sessions" (
  "id"          TEXT NOT NULL,
  "learnerId"   TEXT NOT NULL,
  "deal"        JSONB NOT NULL,
  "playLog"     JSONB NOT NULL,
  "questions"   JSONB NOT NULL,
  "responses"   JSONB NOT NULL DEFAULT '[]',
  "score"       INTEGER NOT NULL DEFAULT 0,
  "total"       INTEGER NOT NULL,
  "status"      TEXT NOT NULL DEFAULT 'in_progress',
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "counting_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "counting_sessions_learnerId_createdAt_idx"
  ON "counting_sessions"("learnerId", "createdAt");

ALTER TABLE "counting_sessions"
  ADD CONSTRAINT "counting_sessions_learnerId_fkey"
  FOREIGN KEY ("learnerId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
