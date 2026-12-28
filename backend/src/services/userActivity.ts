import { badmintonPurchasers } from './badmintonPurchasers.js';
import type { PrismaClient, Transaction } from '@prisma/client';
import { z } from 'zod';
import { today } from './courtPolicy.js';

export const activityQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  kind: z.enum(['all', 'court', 'private_course', 'packages', 'purchased_for']).default('all'),
  category: z.string().max(120).default(''),
  status: z.enum(['all', 'purchased', 'renewed', 'expired']).default('all'),
});
export type UserActivityPaymentItem = {
  enrollmentId: string; attendeeId: string; packageName: string; category: string; categoryCode: string | null;
  purchasedFor: string; relationship: string | null; amount: number | null;
};
export type UserActivityPayment = {
  amount: number; isOrderTotal: boolean; purchasedBy: string; paymentMethod: string; items: UserActivityPaymentItem[];
};
export type UserActivityRow = { id: string; title: string; kind: string; status: string; date: string; detail: string; payment?: UserActivityPayment; package?: {
  category: string; categoryCode: string | null; purchasedBy: string; purchasedFor: string; relationship: string | null;
  beneficiaryId: string | null; purchasedAt: string; startDate: string; expiryDate: string; remaining: number; total: number; currentStatus: string; amount: number | null;
} };

export async function userActivity(db: PrismaClient, userId: string, raw: unknown) {
  const query = activityQuery.parse(raw), day = today();
  const categories = await db.badmintonPackageCategory.findMany({ orderBy: { name: 'asc' } });
  const rows: UserActivityRow[] = [];
  const categoryCounts = new Map(categories.filter(row=>row.code).map(row=>[row.code!,{active:new Set<string>(),inactive:new Set<string>()}]));
  const packageOnly = query.kind === 'packages' || query.kind === 'purchased_for';
  if (query.kind === 'all' || packageOnly) {
    const receipts = await db.transaction.findMany({ where: { userId, status: 'paid', resourceType: { in: ['badminton_enrollment', 'badminton_package', 'badminton_order'] } }, orderBy: { createdAt: 'asc' } });
    const receiptsByResource = new Map<string, Transaction[]>();
    for (const receipt of receipts) {
      const key = `${receipt.resourceType}:${receipt.resourceId}`;
      receiptsByResource.set(key, [...(receiptsByResource.get(key) || []), receipt]);
    }
    const purchasedForPayments = new Map<string, { receipt: Transaction; items: UserActivityPaymentItem[] }>();
    const resourceIds = (type: string) => receipts.filter(row => row.resourceType === type && row.resourceId).map(row => row.resourceId!);
    const enrollments = await db.badmintonEnrollment.findMany({
      where: { OR: [{ userId }, { userId: null, studentId: userId, beneficiaryId: null }, { purchase: { userId } }, { id: { in: resourceIds('badminton_enrollment') } }, { purchaseId: { in: resourceIds('badminton_package') } }, { purchase: { orderId: { in: resourceIds('badminton_order') } } }] },
      include: { beneficiary: true, purchase: { include: { order: { include: { purchases: { orderBy: { id: 'asc' } } } } } } },
    });
    const [purchasers, payments] = await Promise.all([badmintonPurchasers(db, enrollments.map(row => row.id)), db.transaction.findMany({ where: { status: 'paid', OR: [
      { resourceType: 'badminton_enrollment', resourceId: { in: enrollments.map(row => row.id) } },
      { resourceType: 'badminton_package', resourceId: { in: enrollments.flatMap(row => row.purchaseId ? [row.purchaseId] : []) } },
    ] }, orderBy: { createdAt: 'asc' } })]);
    for (const row of enrollments) {
      if (query.kind === 'purchased_for' && (purchasers.get(row.id)?.id !== userId || !row.beneficiaryId && row.studentId === userId)) continue;
      const purchase = row.purchase;
      const receipt = payments.find(receipt => receipt.resourceType === 'badminton_enrollment' && receipt.resourceId === row.id || receipt.resourceType === 'badminton_package' && receipt.resourceId === row.purchaseId);
      const purchasedAt = (purchase?.paidAt || receipt?.createdAt || row.createdAt).toISOString();
      const currentStatus = row.expiryDate < day ? 'Expired' : row.status !== 'active' ? row.status : row.sessionsRemaining <= 0 ? 'Exhausted' : row.startDate > day ? 'Scheduled' : 'Active';
      const counts=row.categoryCode?categoryCounts.get(row.categoryCode):null;
      if(counts)counts[currentStatus==='Active'?'active':'inactive'].add(row.id);
      if (query.category && row.categoryCode !== query.category) continue;
      let amount: number | null = receipt?.finalAmount ?? purchase?.price ?? null;
      // Cart prices are line totals before any order discount. Allocate paid totals without duplicating the order amount.
      if (purchase?.order) {
        const order = purchase.order, lines = order.purchases, sum = lines.reduce((total, line) => total + line.price, 0);
        const index = lines.findIndex(line => line.id === purchase.id), before = lines.slice(0, index).reduce((total, line) => total + line.price, 0);
        amount = sum ? Math.round((before + purchase.price) * order.total / sum) - Math.round(before * order.total / sum) : 0;
      }
      const pkg = { category: categories.find(category => category.code === row.categoryCode)?.name || row.categoryCode || 'Uncategorized', categoryCode: row.categoryCode,
        purchasedBy: purchasers.get(row.id)?.name || 'Not recorded', purchasedFor: row.beneficiary?.name || row.studentName, relationship: row.beneficiary?.relationship || null,
        beneficiaryId: row.beneficiaryId, purchasedAt, startDate: row.startDate, expiryDate: row.expiryDate, remaining: row.sessionsRemaining, total: row.sessionsTotal, currentStatus, amount };
      const event = row.renewalOfId ? 'renewed' : 'purchased';
      if (query.status === 'all' || query.status === event) {
        rows.push({ id: `${row.id}:${event}`, title: row.packageName, kind: 'Package', status: event, date: purchasedAt, detail: '', package: pkg });
        if (query.kind === 'purchased_for') {
          // Follow recorded IDs only. Receipt titles and attendee names are historical snapshots, not ownership links.
          const links = [`badminton_enrollment:${row.id}`];
          if (purchase) links.push(`badminton_package:${purchase.id}`);
          if (purchase?.orderId) links.push(`badminton_order:${purchase.orderId}`);
          const linked = new Map(links.flatMap(link => receiptsByResource.get(link) || []).map(receipt => [receipt.id, receipt]));
          for (const receipt of linked.values()) {
            const entry = purchasedForPayments.get(receipt.id) || { receipt, items: [] };
            if (!entry.items.some(item => item.enrollmentId === row.id)) entry.items.push({
              enrollmentId: row.id, attendeeId: row.beneficiaryId || row.studentId, packageName: row.packageName,
              category: pkg.category, categoryCode: row.categoryCode, purchasedFor: pkg.purchasedFor,
              relationship: pkg.relationship, amount,
            });
            purchasedForPayments.set(receipt.id, entry);
          }
        }
      }
      // Expiry is a separate lifecycle event, preserving the original purchase/renewal event.
      if (row.expiryDate < day && (query.status === 'all' || query.status === 'expired')) rows.push({ id: `${row.id}:expired`, title: row.packageName, kind: 'Package', status: 'expired', date: `${row.expiryDate}T23:59:59+06:30`, detail: '', package: pkg });
    }
    for (const { receipt, items } of purchasedForPayments.values()) rows.push({
      id: `payment:${receipt.id}`, title: receipt.item, kind: 'Payment', status: receipt.status,
      date: receipt.createdAt.toISOString(), detail: `${receipt.finalAmount.toLocaleString()} MMK · ${receipt.date}`,
      payment: { amount: receipt.finalAmount, isOrderTotal: receipt.resourceType === 'badminton_order',
        purchasedBy: items.length ? purchasers.get(items[0].enrollmentId)?.name || 'Not recorded' : 'Not recorded',
        paymentMethod: receipt.paymentMethod, items },
    });
  }
  if (!packageOnly && !query.category && query.status === 'all') {
    const bookings = await db.booking.findMany({ where: { userId, ...(query.kind !== 'all' ? { kind: query.kind as 'court' | 'private_course' } : {}) } });
    for (const row of bookings) rows.push({ id: `booking:${row.id}`, title: row.title, kind: row.kind === 'court' ? 'Court Rental' : row.kind === 'private_course' ? 'Private Course' : 'Booking', status: row.status, date: row.createdAt.toISOString(), detail: `${row.date} · ${row.time}` });
    if (query.kind === 'all') {
      const [payments, appointments] = await Promise.all([db.transaction.findMany({ where: { userId } }), db.appointment.findMany({ where: { userId } })]);
      for (const row of payments) rows.push({ id: `payment:${row.id}`, title: row.item, kind: 'Payment', status: row.status, date: row.createdAt.toISOString(), detail: `${row.finalAmount.toLocaleString()} MMK · ${row.date}` });
      for (const row of appointments) rows.push({ id: `appointment:${row.id}`, title: row.type, kind: 'Appointment', status: row.status, date: `${row.date}T00:00:00+06:30`, detail: `${row.date} · ${row.time}` });
    }
  }
  rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
  const total = rows.length, totalPages = Math.ceil(total / query.limit), page = Math.min(query.page, Math.max(1, totalPages));
  return { data: rows.slice((page - 1) * query.limit, page * query.limit), categories: categories.filter(category => category.code).map(({ code, name }) => ({ code, name, activeCount:categoryCounts.get(code!)?.active.size||0, inactiveCount:categoryCounts.get(code!)?.inactive.size||0 })), pagination: { page, limit: query.limit, total, totalPages } };
}
