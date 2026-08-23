CREATE TYPE "BiddingAttemptContext" AS ENUM ('practice', 'placement', 'lesson');

CREATE TABLE "bidding_attempts" (
    "id" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "itemVersionId" TEXT NOT NULL,
    "systemVersionId" TEXT NOT NULL,
    "context" "BiddingAttemptContext" NOT NULL DEFAULT 'practice',
    "auction" JSONB NOT NULL,
    "hand" JSONB NOT NULL,
    "selectedCall" JSONB NOT NULL,
    "result" TEXT NOT NULL,
    "explanationVersionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bidding_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "bidding_attempts_learnerId_createdAt_idx" ON "bidding_attempts"("learnerId", "createdAt");
CREATE INDEX "bidding_attempts_learnerId_itemVersionId_idx" ON "bidding_attempts"("learnerId", "itemVersionId");
ALTER TABLE "bidding_attempts" ADD CONSTRAINT "bidding_attempts_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
