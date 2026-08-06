-- DropForeignKey
ALTER TABLE "guardianships" DROP CONSTRAINT "guardianships_guardianId_fkey";

-- AddForeignKey
ALTER TABLE "guardianships" ADD CONSTRAINT "guardianships_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
