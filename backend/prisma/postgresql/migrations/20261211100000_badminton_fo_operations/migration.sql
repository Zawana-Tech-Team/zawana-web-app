-- Additive audit fields preserve historical receipts and check-ins.
ALTER TABLE "Transaction" ADD COLUMN "externalReference" TEXT;
CREATE UNIQUE INDEX "Transaction_externalReference_key" ON "Transaction"("externalReference");
ALTER TABLE "BadmintonCheckIn" ADD COLUMN "requestKey" TEXT;
ALTER TABLE "BadmintonCheckIn" ADD COLUMN "requestHash" TEXT;
CREATE UNIQUE INDEX "BadmintonCheckIn_requestKey_key" ON "BadmintonCheckIn"("requestKey");
-- Category tokens remain single-use per member via BadmintonQrRedemption(qrId, memberId).
-- Remove only the obsolete daily QR restriction; keep all existing rows.
DROP INDEX "BadmintonQrVisit_userId_categoryCode_date_key";
CREATE INDEX "BadmintonQrVisit_userId_categoryCode_date_idx" ON "BadmintonQrVisit"("userId", "categoryCode", "date");
CREATE TABLE "DeskCustomerContact" (
  "phone" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  CONSTRAINT "DeskCustomerContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DeskCustomerContact_userId_key" ON "DeskCustomerContact"("userId");
