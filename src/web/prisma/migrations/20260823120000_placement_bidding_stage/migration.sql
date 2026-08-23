ALTER TYPE "PlacementAssessmentStatus" ADD VALUE 'bidding_in_progress' BEFORE 'deal_in_progress';

ALTER TABLE "placement_assessments"
ADD COLUMN "biddingSystemVersionId" TEXT,
ADD COLUMN "biddingItemVersionIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "biddingResults" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "biddingIndex" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "biddingPreferredCount" INTEGER,
ADD COLUMN "dimensionResults" JSONB;

ALTER TABLE "bidding_attempts"
ADD COLUMN "placementAssessmentId" TEXT;

CREATE INDEX "bidding_attempts_placementAssessmentId_idx"
ON "bidding_attempts"("placementAssessmentId");

ALTER TABLE "bidding_attempts"
ADD CONSTRAINT "bidding_attempts_placementAssessmentId_fkey"
FOREIGN KEY ("placementAssessmentId") REFERENCES "placement_assessments"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
