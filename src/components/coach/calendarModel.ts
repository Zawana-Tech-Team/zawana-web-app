import type { CoachBlock } from "./AvailabilityDialog";
import { normalizeBookingTime } from "../../utils/bookingTime";
import { bookingStatusLabel } from "../BookingStatusBadge";

export type Booking = {
  id: string;
  date: string;
  time: string;
  title: string;
  status: string;
  location?: string;
  user?: { name: string };
  court?: { name: string };
};
type Training = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  member: { name: string };
  attendance: { userId: string }[];
};
export type CalendarData = {
  pendingCount?: number;
  coach: { id: string; name: string } | null;
  bookings: Booking[];
  blocks?: CoachBlock[];
  training?: Training[];
  workingHours?: { day: string; start: string; end: string; active: boolean }[];
};
export type Event = {
  id: string;
  date: string;
  start: number;
  end: number;
  title: string;
  subtitle: string;
  status: string;
  tone: string;
  href?: string;
  block?: CoachBlock;
  bookingId?: string;
};
export const parse = (s: string) => {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  return m
    ? ((+m[1] % (m[3] ? 12 : 24)) + (m[3]?.toUpperCase() === "PM" ? 12 : 0)) *
        60 +
        +m[2]
    : NaN;
};
const span = (s: string) =>
  normalizeBookingTime(s)
    .split(/\s*[—–-]\s*/)
    .map(parse);
export const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const at = (s: string) => new Date(`${s}T12:00:00`);
export const add = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const monday = (d: Date) => add(d, -((d.getDay() + 6) % 7));
export const clock = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
function tone(s: string) {
  return /CANCELLED|CANCELED|DECLINED|EXPIRED|REFUND/i.test(s)
    ? "cancelled"
    : /COMPLETED|NO_SHOW/i.test(s)
      ? "completed"
      : /PENDING|AWAITING/i.test(s)
        ? "pending"
        : "booked";
}
export function calendarEvents(data: CalendarData): Event[] {
  return [
    ...data.bookings.map((b) => {
      const [start, end] = span(b.time);
      return {
        id: b.id,
        date: b.date,
        start,
        end,
        title: b.user?.name || b.title,
        subtitle: [b.court?.name, b.title].filter(Boolean).join(" · "),
        status: bookingStatusLabel(b.status),
        tone: tone(b.status),
        href: `/coach/bookings?booking=${encodeURIComponent(b.id)}`,
        bookingId: b.id,
      };
    }),
    ...(data.training || []).map((t) => ({
      id: `gym-${t.id}`,
      date: t.date,
      start: parse(t.startTime),
      end: parse(t.endTime),
      title: t.member.name,
      subtitle: `Gym training · ${t.attendance.length} participant${t.attendance.length === 1 ? "" : "s"}`,
      status: t.status.replaceAll("_", " "),
      tone: tone(t.status),
      href: "/coach/training",
    })),
    ...(data.blocks || []).map((b) => ({
      id: b.id,
      date: b.date,
      start: b.startMinute,
      end: b.endMinute,
      title: b.reason || (b.kind === "OFF_DUTY" ? "Off-duty" : "Unavailable"),
      subtitle: "All coaching activities",
      status: b.kind === "OFF_DUTY" ? "Off-duty" : "Blocked",
      tone: b.kind === "OFF_DUTY" ? "off-duty" : "blocked",
      block: b,
    })),
  ]
    .filter(
      (e) =>
        Number.isFinite(e.start) && Number.isFinite(e.end) && e.start < e.end,
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.start - b.start ||
        a.id.localeCompare(b.id),
    );
}
