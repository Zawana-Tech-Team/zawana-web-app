import type { PrismaClient } from '@prisma/client';
import { today } from './courtPolicy.js';

type Filters = { q: string; category: string; page: number; pageSize: number; status?: 'active' | 'inactive'; sort?: 'recent' | 'oldest'; expiredDays?: number };
const daysBetween = (start: string, end: string) => Math.max(0, Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000));
/** Classification is package validity, independent of attendance or session balance. Read only. */
export async function badmintonCheckInRoster(db: PrismaClient, filters: Filters, date = today()) {
  const [enrollments, categories, visits] = await Promise.all([
    db.badmintonEnrollment.findMany({ include: { renewal: { select: { id: true } }, user: { select: { id: true, name: true, phone: true, active: true, deletedAt: true } } }, orderBy: [{ expiryDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }] }),
    db.badmintonPackageCategory.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
    db.badmintonCheckIn.groupBy({ by: ['enrollmentId'], where: { status: { in: ['present', 'late'] }, sessionsUsed: { gt: 0 } }, _max: { date: true } }),
  ]);
  const legacyIds = [...new Set(enrollments.filter(row => !row.userId).map(row => row.studentId))];
  const legacy = new Map((legacyIds.length ? await db.user.findMany({ where: { id: { in: legacyIds } }, select: { id: true, name: true, phone: true, active: true, deletedAt: true } }) : []).map(row => [row.id, row]));
  const lastVisits = new Map(visits.map(row => [row.enrollmentId, row._max.date]));
  const names = new Map(categories.filter(row => row.code).map(row => [row.code!, row.name]));
  type Entry = { id: string; packageName: string; categoryCode: string | null; categoryName: string; sessionsRemaining: number; expiryDate: string; startDate: string; eligible: boolean; checkedInToday: boolean };
  type Student = { id: string; name: string; phone: string; packages: Entry[]; status: 'active' | 'inactive'; lastActiveDate: string | null; lastAttendanceDate: string | null; daysSinceExpiration: number | null };
  const groups = new Map<string, { account: { name: string; phone: string | null }; rows: typeof enrollments }>();
  for (const row of enrollments) {
    const account = row.user || legacy.get(row.studentId);
    if (account && (!account.active || account.deletedAt)) continue;
    const id = account ? (row.userId || row.studentId) : row.studentId;
    if (!groups.has(id)) groups.set(id, { account: account || { name: row.studentName, phone: row.phone }, rows: [] });
    groups.get(id)!.rows.push(row);
  }
  const students: Student[] = [];
  for (const [id, group] of groups) {
    const current = group.rows.filter(row => !row.renewal);
    const valid = current.filter(row => row.startDate <= date && row.expiryDate >= date && ['active', 'inactive'].includes(row.status));
    const expired = current.filter(row => row.expiryDate < date);
    // Future-only entitlements and customers who never purchased are not expired customers.
    if (!current.length || !valid.length && expired.length !== current.length) continue;
    const status = valid.length ? 'active' : 'inactive';
    const displayed = valid.length ? valid.sort((a,b) => a.expiryDate.localeCompare(b.expiryDate) || a.id.localeCompare(b.id)) : expired;
    const lastAttendanceDate = group.rows.map(row => lastVisits.get(row.id)).filter((value): value is string => !!value).sort().at(-1) || null;
    const lastActiveDate = expired[0]?.expiryDate || null;
    students.push({ id, name: group.account.name, phone: group.account.phone || '', status, lastActiveDate, lastAttendanceDate,
      daysSinceExpiration: status === 'inactive' && lastActiveDate ? daysBetween(lastActiveDate, date) : null,
      packages: displayed.map(row => ({ id: row.id, packageName: row.packageName, categoryCode: row.categoryCode, categoryName: row.categoryCode ? names.get(row.categoryCode) || row.categoryCode : 'Category needs review', sessionsRemaining: row.sessionsRemaining, expiryDate: row.expiryDate, startDate: row.startDate,
        eligible: row.status === 'active' && row.sessionsRemaining > 0 && row.startDate <= date && row.expiryDate >= date && !!row.categoryCode, checkedInToday: lastVisits.get(row.id) === date })) });
  }
  const totalActiveStudents = students.filter(row => row.status === 'active').length, totalInactiveStudents = students.filter(row => row.status === 'inactive').length;
  const status = filters.status || 'active';
  const subset = students.filter(row => row.status === status);
  const categoryCounts = categories.filter(row => row.code).map(row => ({ code: row.code!, name: row.name, activeStudents: subset.filter(student => student.packages.some(entry => entry.categoryCode === row.code)).length }));
  const term = filters.q.toLowerCase();
  const matching = subset.map(student => ({ ...student, packages: student.packages.filter(entry => !filters.category || (entry.categoryCode || 'unclassified') === filters.category) })).filter(student => student.packages.length && (!term || `${student.name} ${student.phone}`.toLowerCase().includes(term)) && (!filters.expiredDays || (student.daysSinceExpiration || 0) >= filters.expiredDays));
  matching.sort((a, b) => status === 'inactive' ? (filters.sort === 'oldest' ? (a.lastActiveDate || '').localeCompare(b.lastActiveDate || '') : (b.lastActiveDate || '').localeCompare(a.lastActiveDate || '')) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const totalPages = Math.max(1, Math.ceil(matching.length / filters.pageSize)), page = Math.min(filters.page, totalPages);
  return { date, totalActiveStudents, totalInactiveStudents, categories: categoryCounts, total: matching.length, page, pageSize: filters.pageSize, totalPages, rows: matching.slice((page - 1) * filters.pageSize, page * filters.pageSize) };
}
