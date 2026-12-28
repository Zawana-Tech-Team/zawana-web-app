-- Preserve all existing attendee IDs and history.
ALTER TABLE "BadmintonBeneficiary" ADD COLUMN "relationship" TEXT;
ALTER TABLE "BadmintonBeneficiary" ADD COLUMN "removedAt" DATETIME;
CREATE INDEX "BadmintonBeneficiary_purchaserId_removedAt_idx" ON "BadmintonBeneficiary"("purchaserId", "removedAt");
