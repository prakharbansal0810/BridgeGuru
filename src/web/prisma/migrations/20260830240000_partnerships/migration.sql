-- Partnerships (item 7): a partnership as a first-class object with a shared
-- system card. Pair-first; a Team model can group these later.

CREATE TABLE "partnerships" (
  "id"              TEXT NOT NULL,
  "status"          TEXT NOT NULL DEFAULT 'pending',
  "inviterId"       TEXT NOT NULL,
  "partnerId"       TEXT NOT NULL,
  "systemCard"      JSONB NOT NULL DEFAULT '{}',
  "cardRevision"    INTEGER NOT NULL DEFAULT 0,
  "cardUpdatedById" TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "partnerships_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "partnerships_inviterId_status_idx" ON "partnerships"("inviterId", "status");
CREATE INDEX "partnerships_partnerId_status_idx" ON "partnerships"("partnerId", "status");
ALTER TABLE "partnerships" ADD CONSTRAINT "partnerships_inviterId_fkey"
  FOREIGN KEY ("inviterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partnerships" ADD CONSTRAINT "partnerships_partnerId_fkey"
  FOREIGN KEY ("partnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
