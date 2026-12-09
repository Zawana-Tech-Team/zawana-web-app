ALTER TYPE "ScheduleRole" ADD VALUE IF NOT EXISTS 'coach';
-- AlterTable
ALTER TABLE "Schedule" ADD COLUMN     "coachId" TEXT;

-- CreateTable
CREATE TABLE "CoachAvailabilityBlock" (
    "id" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'BLOCKED',
    "reason" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachAvailabilityBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachAvailabilityBlock_coachId_date_idx" ON "CoachAvailabilityBlock"("coachId", "date");

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachAvailabilityBlock" ADD CONSTRAINT "CoachAvailabilityBlock_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Link legacy working hours only where the exact coach name is unambiguous.
-- Ambiguous or unmatched rows remain intact for administrator review.
UPDATE "Schedule" SET "coachId" = (SELECT MIN("Coach"."id") FROM "Coach" WHERE "Coach"."name" = "Schedule"."person")
WHERE "role"::text = 'coach' AND (SELECT COUNT(*) FROM "Coach" WHERE "Coach"."name" = "Schedule"."person") = 1;

CREATE TABLE "CoachAvailabilityRevision" ("id" INTEGER NOT NULL PRIMARY KEY, "revision" INTEGER NOT NULL DEFAULT 1);
INSERT INTO "CoachAvailabilityRevision" ("id", "revision") VALUES (1, 1);
