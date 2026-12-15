export function normalizeBookingTime(value: string): string {
  return value.replace(
    /\u00e2\u20ac\u201d|\u00e2\u20ac\u201c|\u00e2\u0080\u0094|\u00e2\u0080\u0093/g,
    "—",
  );
}

const bookingClockFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Yangon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function bookingClock(now = new Date()) {
  const parts = bookingClockFormatter.formatToParts(now);
  const value = (type: string) =>
    parts.find((part) => part.type === type)!.value;
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    minute: Number(value("hour")) * 60 + Number(value("minute")),
  };
}

export function bookingStart(time: string) {
  const start = normalizeBookingTime(time).split(/\s*(?:—|–|-|to)\s*/i)[0];
  const match = start.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return NaN;
  const hour = Number(match[1]),
    minute = Number(match[2]);
  if (minute > 59 || (match[3] ? hour < 1 || hour > 12 : hour > 23)) return NaN;
  return (
    (match[3]
      ? (hour % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0)
      : hour) *
      60 +
    minute
  );
}

export function bookingHasStarted(
  date: string,
  time: string,
  now = bookingClock(),
) {
  return (
    date < now.date || (date === now.date && bookingStart(time) <= now.minute)
  );
}

/** A reservation remains ongoing until its end; start-time selection rules stay separate. */
export function bookingTimeState(date: string,time: string,now=bookingClock()): 'upcoming'|'ongoing'|'elapsed' {
  const parts=normalizeBookingTime(time).split(/\s*(?:—|–|-|to)\s*/i),start=bookingStart(parts[0]||''),end=bookingStart(parts[1]||'');
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 'upcoming';
  if(date<now.date)return 'elapsed';
  if(date>now.date)return 'upcoming';
  return now.minute>=end?'elapsed':now.minute>=start?'ongoing':'upcoming';
}

/** Mirrors backend recurrence bounds so monthly calendars agree with authoritative availability. */
export function courtBlockOccurs(block: { id?: string; type?: string; categoryCode?:string|null; date: string; dayOfWeek: number | null; effectiveFrom?: string | null; effectiveUntil?: string | null; excludedDates?: unknown }, date: string, override?: { weeklyOnly?: boolean; holidayActive?: boolean; categoryCodes?:string[]|null; suspendedBlockIds?: string[] }) {
  if (override?.weeklyOnly && block.type === 'class' && ((override.holidayActive&&(!Array.isArray(override.categoryCodes)||override.categoryCodes.includes(block.categoryCode||''))) || override.suspendedBlockIds?.includes(block.id || ''))) return false;
  if ((block.effectiveFrom && date < block.effectiveFrom) || (block.effectiveUntil && date > block.effectiveUntil) || (Array.isArray(block.excludedDates) && block.excludedDates.includes(date))) return false;
  return block.date === date || (block.dayOfWeek != null && new Date(`${date}T12:00:00Z`).getUTCDay() === block.dayOfWeek);
}
