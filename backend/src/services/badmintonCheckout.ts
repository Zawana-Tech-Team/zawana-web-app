import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { today } from './courtPolicy.js';
import { bookingFailure as fail } from './courtBooking.js';
import { packageCategory } from './badmintonCategory.js';
import { badmintonExpiry } from './badmintonValidity.js';
import { badmintonPaymentAudit, badmintonPaymentInput, badmintonSaleTotals, assertBadmintonReceiptAvailable } from './badmintonSale.js';
import { fingerprint, operationId, type PaymentActor } from './manualPayments.js';

export const cartInput = z.object({
  purchaserId: z.string().min(1).optional(),
  items: z.array(z.object({ packageId: z.string().min(1), beneficiaryId: z.string().min(1).nullable() }).strict()).min(1).max(30),
}).strict();
export const checkoutInput = cartInput.extend({ confirmed: z.literal(true), requestKey: z.string().uuid(), revision: z.string().min(1), payment: badmintonPaymentInput.optional() }).strict();
type Cart = z.infer<typeof cartInput>;
async function plan(tx: Prisma.TransactionClient, actor: PaymentActor, cart: Cart) {
  if (!['member', 'admin', 'badminton_fo'].includes(actor.role)) throw fail(403, 'Package purchase access required.');
  const purchaserId = actor.role === 'member' ? actor.id : cart.purchaserId;
  if (!purchaserId || actor.role === 'member' && cart.purchaserId && cart.purchaserId !== actor.id) throw fail(403, 'Choose your own purchasing account.');
  const purchaser = await tx.user.findFirst({ where: { id: purchaserId, role: 'member', active: true, deletedAt: null } });
  if (!purchaser) throw fail(404, 'Purchasing account not found.');
  const items = [];
  for (const input of cart.items) {
    const beneficiary = input.beneficiaryId ? await tx.badmintonBeneficiary.findFirst({ where: { id: input.beneficiaryId, purchaserId, removedAt: null } }) : null;
    if (input.beneficiaryId && !beneficiary) throw fail(404, 'Beneficiary not found for this purchasing account.');
    const pkg = await tx.badmintonPackage.findFirst({ where: { id: input.packageId, status: 'active' } });
    if (!pkg) throw fail(409, 'A package is no longer available. Review your cart.');
    const categoryCode = await packageCategory(tx, pkg.id);
    items.push({ packageId: pkg.id, packageName: pkg.title, beneficiaryId: beneficiary?.id || null, studentId: beneficiary?.id || purchaser.id, studentName: beneficiary?.name || purchaser.name,
      price: pkg.price, categoryCode, sessions: pkg.sessions, startDate: today(), expiryDate: badmintonExpiry(today(), pkg.validity, pkg.validityUnit) });
  }
  const total = items.reduce((sum, item) => sum + item.price, 0);
  if (!Number.isSafeInteger(total) || total < 0 || total > 2147483647) throw fail(409, 'Invalid checkout total.');
  const quote = { purchaserId, items, total };
  return { purchaser, quote, revision: fingerprint(quote) };
}
export async function quoteBadmintonCart(db: PrismaClient, actor: PaymentActor, raw: unknown) {
  const input = cartInput.parse(raw);
  return db.$transaction(async tx => { const p = await plan(tx, actor, input); return { ...p.quote, revision: p.revision }; });
}
export async function checkoutBadmintonCart(db: PrismaClient, actor: PaymentActor, raw: unknown) {
  if (!['member','admin','badminton_fo'].includes(actor.role)) throw fail(403,'Package purchase access required.');
  const input = checkoutInput.parse(raw), id = `bo-${operationId(actor.id, input.requestKey)}`, requestHash = fingerprint(input);
  const staffPayment = actor.role !== 'member' ? badmintonPaymentInput.parse(input.payment) : null;
  if (actor.role === 'member' && input.payment) throw fail(403, 'Member checkout uses the existing simulated payment confirmation.');
  const execute = () => db.$transaction(async tx => {
    // Account lock gives concurrent cart retries the same order and ledger entry.
    await tx.$executeRaw`UPDATE "User" SET "active"="active" WHERE "id"=${actor.id}`;
    const existing = await tx.badmintonOrder.findUnique({ where: { id }, include: { purchases: { include: { enrollment: true } } } });
    if (existing) { if (existing.requestHash !== requestHash) throw fail(409, 'Retry key belongs to another checkout.'); return existing; }
    const p = await plan(tx, actor, input);
    if (p.revision !== input.revision) throw fail(409, 'Package details or validity changed. Review your cart again.');
    if (staffPayment) await assertBadmintonReceiptAvailable(tx, staffPayment);
    const method = staffPayment?.paymentMethod || 'Manual (simulated)';
    const totals = badmintonSaleTotals(p.quote.total, staffPayment?.discountPercent || 0);
    await tx.badmintonOrder.create({ data: { id, purchaserId: p.purchaser.id, requestHash, total: totals.finalAmount } });
    for (const [index, item] of p.quote.items.entries()) {
      const purchase = await tx.badmintonPackagePurchase.create({ data: { orderId: id, code: `${id}-${index}`, userId: p.purchaser.id, beneficiaryId: item.beneficiaryId, packageId: item.packageId,
        packageName: item.packageName, price: item.price, paymentMethod: method, status: 'PAID', paidAt: new Date() } });
      await tx.badmintonEnrollment.create({ data: { studentId: item.studentId, beneficiaryId: item.beneficiaryId, userId: p.purchaser.id, studentName: item.studentName, phone: p.purchaser.phone || '',
        packageId: item.packageId, packageName: item.packageName, categoryCode: item.categoryCode, sessionsTotal: item.sessions, sessionsRemaining: item.sessions,
        startDate: item.startDate, expiryDate: item.expiryDate, purchaseId: purchase.id } });
    }
    const ownPackage=p.quote.items.filter(item=>!item.beneficiaryId).at(-1);
    if(ownPackage)await tx.user.update({where:{id:p.purchaser.id},data:{membership:ownPackage.packageName}});
    await tx.transaction.create({ data: { userId: p.purchaser.id, date: today(), customer: p.purchaser.name, business: 'Badminton', item: `Package order · ${p.quote.items.map(item => `${item.studentName}: ${item.packageName}`).join('; ')}`,
      resourceType: 'badminton_order', resourceId: id, confirmedById: actor.id, requestKey: id, requestHash, ...totals,
      paymentMethod: method, staff: actor.name, confirmationMode: 'SIMULATED', ...(staffPayment ? badmintonPaymentAudit(staffPayment) : {}), status: 'paid' } });
    await tx.notification.create({ data: { userId: p.purchaser.id, audience: 'member', title: 'Badminton packages activated', body: `${p.quote.items.length} packages are ready to use.`, link: '/membership', type: 'package', dedupeKey: id } });
    return tx.badmintonOrder.findUniqueOrThrow({ where: { id }, include: { purchases: { include: { enrollment: true } } } });
  }, { maxWait: 10000, timeout: 20000 });
  for (let attempt = 0; ; attempt++) {
    try { return await execute(); }
    catch (error) { const e = error as { code?: string; meta?: { message?: string } }; if (attempt < 2 && (['P2002', 'P2034', 'P2028', 'P1008'].includes(e.code || '') || e.code === 'P2010' && /locked|busy|deadlock|serialization/i.test(e.meta?.message || ''))) continue; throw error; }
  }
}
