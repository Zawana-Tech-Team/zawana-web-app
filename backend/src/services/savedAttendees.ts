import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { bookingFailure as fail } from './courtBooking.js';

export const attendeeRelationships = ['Brother', 'Sister', 'Father', 'Mother', 'Son', 'Daughter'] as const;
export const attendeeInput = z.object({ name: z.string().trim().min(2).max(120), relationship: z.enum(attendeeRelationships).optional() }).strict();
const normalized = (name: string) => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en');

/** All mutations lock the purchaser, making the count and duplicate check atomic on both databases. */
export async function saveAttendee(db: PrismaClient, purchaserId: string, input: z.infer<typeof attendeeInput>, id?: string) {
  return mutate(db, purchaserId, async tx => {
    const current = id ? await tx.badmintonBeneficiary.findFirst({ where: { id, purchaserId, removedAt: null } }) : null;
    if (id && !current) throw fail(404, 'Attendee not found.');
    const people = await tx.badmintonBeneficiary.findMany({ where: { purchaserId, removedAt: null } });
    if (people.some(person => person.id !== id && normalized(person.name) === normalized(input.name))) throw fail(409, 'An attendee with this name is already saved. Choose the existing attendee.');
    if (!id && people.length >= 5) throw fail(409, 'You can save up to five attendees.');
    return id ? tx.badmintonBeneficiary.update({ where: { id }, data: input }) : tx.badmintonBeneficiary.create({ data: { ...input, purchaserId } });
  });
}
export async function removeAttendee(db: PrismaClient, purchaserId: string, id: string) {
  return mutate(db, purchaserId, async tx => {
    const person = await tx.badmintonBeneficiary.findFirst({ where: { id, purchaserId } });
    if (!person) throw fail(404, 'Attendee not found.');
    // Archive only. Existing package check-ins and renewals continue using the original ID.
    if (!person.removedAt) await tx.badmintonBeneficiary.update({ where: { id }, data: { removedAt: new Date() } });
    return { id, removed: true };
  });
}
async function mutate<T>(db: PrismaClient, purchaserId: string, action: (tx: import('@prisma/client').Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async tx => {
        await tx.$executeRaw`UPDATE "User" SET "active"="active" WHERE "id"=${purchaserId}`;
        return action(tx);
      }, { maxWait: 10000, timeout: 20000 });
    } catch (error) {
      const e = error as { code?: string; meta?: { message?: string } };
      if (attempt < 3 && (['P2034', 'P2028', 'P1008'].includes(e.code || '') || e.code === 'P2010' && /locked|busy|deadlock|serialization/i.test(e.meta?.message || ''))) continue;
      throw error;
    }
  }
}
