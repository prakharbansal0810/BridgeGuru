-- A bidding-practice learner's first call on an item is graded and feeds
-- their progress (context 'practice'). Any further calls on that same item
-- are retries — shown with feedback so the learner can compare, but not
-- counted. They are stored with context 'retry' and excluded from the
-- progress rollup.
--
-- Only the ADD VALUE runs here, in its own migration: PostgreSQL forbids
-- using a freshly-added enum value inside the same transaction, and Prisma
-- wraps each migration in one. Nothing here uses 'retry' — runtime inserts
-- do, in later transactions.

-- AlterEnum
ALTER TYPE "BiddingAttemptContext" ADD VALUE 'retry';
