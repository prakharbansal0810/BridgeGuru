CREATE TYPE "InstructorPracticeReviewStatus" AS ENUM ('reviewed', 'follow_up');

CREATE TABLE "instructor_practice_reviews" (
  "id" TEXT NOT NULL,
  "practiceAssignmentId" TEXT NOT NULL,
  "status" "InstructorPracticeReviewStatus" NOT NULL DEFAULT 'reviewed',
  "privateNote" TEXT NOT NULL DEFAULT '',
  "learnerFeedback" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "instructor_practice_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "instructor_practice_reviews_practiceAssignmentId_key"
ON "instructor_practice_reviews"("practiceAssignmentId");

CREATE INDEX "instructor_practice_reviews_status_updatedAt_idx"
ON "instructor_practice_reviews"("status", "updatedAt");

ALTER TABLE "instructor_practice_reviews"
ADD CONSTRAINT "instructor_practice_reviews_practiceAssignmentId_fkey"
FOREIGN KEY ("practiceAssignmentId") REFERENCES "card_play_practice_assignments"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
