-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('active', 'cancelled');

-- CreateTable
CREATE TABLE "bookings" (
    "id" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "slotIndices" INTEGER[],
    "format" TEXT NOT NULL,
    "perWeek" INTEGER NOT NULL,
    "termMonths" INTEGER NOT NULL,
    "totalSessions" INTEGER NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "region" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "host_bookings" (
    "id" TEXT NOT NULL,
    "seekerId" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "slotIndex" INTEGER NOT NULL,
    "totalSessions" INTEGER NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "host_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "slotIndex" INTEGER NOT NULL,
    "occurrenceDate" TEXT NOT NULL,
    "present" BOOLEAN NOT NULL,
    "markedById" TEXT NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bookings_instructorId_idx" ON "bookings"("instructorId");

-- CreateIndex
CREATE INDEX "bookings_learnerId_idx" ON "bookings"("learnerId");

-- CreateIndex
CREATE INDEX "host_bookings_hostId_idx" ON "host_bookings"("hostId");

-- CreateIndex
CREATE INDEX "host_bookings_seekerId_idx" ON "host_bookings"("seekerId");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_bookingId_slotIndex_occurrenceDate_key" ON "attendance"("bookingId", "slotIndex", "occurrenceDate");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "instructor_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_bookings" ADD CONSTRAINT "host_bookings_seekerId_fkey" FOREIGN KEY ("seekerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "host_bookings" ADD CONSTRAINT "host_bookings_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "host_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
