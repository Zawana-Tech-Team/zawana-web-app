import { scheduleInstant } from './courtChanges.js';

type Session = { kind?: string; title: string; date: string; time: string; status: string };
/** Remaining counts scheduled bookings, never an invented package entitlement. */
export function coachCustomerSummary(sessions: Session[], now = new Date()) {
  const completed = sessions.filter(row => row.status.toUpperCase() === 'COMPLETED');
  const remaining = sessions.filter(row => {
    if (row.status.toUpperCase() !== 'CONFIRMED') return false;
    try { return scheduleInstant(row.date, row.time, true) > now; } catch { return false; }
  });
  const pending = sessions.filter(row => ['PENDING_COACH_CONFIRMATION', 'AWAITING_PAYMENT', 'PENDING'].includes(row.status.toUpperCase())).length;
  return {
    completedSessions: completed.length,
    remainingSessions: remaining.length,
    lastTrainingDate: completed.map(row => row.date).sort().at(-1) || null,
    packages: [...new Set(remaining.filter(row => !row.kind || row.kind === 'private_course').map(row => row.title))],
    customerStatus: remaining.length ? 'Active' : pending ? 'Pending' : 'Inactive',
  };
}

export function coachUpcomingSessions<T extends Session>(sessions: T[], now = new Date()): T[] {
  return sessions.filter(row => {
    if (row.status.toUpperCase() !== 'CONFIRMED') return false;
    try { return scheduleInstant(row.date, row.time) > now; } catch { return false; }
  }).sort((a,b) => a.date.localeCompare(b.date) || scheduleInstant(a.date,a.time).getTime() - scheduleInstant(b.date,b.time).getTime());
}

export function coachCourseId(meta: string | null): string | null {
  try {
    const value: unknown = JSON.parse(meta || '{}');
    if (value && typeof value === 'object' && 'courseId' in value && typeof value.courseId === 'string' && value.courseId.trim()) return value.courseId;
  } catch { /* Historical bookings may have no structured metadata. */ }
  return null;
}

/** These are assigned bookings, not session-credit balances or expiring memberships. */
export function coachCourseRecords(sessions: (Session & {meta:string|null})[], categories: Map<string,string>, now = new Date()) {
  const grouped = new Map<string, (Session & {meta:string|null})[]>();
  for (const session of sessions.filter(row => row.kind === 'private_course')) {
    const id = coachCourseId(session.meta);
    const key = id ? `course:${id}` : `historical:${session.title}`;
    const group = grouped.get(key);
    if (group) group.push(session); else grouped.set(key, [session]);
  }
  return [...grouped.entries()].map(([id, rows]) => {
    const summary = coachCustomerSummary(rows, now);
    const courseId = coachCourseId(rows[0].meta);
    return {
      id, title: rows[0].title, category: courseId ? categories.get(courseId) || null : null,
      totalSessions: rows.filter(row => ['CONFIRMED','COMPLETED'].includes(row.status.toUpperCase())).length,
      completedSessions: summary.completedSessions, remainingSessions: summary.remainingSessions,
      status: summary.customerStatus === 'Inactive' && summary.completedSessions > 0 ? 'Completed' : summary.customerStatus,
    };
  });
}
