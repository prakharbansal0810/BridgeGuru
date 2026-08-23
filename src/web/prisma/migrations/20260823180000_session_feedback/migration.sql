CREATE TYPE "SessionConfidenceChange" AS ENUM ('lower', 'unchanged', 'higher');
CREATE TYPE "SessionPace" AS ENUM ('too_slow', 'about_right', 'too_fast');
CREATE TYPE "RenewalIntent" AS ENUM ('likely', 'maybe', 'unlikely', 'not_ready');

CREATE TABLE "session_feedback" (
  "id" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "slotIndex" INTEGER NOT NULL,
  "occurrenceDate" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "confidenceChange" "SessionConfidenceChange" NOT NULL,
  "pace" "SessionPace" NOT NULL,
  "renewalIntent" "RenewalIntent" NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "session_feedback_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "session_feedback_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);

CREATE UNIQUE INDEX "session_feedback_bookingId_slotIndex_occurrenceDate_key"
ON "session_feedback"("bookingId", "slotIndex", "occurrenceDate");

CREATE INDEX "session_feedback_renewalIntent_updatedAt_idx"
ON "session_feedback"("renewalIntent", "updatedAt");

CREATE INDEX "session_feedback_occurrenceDate_idx"
ON "session_feedback"("occurrenceDate");

ALTER TABLE "session_feedback"
ADD CONSTRAINT "session_feedback_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "bookings"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
