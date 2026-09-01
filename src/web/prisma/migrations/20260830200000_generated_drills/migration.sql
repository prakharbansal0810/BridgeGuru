-- Deal-generation engine: play a freshly generated, difficulty-matched hand.

-- Defence trainer: a generated deal is persisted on the attempt (there is no
-- authored spec to rebuild it from) along with its rating metadata.
ALTER TABLE "defence_attempts" ADD COLUMN "dealData" JSONB;
ALTER TABLE "defence_attempts" ADD COLUMN "generatedMeta" JSONB;

-- Card-play practice: a "self_drill" origin, so a learner-generated declarer
-- drill reuses the practice player without a lesson / instructor / concept.
ALTER TABLE "card_play_practice_assignments"
  ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'instructor';
ALTER TABLE "card_play_practice_assignments"
  ALTER COLUMN "lessonAssignmentId" DROP NOT NULL;
ALTER TABLE "card_play_practice_assignments"
  ALTER COLUMN "instructorId" DROP NOT NULL;
ALTER TABLE "card_play_practice_assignments"
  ALTER COLUMN "conceptVersionId" DROP NOT NULL;

-- The existing UNIQUE (lessonAssignmentId, dealVersionId) still guards
-- instructor rows; Postgres treats NULL lessonAssignmentId as distinct, so
-- multiple self-drills of the same generated deal are allowed.
