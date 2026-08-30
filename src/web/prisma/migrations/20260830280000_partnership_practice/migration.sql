-- Async full-deal partnership practice: both partners play one deal
-- independently, then compare lines against double-dummy.

CREATE TABLE "partnership_practices" (
  "id"            TEXT NOT NULL,
  "partnershipId" TEXT NOT NULL,
  "createdById"   TEXT NOT NULL,
  "dealData"      JSONB NOT NULL,
  "contract"      TEXT NOT NULL,
  "parTricks"     INTEGER NOT NULL,
  "results"       JSONB NOT NULL DEFAULT '{}',
  "status"        TEXT NOT NULL DEFAULT 'in_progress',
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt"   TIMESTAMP(3),
  CONSTRAINT "partnership_practices_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "partnership_practices_partnershipId_createdAt_idx" ON "partnership_practices"("partnershipId", "createdAt");
ALTER TABLE "partnership_practices" ADD CONSTRAINT "partnership_practices_partnershipId_fkey"
  FOREIGN KEY ("partnershipId") REFERENCES "partnerships"("id") ON DELETE CASCADE ON UPDATE CASCADE;
