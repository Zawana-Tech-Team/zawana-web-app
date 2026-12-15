import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { isDateKey } from "../utils/dateKeys.js";
import { bookingFailure, occupyingStatuses } from "./courtBooking.js";
import {
  openingMinute,
  closingMinute,
  range,
  toMinute,
  today,
  businessNow,
  formatRange,
} from "./courtPolicy.js";
import { gymTransaction } from "./gymPolicy.js";
type Database = PrismaClient | Prisma.TransactionClient;
const days = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
export async function readCoachAvailability(
  db: Database,
  coachId: string,
  date: string,
  ignoreBookings: string[] = [],
  ignoreSession?: string,
) {
  const [hours, blocks, bookings, sessions] = await Promise.all([
    db.schedule.findMany({ where: { coachId, role: "coach" } }),
    db.coachAvailabilityBlock.findMany({ where: { coachId, date } }),
    db.booking.findMany({
      where: {
        coachId,
        date,
        status: { in: occupyingStatuses },
        id: { notIn: ignoreBookings },
      },
      select: { time: true },
    }),
    db.privateTrainingSession.findMany({
      where: {
        coachId,
        date,
        status: { in: ["SCHEDULED", "CHECKED_IN"] },
        id: ignoreSession ? { not: ignoreSession } : undefined,
      },
      select: { startTime: true, endTime: true },
    }),
  ]);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  // No configured working hours retains the existing facility-hours policy. Once
  // configured, missing weekdays (including disabled schedules) mean off-duty.
  const working = hours.length
    ? hours
        .filter(
          (h) =>
            h.active &&
            [
              days[weekday],
              days[weekday].slice(0, 3),
              String(weekday),
            ].includes(h.day.trim().toLowerCase()),
        )
        .map((h) => ({ start: toMinute(h.start), end: toMinute(h.end) }))
    : [{ start: openingMinute, end: closingMinute }];
  const unresolved =
    bookings.some((b) => !range(b.time)) ||
    sessions.some(
      (s) =>
        !Number.isFinite(toMinute(s.startTime)) ||
        !Number.isFinite(toMinute(s.endTime)) ||
        toMinute(s.startTime) >= toMinute(s.endTime),
    );
  return {
    unresolved,
    working,
    blocks,
    commitments: [
      ...bookings
        .map((b) => range(b.time))
        .filter((r): r is { start: number; end: number } => !!r),
      ...sessions.map((s) => ({
        start: toMinute(s.startTime),
        end: toMinute(s.endTime),
      })),
    ],
  };
}
export function coachUnavailable(
  calendar: Awaited<ReturnType<typeof readCoachAvailability>>,
  start: number,
  end: number,
): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end))
    return "Choose a valid session time";
  if (calendar.unresolved) return "Coach schedule needs staff review";
  // Adjacent working intervals form one continuous shift.
  const working = [...calendar.working]
    .filter(
      (h) =>
        Number.isFinite(h.start) && Number.isFinite(h.end) && h.start < h.end,
    )
    .sort((a, b) => a.start - b.start);
  let covered = start;
  for (const h of working) {
    if (h.start > covered) break;
    if (h.end > covered) covered = h.end;
  }
  if (
    start < openingMinute ||
    end > closingMinute ||
    start >= end ||
    covered < end
  )
    return "Outside coach working hours";
  if (calendar.blocks.some((b) => start < b.endMinute && b.startMinute < end))
    return "Coach blocked or off-duty";
  if (calendar.commitments.some((b) => start < b.end && b.start < end))
    return "Coach already has a scheduled activity";
  return null;
}
export async function assertCoachAvailable(
  db: Database,
  coachId: string,
  date: string,
  start: number,
  end: number,
  ignoreBookings: string[] = [],
  ignoreSession?: string,
) {
  const reason = coachUnavailable(
    await readCoachAvailability(
      db,
      coachId,
      date,
      ignoreBookings,
      ignoreSession,
    ),
    start,
    end,
  );
  if (reason) throw bookingFailure(409, reason);
}
export const coachBlockInput = z
  .object({
    slots: z
      .array(
        z
          .object({
            date: z.string().refine(isDateKey, "Choose a valid date."),
            startMinute: z.number().int().min(openingMinute),
            endMinute: z.number().int().max(closingMinute),
          })
          .strict(),
      )
      .min(1)
      .max(90),
    kind: z.enum(["BLOCKED", "OFF_DUTY"]).default("BLOCKED"),
    reason: z.string().trim().max(200).default(""),
  })
  .strict();
export async function saveCoachBlocks(
  db: PrismaClient,
  userId: string,
  raw: unknown,
  edit?: { id: string; revision: number },
) {
  const input = coachBlockInput.parse(raw);
  if (edit && input.slots.length !== 1)
    throw bookingFailure(400, "Edit one blocked period at a time.");
  return gymTransaction(db, async (tx) => {
    const coach = await tx.coach.findUnique({ where: { userId } });
    if (!coach || coach.status !== "active")
      throw bookingFailure(403, "An active coach profile is required.");
    // Same resource lock as submissions, acceptance, gym scheduling and rescheduling.
    await tx.$executeRaw`UPDATE "Coach" SET "status"="status" WHERE "id"=${coach.id}`;
    const old = edit
      ? await tx.coachAvailabilityBlock.findUnique({ where: { id: edit.id } })
      : null;
    if (edit && (!old || old.coachId !== coach.id))
      throw bookingFailure(404, "Blocked period not found.");
    if (edit && old?.revision !== edit.revision)
      throw bookingFailure(409, "This period changed. Refresh the calendar.");
    const now = businessNow();
    for (const slot of input.slots) {
      if (
        slot.startMinute >= slot.endMinute ||
        slot.date < today() ||
        (slot.date === today() && slot.endMinute <= now.hour * 60 + now.minute)
      )
        throw bookingFailure(400, "Choose a current or future time range.");
      const calendar = await readCoachAvailability(tx, coach.id, slot.date);
      if (calendar.unresolved)
        throw bookingFailure(
          409,
          "Coach schedule needs staff review before blocking time.",
        );
      if (
        calendar.commitments.some(
          (b) => slot.startMinute < b.end && b.start < slot.endMinute,
        )
      )
        throw bookingFailure(
          409,
          "A booking or scheduled activity occupies this time. Resolve it before blocking.",
        );
      if (
        calendar.blocks.some(
          (b) =>
            b.id !== edit?.id &&
            slot.startMinute < b.endMinute &&
            b.startMinute < slot.endMinute,
        )
      )
        throw bookingFailure(
          409,
          "This time is already blocked. Edit the existing period.",
        );
    }
    if (
      input.slots.some((a, i) =>
        input.slots
          .slice(i + 1)
          .some(
            (b) =>
              a.date === b.date &&
              a.startMinute < b.endMinute &&
              b.startMinute < a.endMinute,
          ),
      )
    )
      throw bookingFailure(400, "Selected time ranges overlap.");
    const result = [];
    for (const slot of input.slots) {
      const data = { ...slot, kind: input.kind, reason: input.reason };
      result.push(
        edit
          ? await tx.coachAvailabilityBlock.update({
              where: { id: edit.id },
              data: { ...data, revision: { increment: 1 } },
            })
          : await tx.coachAvailabilityBlock.create({
              data: { ...data, coachId: coach.id },
            }),
      );
    }
    await tx.coachAvailabilityRevision.upsert({
      where: { id: 1 },
      create: { id: 1, revision: 1 },
      update: { revision: { increment: 1 } },
    });
    return result;
  });
}
export async function removeCoachBlock(
  db: PrismaClient,
  userId: string,
  id: string,
  revision: number,
) {
  return gymTransaction(db, async (tx) => {
    const coach = await tx.coach.findUnique({ where: { userId } });
    if (!coach || coach.status !== "active")
      throw bookingFailure(403, "An active coach profile is required.");
    await tx.$executeRaw`UPDATE "Coach" SET "status"="status" WHERE "id"=${coach.id}`;
    const row = await tx.coachAvailabilityBlock.findFirst({
      where: { id, coachId: coach.id },
    });
    if (!row) throw bookingFailure(404, "Blocked period not found.");
    if (row.revision !== revision)
      throw bookingFailure(409, "This period changed. Refresh the calendar.");
    await tx.coachAvailabilityBlock.delete({ where: { id } });
    await tx.coachAvailabilityRevision.upsert({
      where: { id: 1 },
      create: { id: 1, revision: 1 },
      update: { revision: { increment: 1 } },
    });
  });
}

/** Duration-aware coach slots shared by the date picker and court/time step. */
export async function coachSlotSelection(
  db: Database,
  coachId: string,
  date: string,
  durationMinutes: number,
  ignore: string[] = [],
  instant = new Date(),
) {
  const calendar = await readCoachAvailability(db, coachId, date, ignore),
    current = businessNow(instant);
  const buildSlots = (duration: number) => {
  const slots = [];
  for (
    let start = openingMinute;
    start + duration <= closingMinute;
    start += 60
  ) {
    const end = start + duration;
    const reason =
      date < today(instant) ||
      (date === today(instant) && start <= current.hour * 60 + current.minute)
        ? "Time has passed"
        : coachUnavailable(calendar, start, end);
    slots.push({
      time: formatRange(start, end),
      startMinute: start,
      endMinute: end,
      available: !reason,
      reason,
    });
  }
  return slots;
  };
  return {slots:buildSlots(durationMinutes),segments:[...buildSlots(Math.min(60,durationMinutes)),...(durationMinutes>60&&durationMinutes%60?buildSlots(durationMinutes%60):[])]};
}
export async function coachSlots(db: Database,coachId:string,date:string,durationMinutes:number,ignore:string[]=[],instant=new Date()) {
  return (await coachSlotSelection(db,coachId,date,durationMinutes,ignore,instant)).slots;
}
