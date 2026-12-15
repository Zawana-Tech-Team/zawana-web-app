-- Additive migration. Existing null beneficiaries retain their original self ownership.
CREATE TABLE "BadmintonBeneficiary" (
 "id" TEXT NOT NULL PRIMARY KEY, "purchaserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "name" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BadmintonBeneficiary_purchaserId_idx" ON "BadmintonBeneficiary"("purchaserId");
CREATE TABLE "BadmintonOrder" (
 "id" TEXT NOT NULL PRIMARY KEY, "purchaserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "requestHash" TEXT NOT NULL, "total" INTEGER NOT NULL, "status" TEXT NOT NULL DEFAULT 'PAID', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BadmintonOrder_purchaserId_createdAt_idx" ON "BadmintonOrder"("purchaserId", "createdAt");
ALTER TABLE "BadmintonPackage" ADD COLUMN "validityUnit" TEXT NOT NULL DEFAULT 'DAYS';
ALTER TABLE "BadmintonEnrollment" ADD COLUMN "beneficiaryId" TEXT REFERENCES "BadmintonBeneficiary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "BadmintonEnrollment_beneficiaryId_idx" ON "BadmintonEnrollment"("beneficiaryId");
ALTER TABLE "BadmintonPackagePurchase" ADD COLUMN "beneficiaryId" TEXT REFERENCES "BadmintonBeneficiary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "BadmintonPackagePurchase_beneficiaryId_idx" ON "BadmintonPackagePurchase"("beneficiaryId");
ALTER TABLE "BadmintonPackagePurchase" ADD COLUMN "orderId" TEXT REFERENCES "BadmintonOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "BadmintonPackagePurchase_orderId_idx" ON "BadmintonPackagePurchase"("orderId");
ALTER TABLE "BadmintonQrRedemption" ADD COLUMN "beneficiaryKey" TEXT NOT NULL DEFAULT '';
DROP INDEX "BadmintonQrRedemption_qrId_memberId_key";
CREATE UNIQUE INDEX "BadmintonQrRedemption_qrId_memberId_beneficiaryKey_key" ON "BadmintonQrRedemption"("qrId", "memberId", "beneficiaryKey");
