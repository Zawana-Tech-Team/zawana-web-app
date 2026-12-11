import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { checkInTransaction } from './badmintonCategory.js';
import { createBadmintonVisit } from './badmintonAttendance.js';
import { fingerprint, operationId } from './manualPayments.js';
import { changeError } from './courtChanges.js';

export const manualCheckInInput = z.object({ enrollmentId: z.string().min(1), note: z.string().trim().max(1000).optional(), requestKey: z.string().uuid() }).strict();
export async function recordManualBadmintonVisit(db: PrismaClient, actorId: string, raw: unknown) {
  if (!raw || typeof raw !== 'object' || !('requestKey' in raw)) throw changeError('CHECK_IN_UPDATE_REQUIRED', 'Update Zawana before recording attendance. No session was deducted.', 400);
  const input = manualCheckInInput.parse(raw), key = operationId(actorId, input.requestKey), requestHash = fingerprint([input.enrollmentId, input.note || '']);
  return checkInTransaction(db, async tx => {
    // Same member-first locking order as QR scans and renewals.
    const source = await tx.badmintonEnrollment.findUnique({ where: { id: input.enrollmentId } });
    if (!source) throw changeError('PACKAGE_NOT_FOUND', 'Student package not found.', 404);
    const memberId = source.userId || source.studentId;
    await tx.$executeRaw`UPDATE "User" SET "active"="active" WHERE "id"=${memberId}`;
    await tx.$executeRaw`UPDATE "BadmintonEnrollment" SET "status"="status" WHERE "id"=${source.id}`;
    const previous = await tx.badmintonCheckIn.findUnique({ where: { requestKey: key } });
    if (previous) {
      if (previous.requestHash !== requestHash || previous.staffId !== actorId) throw changeError('CHECK_IN_KEY_CONFLICT', 'This retry key belongs to another check-in.');
      return { success: true, replayed: true, categoryCode: previous.categoryCode, sessionsDeducted: previous.sessionsUsed, checkInId: previous.id, checkIn: previous, enrollment: await tx.badmintonEnrollment.findUniqueOrThrow({ where: { id: previous.enrollmentId } }) };
    }
    const result = await createBadmintonVisit(tx, input.enrollmentId, actorId, input.note);
    const checkIn = await tx.badmintonCheckIn.update({ where: { id: result.checkInId }, data: { requestKey: key, requestHash } });
    return { ...result, checkIn };
  });
}
