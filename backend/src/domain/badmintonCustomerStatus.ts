/** The roster and attendance selector share exactly the same usable-package rule. */
export type BadmintonEntitlement = { status: string; startDate: string; expiryDate: string; sessionsRemaining: number };
export type BadmintonInactiveReason = 'Not Activated' | 'Expired' | 'No Remaining Sessions';
export function usableBadmintonPackage(row: BadmintonEntitlement, date: string) {
  return row.status === 'active' && row.startDate <= date && row.expiryDate >= date && row.sessionsRemaining > 0;
}
export function badmintonInactiveReason(row: BadmintonEntitlement, date: string): BadmintonInactiveReason {
  if (!['active', 'inactive', 'expired'].includes(row.status) || row.startDate > date) return 'Not Activated';
  if (row.expiryDate < date) return 'Expired';
  if (row.sessionsRemaining <= 0) return 'No Remaining Sessions';
  return 'Not Activated';
}
