-- Counting drill: a second mode. "review" (default) keeps every quitted trick
-- visible; "memory" plays the new tricks out as an animation, then hides them
-- and the learner answers from memory.
ALTER TABLE "counting_sessions" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'review';
