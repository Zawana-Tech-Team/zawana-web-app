import { isDateKey } from '../utils/dateKeys.js';

/** Legacy days are inclusive. Calendar months retain the day, clamped at month end. */
export function badmintonExpiry(start: string, duration: number, unit = 'DAYS') {
  if (!isDateKey(start) || !Number.isInteger(duration) || duration <= 0 || duration > 36500 || !['DAYS', 'MONTHS'].includes(unit)) throw new Error('Invalid package validity.');
  const date = new Date(`${start}T12:00:00Z`);
  if (unit === 'MONTHS') {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + duration);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
  } else date.setUTCDate(date.getUTCDate() + duration - 1);
  if (date.getUTCFullYear() > 9999) throw new Error('Package validity exceeds supported dates.');
  return date.toISOString().slice(0, 10);
}
