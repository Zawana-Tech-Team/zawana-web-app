-- Shorten active stages without extending any earlier existing deadline.
-- Expiry and notifications are processed by the normal transactional sweep.
UPDATE "Booking"
SET "reservationExpiresAt" = LEAST("reservationExpiresAt", "createdAt" + INTERVAL '1 hour')
WHERE "kind" = 'private_course' AND "status" = 'PENDING_COACH_CONFIRMATION';

UPDATE "Booking"
SET "coachAcceptedAt" = COALESCE("coachAcceptedAt", "createdAt"),
    "paymentExpiresAt" = LEAST("paymentExpiresAt", "reservationExpiresAt", COALESCE("coachAcceptedAt", "createdAt") + INTERVAL '1 hour'),
    "reservationExpiresAt" = LEAST("paymentExpiresAt", "reservationExpiresAt", COALESCE("coachAcceptedAt", "createdAt") + INTERVAL '1 hour')
WHERE "kind" = 'private_course' AND "status" = 'AWAITING_PAYMENT';
