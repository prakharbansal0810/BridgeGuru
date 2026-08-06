-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('applied', 'in_review', 'verified', 'rejected');

-- CreateEnum
CREATE TYPE "ApplicationKind" AS ENUM ('instructor', 'host');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "verification_applications" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "kind" "ApplicationKind" NOT NULL,
    "draftData" JSONB NOT NULL,
    "evidence" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'pending',
    "deciderId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_profiles" (
    "userId" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "languages" TEXT NOT NULL,
    "credential" TEXT NOT NULL,
    "bio" TEXT NOT NULL,
    "levels" TEXT[],
    "alsoPartner" BOOLEAN NOT NULL DEFAULT false,
    "taught" INTEGER NOT NULL DEFAULT 0,
    "finished" INTEGER NOT NULL DEFAULT 0,
    "playing" INTEGER NOT NULL DEFAULT 0,
    "years" INTEGER NOT NULL DEFAULT 0,
    "scheduleFrom" TIMESTAMP(3) NOT NULL,
    "scheduleTo" TIMESTAMP(3) NOT NULL,
    "holidays" JSONB NOT NULL DEFAULT '[]',
    "slots" JSONB NOT NULL DEFAULT '[]',
    "rates" JSONB NOT NULL DEFAULT '[]',
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'verified',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructor_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "host_profiles" (
    "userId" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "credential" TEXT NOT NULL,
    "bio" TEXT NOT NULL,
    "standard" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "modes" TEXT[],
    "scheduleFrom" TIMESTAMP(3) NOT NULL,
    "scheduleTo" TIMESTAMP(3) NOT NULL,
    "holidays" JSONB NOT NULL DEFAULT '[]',
    "slots" JSONB NOT NULL DEFAULT '[]',
    "rates" JSONB NOT NULL DEFAULT '[]',
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'verified',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "host_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "verification_applications_status_idx" ON "verification_applications"("status");

-- AddForeignKey
ALTER TABLE "verification_applications" ADD CONSTRAINT "verification_applications_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_applications" ADD CONSTRAINT "verification_applications_deciderId_fkey" FOREIGN KEY ("deciderId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_profiles" ADD CONSTRAINT "instructor_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
