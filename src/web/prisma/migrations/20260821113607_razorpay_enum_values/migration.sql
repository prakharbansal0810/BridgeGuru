-- Enum values are added in their OWN migration, separate from the one that
-- uses them. PostgreSQL 12+ permits `ALTER TYPE ... ADD VALUE` inside a
-- transaction, but forbids USING the new value in that same transaction —
-- and Prisma wraps each migration in one. Keeping the additions here means
-- the next migration's `SET DEFAULT 'pending'` runs in a later transaction
-- where the value already exists. Combining the two fails at deploy time
-- with "unsafe use of new value ... of enum type".

-- AlterEnum
ALTER TYPE "BookingStatus" ADD VALUE 'pending_payment';
ALTER TYPE "BookingStatus" ADD VALUE 'expired';

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'pending';
