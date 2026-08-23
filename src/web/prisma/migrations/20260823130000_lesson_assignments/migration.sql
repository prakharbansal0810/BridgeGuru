CREATE TYPE "LessonAssignmentStatus" AS ENUM ('assigned', 'completed');

CREATE TABLE "lesson_assignments" (
  "id" TEXT NOT NULL,
  "instructorId" TEXT NOT NULL,
  "learnerId" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "lessonRevisionId" TEXT NOT NULL,
  "slotIndex" INTEGER NOT NULL,
  "occurrenceDate" TEXT NOT NULL,
  "status" "LessonAssignmentStatus" NOT NULL DEFAULT 'assigned',
  "reflection" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lesson_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "lesson_assignments_bookingId_slotIndex_occurrenceDate_key"
ON "lesson_assignments"("bookingId", "slotIndex", "occurrenceDate");

CREATE INDEX "lesson_assignments_instructorId_occurrenceDate_idx"
ON "lesson_assignments"("instructorId", "occurrenceDate");

CREATE INDEX "lesson_assignments_learnerId_status_occurrenceDate_idx"
ON "lesson_assignments"("learnerId", "status", "occurrenceDate");

ALTER TABLE "lesson_assignments" ADD CONSTRAINT "lesson_assignments_instructorId_fkey"
FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lesson_assignments" ADD CONSTRAINT "lesson_assignments_learnerId_fkey"
FOREIGN KEY ("learnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lesson_assignments" ADD CONSTRAINT "lesson_assignments_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lesson_assignments" ADD CONSTRAINT "lesson_assignments_lessonRevisionId_fkey"
FOREIGN KEY ("lessonRevisionId") REFERENCES "lesson_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
