-- AI-assisted content authoring for instructors (ADR-020).
--
-- `aiContentEnabled` is the admin-granted access flag for the LLM
-- content-polish tools; `ai_content_usage` is the append-only ledger of
-- successful polish / JSON-import actions that a future usage-billing step
-- will read. No money moves during pilot mode.

ALTER TABLE "instructor_profiles" ADD COLUMN "aiContentEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ai_content_usage" (
    "id" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "conceptVersionId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_content_usage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ai_content_usage_instructorId_createdAt_idx" ON "ai_content_usage"("instructorId", "createdAt");

ALTER TABLE "ai_content_usage" ADD CONSTRAINT "ai_content_usage_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
