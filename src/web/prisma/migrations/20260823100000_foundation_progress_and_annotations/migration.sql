-- Persist learner completion against immutable reviewed concept versions.
CREATE TABLE "foundation_progress" (
    "id" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "conceptVersionId" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "lastAnswer" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "foundation_progress_pkey" PRIMARY KEY ("id")
);

-- Private per-instructor teaching layers never mutate shared foundations.
CREATE TABLE "instructor_concept_annotations" (
    "id" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "conceptVersionId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "overlays" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "instructor_concept_annotations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "foundation_progress_learnerId_conceptVersionId_key" ON "foundation_progress"("learnerId", "conceptVersionId");
CREATE INDEX "foundation_progress_learnerId_updatedAt_idx" ON "foundation_progress"("learnerId", "updatedAt");
CREATE UNIQUE INDEX "instructor_concept_annotations_instructorId_conceptVersionId_key" ON "instructor_concept_annotations"("instructorId", "conceptVersionId");
CREATE INDEX "instructor_concept_annotations_instructorId_updatedAt_idx" ON "instructor_concept_annotations"("instructorId", "updatedAt");

ALTER TABLE "foundation_progress" ADD CONSTRAINT "foundation_progress_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "instructor_concept_annotations" ADD CONSTRAINT "instructor_concept_annotations_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
