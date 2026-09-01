-- Instructor-authored class notes, one set per computed class occurrence.

CREATE TABLE "class_notes" (
  "id"               TEXT NOT NULL,
  "instructorId"     TEXT NOT NULL,
  "slotIndex"        INTEGER NOT NULL,
  "occurrenceDate"   TEXT NOT NULL,
  "summary"          TEXT NOT NULL DEFAULT '',
  "discussionPoints" TEXT NOT NULL DEFAULT '',
  "learnings"        TEXT NOT NULL DEFAULT '',
  "actionItems"      JSONB NOT NULL DEFAULT '[]',
  "published"        BOOLEAN NOT NULL DEFAULT false,
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,
  CONSTRAINT "class_notes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "class_notes_instructorId_slotIndex_occurrenceDate_key" ON "class_notes"("instructorId", "slotIndex", "occurrenceDate");
CREATE INDEX "class_notes_instructorId_occurrenceDate_idx" ON "class_notes"("instructorId", "occurrenceDate");
ALTER TABLE "class_notes" ADD CONSTRAINT "class_notes_instructorId_fkey"
  FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
