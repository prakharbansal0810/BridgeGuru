-- Instructor cockpit: an instructor assigns a generated drill for a student's
-- weakness, with a note the student sees inside the replay.
ALTER TABLE "card_play_practice_assignments" ADD COLUMN "coachNote" TEXT;
