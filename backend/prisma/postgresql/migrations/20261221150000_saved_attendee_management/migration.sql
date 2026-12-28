-- Preserve all existing attendee IDs and history.
ALTER TABLE "BadmintonBeneficiary" ADD COLUMN "relationship" TEXT;
ALTER TABLE "BadmintonBeneficiary" ADD COLUMN "removedAt" TIMESTAMP(3);
CREATE INDEX "BadmintonBeneficiary_purchaserId_removedAt_idx" ON "BadmintonBeneficiary"("purchaserId", "removedAt");
