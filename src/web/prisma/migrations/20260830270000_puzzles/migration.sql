-- Creator & classroom toolkit (roadmap item 12): shareable one-decision puzzles.

CREATE TABLE "puzzles" (
  "id"              TEXT NOT NULL,
  "slug"            TEXT NOT NULL,
  "creatorId"       TEXT NOT NULL,
  "title"           TEXT NOT NULL,
  "source"          TEXT NOT NULL,
  "dealData"        JSONB NOT NULL,
  "playLog"         JSONB NOT NULL,
  "seat"            TEXT NOT NULL,
  "bestCardKeys"    JSONB NOT NULL,
  "worstLossTricks" INTEGER NOT NULL DEFAULT 1,
  "prompt"          TEXT NOT NULL,
  "solveCount"      INTEGER NOT NULL DEFAULT 0,
  "solvedCount"     INTEGER NOT NULL DEFAULT 0,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "puzzles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "puzzles_slug_key" ON "puzzles"("slug");
CREATE INDEX "puzzles_creatorId_createdAt_idx" ON "puzzles"("creatorId", "createdAt");
ALTER TABLE "puzzles" ADD CONSTRAINT "puzzles_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
