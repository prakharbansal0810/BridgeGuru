-- Deal of the day (item 5) + content-review sign-off (item 6).

CREATE TABLE "daily_deal_attempts" (
  "id"          TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "dealDate"    TEXT NOT NULL,
  "contract"    TEXT NOT NULL,
  "parTricks"   INTEGER NOT NULL,
  "playLog"     JSONB NOT NULL DEFAULT '[]',
  "tricksMade"  INTEGER,
  "status"      TEXT NOT NULL DEFAULT 'in_progress',
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "daily_deal_attempts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_deal_attempts_userId_dealDate_key" ON "daily_deal_attempts"("userId", "dealDate");
CREATE INDEX "daily_deal_attempts_dealDate_status_idx" ON "daily_deal_attempts"("dealDate", "status");
ALTER TABLE "daily_deal_attempts" ADD CONSTRAINT "daily_deal_attempts_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "content_reviews" (
  "id"         TEXT NOT NULL,
  "itemKind"   TEXT NOT NULL,
  "itemId"     TEXT NOT NULL,
  "status"     TEXT NOT NULL DEFAULT 'pending',
  "note"       TEXT,
  "reviewerId" TEXT,
  "updatedAt"  TIMESTAMP(3) NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "content_reviews_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "content_reviews_itemKind_itemId_key" ON "content_reviews"("itemKind", "itemId");
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_reviewerId_fkey"
  FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
