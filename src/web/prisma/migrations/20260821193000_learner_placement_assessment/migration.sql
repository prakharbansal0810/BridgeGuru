CREATE TYPE "PlacementAssessmentStatus" AS ENUM ('deal_in_progress', 'completed');

CREATE TABLE "placement_assessments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "PlacementAssessmentStatus" NOT NULL DEFAULT 'deal_in_progress',
    "difficulty" TEXT NOT NULL,
    "dealData" JSONB NOT NULL,
    "playLog" JSONB NOT NULL DEFAULT '[]',
    "currentTurn" TEXT,
    "decisionPointStatus" TEXT,
    "declarerTricksWon" INTEGER,
    "resultLevel" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "placement_assessments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "placement_assessments_userId_status_idx" ON "placement_assessments"("userId", "status");
ALTER TABLE "placement_assessments" ADD CONSTRAINT "placement_assessments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
