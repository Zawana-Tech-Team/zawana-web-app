-- Preserve full-day off-duty intent after the facility closing time changes.
-- Historical periods and explicitly bounded partial blocks remain unchanged.
UPDATE "CoachAvailabilityBlock"
SET "endMinute" = 1320, "revision" = "revision" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" = 'OFF_DUTY' AND "startMinute" = 360 AND "endMinute" = 1260
AND "date" >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Yangon')::date::text;
UPDATE "CoachAvailabilityRevision" SET "revision" = "revision" + 1 WHERE "id" = 1;
