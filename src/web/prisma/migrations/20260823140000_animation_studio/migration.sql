CREATE TYPE "AnimationDraftStatus" AS ENUM ('draft', 'ready');

CREATE TABLE "animation_drafts" (
    "id" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "conceptVersionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "teachingAngle" TEXT NOT NULL,
    "status" "AnimationDraftStatus" NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "animation_drafts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "animation_revisions" (
    "id" TEXT NOT NULL,
    "animationDraftId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "document" JSONB NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "animation_revisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "animation_drafts_instructorId_updatedAt_idx" ON "animation_drafts"("instructorId", "updatedAt");
CREATE INDEX "animation_drafts_instructorId_conceptVersionId_idx" ON "animation_drafts"("instructorId", "conceptVersionId");
CREATE UNIQUE INDEX "animation_revisions_animationDraftId_revisionNumber_key" ON "animation_revisions"("animationDraftId", "revisionNumber");

ALTER TABLE "animation_drafts" ADD CONSTRAINT "animation_drafts_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "animation_revisions" ADD CONSTRAINT "animation_revisions_animationDraftId_fkey" FOREIGN KEY ("animationDraftId") REFERENCES "animation_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
