import type { PrismaClient } from '@prisma/client';

export type PackagePurchaser = { id: string; name: string };
const account = { id: true, name: true } as const;

/** Resolve each entitlement independently. Never use the attendee name as a payer fallback. */
export async function badmintonPurchasers(db: PrismaClient, enrollmentIds: string[]) {
  const ids = [...new Set(enrollmentIds)];
  const result = new Map<string, PackagePurchaser | null>();
  if (!ids.length) return result;
  const rows = await db.badmintonEnrollment.findMany({ where: { id: { in: ids } }, select: {
    id: true, user: { select: account }, purchaseId: true,
    purchase: { select: { user: { select: account }, orderId: true, order: { select: { purchaser: { select: account } } } } },
  } });
  const receipts = await db.transaction.findMany({ where: { status: 'paid', OR: [
    { resourceType: 'badminton_enrollment', resourceId: { in: ids } },
    { resourceType: 'badminton_package', resourceId: { in: rows.flatMap(row => row.purchaseId ? [row.purchaseId] : []) } },
    { resourceType: 'badminton_order', resourceId: { in: rows.flatMap(row => row.purchase?.orderId ? [row.purchase.orderId] : []) } },
  ] }, select: { resourceType: true, resourceId: true, user: { select: account } }, orderBy: { createdAt: 'asc' } });
  const recorded = new Map<string, PackagePurchaser>();
  for (const receipt of receipts) if (receipt.user && !recorded.has(`${receipt.resourceType}:${receipt.resourceId}`)) recorded.set(`${receipt.resourceType}:${receipt.resourceId}`, receipt.user);
  for (const row of rows) result.set(row.id, row.purchase?.order?.purchaser || row.purchase?.user || (row.purchase?.orderId ? recorded.get(`badminton_order:${row.purchase.orderId}`) : null) || recorded.get(`badminton_enrollment:${row.id}`) ||
    (row.purchaseId ? recorded.get(`badminton_package:${row.purchaseId}`) : null) || row.user || null);
  return result;
}
