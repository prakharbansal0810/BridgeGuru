-- Real-gateway payment columns. See ADR-003 for the lifecycle these serve.

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "capturedAt" TIMESTAMP(3),
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "providerOrderId" TEXT,
ALTER COLUMN "status" SET DEFAULT 'pending',
ALTER COLUMN "providerRef" DROP NOT NULL;

-- AlterTable
ALTER TABLE "regions" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR';

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "webhook_events_provider_eventType_idx" ON "webhook_events"("provider", "eventType");

-- CreateIndex
CREATE UNIQUE INDEX "payments_providerOrderId_key" ON "payments"("providerOrderId");

-- CreateIndex
CREATE INDEX "payments_status_expiresAt_idx" ON "payments"("status", "expiresAt");
