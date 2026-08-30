-- Curriculum spine + spaced repetition (roadmap item 8).

CREATE TABLE "principle_reviews" (
  "id"             TEXT NOT NULL,
  "userId"         TEXT NOT NULL,
  "principleKey"   TEXT NOT NULL,
  "ease"           DOUBLE PRECISION NOT NULL DEFAULT 2.3,
  "intervalDays"   INTEGER NOT NULL DEFAULT 0,
  "reps"           INTEGER NOT NULL DEFAULT 0,
  "lapses"         INTEGER NOT NULL DEFAULT 0,
  "lastGrade"      TEXT,
  "dueAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastReviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "principle_reviews_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "principle_reviews_userId_principleKey_key" ON "principle_reviews"("userId", "principleKey");
CREATE INDEX "principle_reviews_userId_dueAt_idx" ON "principle_reviews"("userId", "dueAt");
ALTER TABLE "principle_reviews" ADD CONSTRAINT "principle_reviews_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
