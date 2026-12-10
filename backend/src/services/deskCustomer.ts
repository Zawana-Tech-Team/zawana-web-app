import { randomUUID } from 'node:crypto';
import { Prisma, type User } from '@prisma/client';
import { z } from 'zod';
import { isValidCustomerPhone } from '../domain/customerPhone.js';
import { bookingFailure } from './courtBooking.js';
export const newDeskCustomerInput = z.object({ name: z.string().trim().min(2).max(120), phone: z.string().trim().refine(isValidCustomerPhone, 'Enter a valid phone number.') }).strict();
export function customerPhoneKey(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits.startsWith('959') ? `0${digits.slice(2)}` : digits;
}
/** Called inside the booking transaction: rollback includes any newly created customer. */
export async function resolveDeskCustomer(tx: Prisma.TransactionClient, raw: unknown) {
  const input = newDeskCustomerInput.parse(raw), phone = customerPhoneKey(input.phone);
  // A unique contact row serializes simultaneous creation from different staff/courts.
  await tx.deskCustomerContact.upsert({ where: { phone }, create: { phone }, update: { phone } });
  const contact = await tx.deskCustomerContact.findUniqueOrThrow({ where: { phone } });
  if (contact.userId) {
    const account = await tx.user.findUniqueOrThrow({ where: { id: contact.userId } });
    if (!account.active || account.deletedAt || account.role !== 'member') throw bookingFailure(409, 'This phone belongs to an unavailable customer account. Ask an administrator to review it.');
    if (account.name.trim().toLowerCase() !== input.name.toLowerCase()) throw bookingFailure(409, 'An existing customer uses this phone. Search by phone and select the correct customer.');
    return account;
  }
  const digits = Prisma.sql`REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE("phone", ' ', ''), '+', ''), '-', ''), '(', ''), ')', ''), '.', '')`;
  const matches = await tx.$queryRaw<User[]>(Prisma.sql`SELECT * FROM "User" WHERE "phone" IS NOT NULL AND (CASE WHEN SUBSTR(${digits}, 1, 3) = '959' THEN '0' || SUBSTR(${digits}, 3) ELSE ${digits} END) = ${phone} LIMIT 3`);
  if (matches.length > 1 || matches.some(row => row.role !== 'member' || !row.active || row.deletedAt || row.name.trim().toLowerCase() !== input.name.toLowerCase())) throw bookingFailure(409, 'An existing account uses this phone. Search by phone and select the correct customer; no information was overwritten.');
  const customer = matches[0] || await tx.user.create({ data: { name: input.name, phone: input.phone, email: `desk-${randomUUID()}@customer.zawana.invalid`, role: 'member', emailVerified: false } });
  await tx.deskCustomerContact.update({ where: { phone }, data: { userId: customer.id } });
  return customer;
}
