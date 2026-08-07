-- AlterTable
ALTER TABLE "host_profiles" ADD COLUMN     "accomplishments" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "instructor_profiles" ADD COLUMN     "accomplishments" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "learnerLevel" TEXT,
ADD COLUMN     "learnerLevelAssessedAt" TIMESTAMP(3);
