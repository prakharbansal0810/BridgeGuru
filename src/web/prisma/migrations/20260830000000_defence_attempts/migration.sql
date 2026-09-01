CREATE TABLE "defence_attempts" (
  "id" TEXT NOT NULL,
  "learnerId" TEXT NOT NULL,
  "dealVersionId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'in_progress',
  "playLog" JSONB NOT NULL DEFAULT '[]',
  "postMortem" JSONB,
  "defenderTricks" INTEGER,
  "result" TEXT,
  "beatContract" BOOLEAN,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "defence_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "defence_attempts_learnerId_dealVersionId_idx"
ON "defence_attempts"("learnerId", "dealVersionId");

ALTER TABLE "defence_attempts"
ADD CONSTRAINT "defence_attempts_learnerId_fkey"
FOREIGN KEY ("learnerId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
