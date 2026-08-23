CREATE TYPE "CardPlayPracticeStatus" AS ENUM ('assigned', 'in_progress', 'completed');

CREATE TABLE "card_play_practice_assignments" (
  "id" TEXT NOT NULL,
  "lessonAssignmentId" TEXT NOT NULL,
  "instructorId" TEXT NOT NULL,
  "learnerId" TEXT NOT NULL,
  "conceptVersionId" TEXT NOT NULL,
  "dealVersionId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "instruction" TEXT NOT NULL,
  "dealData" JSONB NOT NULL,
  "playLog" JSONB NOT NULL DEFAULT '[]',
  "status" "CardPlayPracticeStatus" NOT NULL DEFAULT 'assigned',
  "currentTurn" TEXT,
  "decisionPointStatus" TEXT NOT NULL DEFAULT 'pending',
  "declarerTricksWon" INTEGER,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "card_play_practice_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "card_play_practice_assignments_lessonAssignmentId_dealVersionId_key"
ON "card_play_practice_assignments"("lessonAssignmentId", "dealVersionId");

CREATE INDEX "card_play_practice_assignments_learnerId_status_assignedAt_idx"
ON "card_play_practice_assignments"("learnerId", "status", "assignedAt");

CREATE INDEX "card_play_practice_assignments_instructorId_assignedAt_idx"
ON "card_play_practice_assignments"("instructorId", "assignedAt");

CREATE INDEX "card_play_practice_assignments_learnerId_conceptVersionId_idx"
ON "card_play_practice_assignments"("learnerId", "conceptVersionId");

ALTER TABLE "card_play_practice_assignments" ADD CONSTRAINT "card_play_practice_assignments_lessonAssignmentId_fkey"
FOREIGN KEY ("lessonAssignmentId") REFERENCES "lesson_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "card_play_practice_assignments" ADD CONSTRAINT "card_play_practice_assignments_instructorId_fkey"
FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "card_play_practice_assignments" ADD CONSTRAINT "card_play_practice_assignments_learnerId_fkey"
FOREIGN KEY ("learnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
