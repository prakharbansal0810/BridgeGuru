-- Link an instructor-assigned, version-pinned card-play deal to the single
-- reviewed bidding decision that precedes it. Existing standalone practice
-- remains valid because every journey field is nullable.
ALTER TABLE "card_play_practice_assignments"
ADD COLUMN "journeyVersionId" TEXT,
ADD COLUMN "biddingItemVersionId" TEXT;

ALTER TABLE "bidding_attempts"
ADD COLUMN "practiceAssignmentId" TEXT;

CREATE UNIQUE INDEX "bidding_attempts_practiceAssignmentId_key"
ON "bidding_attempts"("practiceAssignmentId");

ALTER TABLE "bidding_attempts"
ADD CONSTRAINT "bidding_attempts_practiceAssignmentId_fkey"
FOREIGN KEY ("practiceAssignmentId") REFERENCES "card_play_practice_assignments"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
