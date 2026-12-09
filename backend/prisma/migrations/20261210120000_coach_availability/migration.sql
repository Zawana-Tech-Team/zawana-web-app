-- CreateTable
CREATE TABLE "CoachAvailabilityBlock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "coachId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'BLOCKED',
    "reason" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CoachAvailabilityBlock_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Schedule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "person" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "start" TEXT NOT NULL,
    "end" TEXT NOT NULL,
    "service" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "coachId" TEXT,
    "doctorId" TEXT,
    CONSTRAINT "Schedule_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Schedule_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Schedule" ("active", "day", "doctorId", "end", "id", "person", "role", "service", "start") SELECT "active", "day", "doctorId", "end", "id", "person", "role", "service", "start" FROM "Schedule";
DROP TABLE "Schedule";
ALTER TABLE "new_Schedule" RENAME TO "Schedule";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CoachAvailabilityBlock_coachId_date_idx" ON "CoachAvailabilityBlock"("coachId", "date");


-- Link legacy working hours only where the exact coach name is unambiguous.
-- Ambiguous or unmatched rows remain intact for administrator review.
UPDATE "Schedule" SET "coachId" = (SELECT MIN("Coach"."id") FROM "Coach" WHERE "Coach"."name" = "Schedule"."person")
WHERE "role" = 'coach' AND (SELECT COUNT(*) FROM "Coach" WHERE "Coach"."name" = "Schedule"."person") = 1;

CREATE TABLE "CoachAvailabilityRevision" ("id" INTEGER NOT NULL PRIMARY KEY, "revision" INTEGER NOT NULL DEFAULT 1);
INSERT INTO "CoachAvailabilityRevision" ("id", "revision") VALUES (1, 1);
