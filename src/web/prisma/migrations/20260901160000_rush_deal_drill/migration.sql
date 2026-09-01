-- Speed drill v2: play a whole deal from a mid-deal point to the end, one
-- deal-drill at a time, instead of isolated one-card positions.
--
-- rush_positions is a pure, disposable cache (see its model comment) — it is
-- truncated and reshaped rather than migrated. It now stores a
-- double-dummy-optimal play line for the *whole* board (`fullLine`); a
-- served drill slices a random start point off that line instead of the old
-- single pre-solved decision.
TRUNCATE TABLE "RushPosition";
ALTER TABLE "RushPosition" DROP COLUMN "playLog";
ALTER TABLE "RushPosition" DROP COLUMN "decisionSuit";
ALTER TABLE "RushPosition" DROP COLUMN "bestCardKeys";
ALTER TABLE "RushPosition" DROP COLUMN "worstLossTricks";
ALTER TABLE "RushPosition" ADD COLUMN "fullLine" JSONB NOT NULL;

-- rush_sessions: replace the puzzle-storm bookkeeping (positionIds/answers,
-- one card at a time, a difficulty "level") with the deal-drill session
-- shape — an in-progress deal (`activeDeal`) and finished-deal results
-- (`deals`), plus a plain deal counter for the rating.
ALTER TABLE "rush_sessions" DROP COLUMN "positionIds";
ALTER TABLE "rush_sessions" DROP COLUMN "answers";
ALTER TABLE "rush_sessions" DROP COLUMN "level";
ALTER TABLE "rush_sessions" ADD COLUMN "activeDeal" JSONB;
ALTER TABLE "rush_sessions" ADD COLUMN "deals" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "rush_sessions" ADD COLUMN "dealsPlayed" INTEGER NOT NULL DEFAULT 0;
