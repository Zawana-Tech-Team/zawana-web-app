import type { PrismaClient } from '@prisma/client';
import { today } from './courtPolicy.js';
import { usableBadmintonPackage, badmintonInactiveReason, type BadmintonInactiveReason } from '../domain/badmintonCustomerStatus.js';
import { isDateKey } from '../utils/dateKeys.js';

type Filters = { q: string; category: string; page: number; pageSize: number; status?: 'active' | 'inactive'; sort?: 'recent' | 'oldest'; expiredDays?: number };
const daysBetween = (start: string, end: string) => Math.max(0, Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000));
const latest = (dates: (string | null | undefined)[]) => dates.filter((date): date is string => !!date).sort().at(-1) || null;

/** Read only. Classify globally, then filter categories/count unique customers, then paginate. */
export async function badmintonCheckInRoster(db: PrismaClient, filters: Filters, date = today()) {
  const [enrollments, purchases, categories, visits, corrections] = await Promise.all([
    db.badmintonEnrollment.findMany({ include: { beneficiary: {select:{name:true}}, renewal: { select: { startDate: true } }, user: { select: { id: true, name: true, phone: true, active: true, deletedAt: true } } }, orderBy: [{ expiryDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }] }),
    db.badmintonPackagePurchase.findMany({ where: { enrollment: { is: null }, status: { in: ['PENDING', 'AWAITING_PAYMENT', 'PAID'] } }, include: { beneficiary: true, user: { select: { id: true, name: true, phone: true, active: true, deletedAt: true } }, package: { include: { category: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }),
    db.badmintonPackageCategory.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
    db.badmintonCheckIn.groupBy({ by: ['enrollmentId', 'status', 'sessionsUsed'], where: { OR: [{ sessionsUsed: { gt: 0 } }, { status: { in: ['present', 'late'] } }] }, _max: { date: true } }),
    db.attendanceModification.findMany({ where: { bookingId: { startsWith: 'package:' } }, select: { previous: true, current: true, createdAt: true } }),
  ]);
  const legacyIds = [...new Set(enrollments.filter(row => !row.userId).map(row => row.studentId))];
  const legacy = new Map((legacyIds.length ? await db.user.findMany({ where: { id: { in: legacyIds } }, select: { id: true, name: true, phone: true, active: true, deletedAt: true } }) : []).map(row => [row.id, row]));
  const lastAttendance = new Map<string, string>(), lastDebit = new Map<string, string>();
  for (const visit of visits) if (visit._max.date) {
    const recorded = visit._max.date;
    if (visit.sessionsUsed > 0) lastDebit.set(visit.enrollmentId, latest([lastDebit.get(visit.enrollmentId), recorded])!);
    if (['present', 'late'].includes(visit.status)) lastAttendance.set(visit.enrollmentId, latest([lastAttendance.get(visit.enrollmentId), recorded])!);
  }
  for (const correction of corrections) {
    try {
      const before = JSON.parse(correction.previous), after = JSON.parse(correction.current);
      if (typeof after.enrollmentId === 'string' && typeof after.sessionsUsed === 'number' && typeof before.sessionsUsed === 'number' && after.sessionsUsed > before.sessionsUsed) {
        lastDebit.set(after.enrollmentId, latest([lastDebit.get(after.enrollmentId), today(correction.createdAt)])!);
      }
    } catch { /* Unverifiable legacy audit text cannot supply a cessation date. */ }
  }
  const names = new Map(categories.filter(row => row.code).map(row => [row.code!, row.name]));
  type Entry = { id: string; kind: 'enrollment' | 'purchase'; purchaseId: string | null; packageName: string; categoryCode: string | null; categoryName: string; sessionsRemaining: number; expiryDate: string | null; startDate: string | null; eligible: boolean; checkedInToday: boolean; inactiveReason: BadmintonInactiveReason | null; canActivate: boolean; canRenew: boolean; activationAmount: number | null };
  type Student = { id: string; name: string; phone: string; purchaserName: string | null; packages: Entry[]; status: 'active' | 'inactive'; lastActiveDate: string | null; neverActivated: boolean; lastAttendanceDate: string | null; daysSinceExpiration: number | null };
  type Group = { account: { name: string; phone: string | null }; purchaserName: string | null; rows: typeof enrollments; pending: typeof purchases };
  const groups = new Map<string, Group>();
  for (const row of enrollments) {
    const account = row.user || legacy.get(row.studentId);
    if (account && (!account.active || account.deletedAt)) continue;
    const id = row.beneficiaryId || row.userId || row.studentId;
    if (!groups.has(id)) groups.set(id, { account: row.beneficiaryId ? { name: row.beneficiary?.name || row.studentName, phone: row.phone } : account || { name: row.studentName, phone: row.phone }, purchaserName: account?.name || null, rows: [], pending: [] });
    groups.get(id)!.rows.push(row);
  }
  for (const purchase of purchases) {
    if (!purchase.user.active || purchase.user.deletedAt) continue;
    const id = purchase.beneficiaryId || purchase.userId;
    if (!groups.has(id)) groups.set(id, { account: purchase.beneficiary ? { name: purchase.beneficiary.name, phone: purchase.user.phone } : purchase.user, purchaserName: purchase.user.name, rows: [], pending: [] });
    groups.get(id)!.pending.push(purchase);
  }
  const students: Student[] = [];
  for (const [id, group] of groups) {
    const current = group.rows.filter(row => !row.renewal);
    const usable = current.filter(row => usableBadmintonPackage(row, date));
    const status = usable.length ? 'active' : 'inactive';
    const displayed = status === 'active' ? usable.sort((a,b) => a.expiryDate.localeCompare(b.expiryDate) || a.id.localeCompare(b.id)) : current;
    const historical = group.rows.filter(row => row.startDate <= date && (['active', 'inactive', 'expired'].includes(row.status) || lastDebit.has(row.id)));
    const stopped = historical.map(row => {
      const recorded = lastDebit.get(row.id) || (row.lastCheckIn && isDateKey(row.lastCheckIn.slice(0,10)) ? row.lastCheckIn.slice(0,10) : null);
      const end = row.sessionsRemaining <= 0 ? recorded : row.expiryDate < date ? row.expiryDate : null;
      return { date: end ? [end, row.expiryDate, ...(row.renewal ? [row.renewal.startDate] : [])].sort()[0] : row.renewal ? [row.expiryDate, row.renewal.startDate].sort()[0] : null, upperBound: row.expiryDate < date ? row.expiryDate : date };
    });
    let lastActiveDate = latest(stopped.map(row => row.date));
    // Do not invent an expiry-based date for a legacy exhaustion/deactivation with no audit.
    if (stopped.some(row => !row.date && (!lastActiveDate || row.upperBound > lastActiveDate))) lastActiveDate = null;
    const lastExpiredDate = latest(current.filter(row => row.expiryDate < date).map(row => row.expiryDate));
    const checkedCategories = new Set(group.rows.filter(row => lastAttendance.get(row.id) === date).map(row => row.categoryCode));
    const entries: Entry[] = displayed.map(row => ({ id: row.id, kind: 'enrollment', purchaseId: row.purchaseId, packageName: row.packageName, categoryCode: row.categoryCode, categoryName: row.categoryCode ? names.get(row.categoryCode) || row.categoryCode : 'Category needs review', sessionsRemaining: row.sessionsRemaining, expiryDate: row.expiryDate, startDate: row.startDate,
      eligible: usableBadmintonPackage(row, date) && !!row.categoryCode, checkedInToday: checkedCategories.has(row.categoryCode), inactiveReason: usableBadmintonPackage(row, date) ? null : badmintonInactiveReason(row, date), canActivate: false, activationAmount: null, canRenew: !!row.categoryCode && ['Expired', 'No Remaining Sessions'].includes(badmintonInactiveReason(row, date)) }));
    if (status === 'inactive') for (const purchase of group.pending) entries.push({ id: `purchase:${purchase.id}`, kind: 'purchase', purchaseId: purchase.id, packageName: purchase.packageName, categoryCode: purchase.package.category?.code || null, categoryName: purchase.package.category?.name || 'Category needs review', sessionsRemaining: purchase.package.sessions, expiryDate: null, startDate: null, eligible: false, checkedInToday: false, inactiveReason: 'Not Activated', canActivate: ['PENDING', 'AWAITING_PAYMENT'].includes(purchase.status), canRenew: false, activationAmount: purchase.price });
    if (!entries.length) continue;
    students.push({ id, name: group.account.name, purchaserName: group.purchaserName, phone: group.account.phone || '', status, packages: entries, neverActivated: historical.length === 0, lastActiveDate: status === 'inactive' ? lastActiveDate : null,
      lastAttendanceDate: latest(group.rows.map(row => lastAttendance.get(row.id))), daysSinceExpiration: status === 'inactive' && lastExpiredDate ? daysBetween(lastExpiredDate, date) : null });
  }
  // Categories are global so the selected option survives a primary-status switch.
  const categoryNames = new Map(categories.filter(row => row.code).map(row => [row.code!, row.name]));
  for (const student of students) for (const entry of student.packages) if (!categoryNames.has(entry.categoryCode || 'unclassified')) categoryNames.set(entry.categoryCode || 'unclassified', entry.categoryName);
  const term = filters.q.trim().toLowerCase();
  const searched = students.filter(student => (!term || `${student.name} ${student.phone} ${student.purchaserName || ''}`.toLowerCase().includes(term)) && (student.status === 'active' || !filters.expiredDays || (student.daysSinceExpiration || 0) >= filters.expiredDays));
  const matching = searched.map(student => ({ ...student, packages: student.packages.filter(entry => !filters.category || (entry.categoryCode || 'unclassified') === filters.category) })).filter(student => student.packages.length);
  const totalActiveStudents = matching.filter(row => row.status === 'active').length, totalInactiveStudents = matching.filter(row => row.status === 'inactive').length;
  const status = filters.status || 'active', subset = matching.filter(row => row.status === status);
  subset.sort((a,b) => status === 'inactive' ? (filters.sort === 'oldest' ? (a.lastActiveDate || '').localeCompare(b.lastActiveDate || '') : (b.lastActiveDate || '').localeCompare(a.lastActiveDate || '')) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id) : a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const totalPages = Math.max(1, Math.ceil(subset.length / filters.pageSize)), page = Math.min(filters.page, totalPages);
  return { date, totalActiveStudents, totalInactiveStudents, categories: [...categoryNames].map(([code,name]) => ({code,name, activeStudents: searched.filter(student => student.status === 'active' && student.packages.some(entry => (entry.categoryCode || 'unclassified') === code)).length, inactiveStudents: searched.filter(student => student.status === 'inactive' && student.packages.some(entry => (entry.categoryCode || 'unclassified') === code)).length})).sort((a,b) => a.name.localeCompare(b.name)), total: subset.length, page, pageSize: filters.pageSize, totalPages, rows: subset.slice((page - 1) * filters.pageSize, page * filters.pageSize) };
}
