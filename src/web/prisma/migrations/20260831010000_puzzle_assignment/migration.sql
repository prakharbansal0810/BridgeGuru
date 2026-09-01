-- A puzzle can be assigned by an instructor to one of their students. The
-- learner finds it under their instructor lessons and solves it signed in;
-- `assigneeSolvedAt` records the first correct solve by that learner so the
-- instructor sees it land. Unassigned puzzles (the shareable-link kind) are
-- unaffected — both columns stay null.

ALTER TABLE "puzzles"
  ADD COLUMN "assignedToId" TEXT,
  ADD COLUMN "assigneeSolvedAt" TIMESTAMP(3);

ALTER TABLE "puzzles"
  ADD CONSTRAINT "puzzles_assignedToId_fkey"
  FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "puzzles_assignedToId_createdAt_idx" ON "puzzles"("assignedToId", "createdAt");
