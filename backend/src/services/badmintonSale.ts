import type { Prisma } from '@prisma/client';
import { bookingFailure } from './courtBooking.js';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const badmintonSaleFields = {
  paymentMethod: z.enum(['Cash', 'Online Payment']),
  employeeName: z.string().trim().min(2, 'Employee name is required.').max(120),
  transactionId: z.string().trim().max(200).optional(),
  discountPercent: z.number().finite().min(0).max(100).default(0),
};
export const badmintonPaymentInput = z.object(badmintonSaleFields).superRefine((value, context) => {
  if (value.paymentMethod === 'Online Payment' && (!value.transactionId || value.transactionId.length < 3)) context.addIssue({ code: 'custom', path: ['transactionId'], message: 'Transaction ID is required for online payments (at least 3 characters).' });
});
/** Keep the authenticated actor ID, and snapshot the entered employee name on the ledger. */
export function badmintonPaymentAudit(raw: unknown) {
  const value = badmintonPaymentInput.parse(raw), reference = value.paymentMethod === 'Online Payment' ? value.transactionId!.toLowerCase() : null;
  return { staff: value.employeeName, externalReference: reference, confirmationMode: 'MANUAL',
    ...(reference ? { id: `desk-online-${createHash('sha256').update(reference).digest('hex')}` } : {}) };
}
export function badmintonSaleTotals(price: number, discountPercent: number) {
  const percent = badmintonSaleFields.discountPercent.parse(discountPercent);
  if (!Number.isSafeInteger(price) || price < 0) throw new Error('Invalid package price.');
  const discount = Math.round(price * percent / 100);
  return { amount: price, discount, tax: 0, finalAmount: price - discount };
}

export async function assertBadmintonReceiptAvailable(tx: Prisma.TransactionClient, raw: unknown) {
  const payment = badmintonPaymentInput.parse(raw);
  if (payment.paymentMethod !== 'Online Payment') return;
  const reference = payment.transactionId!;
  const [attempt, course] = await Promise.all([
    tx.paymentAttempt.findFirst({ where: { providerReference: reference, status: 'SUCCEEDED' } }),
    tx.privateCoursePayment.findFirst({ where: { OR: [{ externalReceiptReference: reference }, { providerReference: reference }] } }),
  ]);
  if (attempt || course) throw bookingFailure(409, 'This reference already belongs to a recorded payment. Reconcile it instead of posting another sale.');
}
