CREATE TYPE "LessonDraftStatus" AS ENUM ('draft', 'edited', 'taught', 'rejected');
CREATE TYPE "LessonDraftOutcome" AS ENUM ('used', 'lightly_adapted', 'substantially_rewritten', 'rejected');

CREATE TABLE "lesson_drafts" (
  "id" TEXT NOT NULL,
  "instructorId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "learnerLevel" TEXT NOT NULL,
  "objective" TEXT NOT NULL,
  "durationMinutes" INTEGER NOT NULL,
  "conceptVersionIds" JSONB NOT NULL,
  "status" "LessonDraftStatus" NOT NULL DEFAULT 'draft',
  "outcome" "LessonDraftOutcome",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lesson_drafts_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "lesson_revisions" (
  "id" TEXT NOT NULL,
  "lessonDraftId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "document" JSONB NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_revisions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "lesson_drafts_instructorId_updatedAt_idx" ON "lesson_drafts"("instructorId", "updatedAt");
CREATE UNIQUE INDEX "lesson_revisions_lessonDraftId_revisionNumber_key" ON "lesson_revisions"("lessonDraftId", "revisionNumber");
ALTER TABLE "lesson_drafts" ADD CONSTRAINT "lesson_drafts_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_revisions" ADD CONSTRAINT "lesson_revisions_lessonDraftId_fkey" FOREIGN KEY ("lessonDraftId") REFERENCES "lesson_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
