-- Partnership practice: targeting metadata + a co-op-defence kind.

ALTER TABLE "partnership_practices" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'solo_declarer';
ALTER TABLE "partnership_practices" ADD COLUMN "meta" JSONB NOT NULL DEFAULT '{}';
