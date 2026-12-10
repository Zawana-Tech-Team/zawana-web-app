-- Preserve full-day off-duty intent after the facility closing time changes.
-- Historical periods and explicitly bounded partial blocks remain unchanged.
UPDATE "CoachAvailabilityBlock"
SET "endMinute" = 1320, "revision" = "revision" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" = 'OFF_DUTY' AND "startMinute" = 360 AND "endMinute" = 1260
AND "date" >= strftime('%Y-%m-%d', 'now', '+6 hours', '+30 minutes');
UPDATE "CoachAvailabilityRevision" SET "revision" = "revision" + 1 WHERE "id" = 1;
