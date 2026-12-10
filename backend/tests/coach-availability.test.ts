import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PrismaClient } from "@prisma/client";
import {
  readCoachAvailability,
  coachSlots,
  coachUnavailable,
  saveCoachBlocks,
  removeCoachBlock,
} from "../src/services/coachAvailability.js";
import { privateCourseAvailability } from "../src/services/privateCourseAvailability.js";
import { assertDestination } from "../src/services/deskMoves.js";
import { addDateKeyDays } from "../src/utils/dateKeys.js";
import { today } from "../src/services/courtPolicy.js";
const schema = execFileSync(
  process.execPath,
  [
    fileURLToPath(
      new URL("../node_modules/prisma/build/index.js", import.meta.url),
    ),
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema-datamodel",
    fileURLToPath(new URL("../prisma/schema.prisma", import.meta.url)),
    "--script",
  ],
  { encoding: "utf8" },
);
test("coach working hours, blocks, protected commitments, ownership, stale edits and rescheduling", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zawana-coach-availability-")),
    file = join(dir, "test.db"),
    sql = new DatabaseSync(file);
  sql.exec(schema);
  sql.close();
  const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
  t.after(async () => {
    await db.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });
  const owner = await db.user.create({
      data: {
        name: "Coach",
        email: "coach-blocks@example.test",
        role: "coach",
      },
    }),
    member = await db.user.create({
      data: {
        name: "Member",
        email: "member-blocks@example.test",
        role: "member",
      },
    });
  const coach = await db.coach.create({
    data: {
      name: "Coach",
      specialty: "Badminton",
      phone: "",
      email: owner.email!,
      userId: owner.id,
    },
  });
  const court = await db.court.create({
    data: {
      name: "Availability court",
      price: 20000,
      type: "Standard",
      surface: "Indoor",
      features: [],
    },
  });
  const course = await db.privateCourse.create({
    data: {
      title: "Coaching",
      price: 25000,
      coaches: { connect: { id: coach.id } },
    },
  });
  const date = addDateKeyDays(today(), 3),
    date2 = addDateKeyDays(date, 1),
    slot = (startMinute: number, endMinute: number, dateKey = date) => ({
      date: dateKey,
      startMinute,
      endMinute,
    });
  const available = () =>
    privateCourseAvailability(db, {
      courseId: course.id,
      coachId: coach.id,
      courtId: court.id,
      date,
      durationMinutes: 60,
    });
  assert.equal(
    (await available()).slots.find((s) => s.startMinute === 480)?.available,
    true,
  );
  const blocks = await saveCoachBlocks(db, owner.id, {
    slots: [slot(510, 555), slot(600, 660)],
    reason: "Rest",
  });
  assert.equal(
    (await available()).slots.find((s) => s.startMinute === 480)?.available,
    false,
    "partial overlap disables whole session",
  );
  assert.equal(
    (await available()).slots.find((s) => s.startMinute === 420)?.available,
    true,
  );
  await assert.rejects(
    () => saveCoachBlocks(db, member.id, { slots: [slot(720, 780)] }),
    /active coach/,
  );
  await assert.rejects(
    () =>
      saveCoachBlocks(db, owner.id, {
        slots: [slot(660, 720), slot(700, 780)],
      }),
    /overlap/,
  );
  assert.equal(
    await db.coachAvailabilityBlock.count(),
    2,
    "overlap batch is atomic",
  );
  await assert.rejects(
    () =>
      saveCoachBlocks(
        db,
        owner.id,
        { slots: [slot(660, 720)] },
        { id: blocks[0].id, revision: 99 },
      ),
    /changed/,
  );
  const [edited] = await saveCoachBlocks(
    db,
    owner.id,
    { slots: [slot(540, 600)], reason: "Updated" },
    { id: blocks[0].id, revision: 1 },
  );
  assert.equal(edited.revision, 2);
  await assert.rejects(
    () => removeCoachBlock(db, owner.id, edited.id, 1),
    /changed/,
  );
  await removeCoachBlock(db, owner.id, edited.id, 2);
  assert.equal(
    (await available()).slots.find((s) => s.startMinute === 480)?.available,
    true,
  );
  const booking = await db.booking.create({
    data: {
      code: "AVAILABILITY-1",
      userId: member.id,
      kind: "private_course",
      title: "Coaching",
      location: court.name,
      date,
      time: "12:00 — 13:00",
      price: 25000,
      status: "CONFIRMED",
      courtId: court.id,
      coachId: coach.id,
    },
  });
  await assert.rejects(
    () =>
      saveCoachBlocks(db, owner.id, {
        slots: [slot(360, 1320)],
        kind: "OFF_DUTY",
      }),
    /occupies/,
  );
  assert.equal(await db.coachAvailabilityBlock.count(), 1);
  await db.booking.update({
    where: { id: booking.id },
    data: { status: "CANCELLED" },
  });
  const [off] = await saveCoachBlocks(db, owner.id, {
    slots: [slot(360, 1320, date2)],
    kind: "OFF_DUTY",
  });
  assert.equal(
    coachUnavailable(
      await readCoachAvailability(db, coach.id, date2),
      480,
      540,
    ),
    "Coach blocked or off-duty",
  );
  assert.equal((await coachSlots(db,coach.id,date2,60)).some(s=>s.available),false,'Full-day off-duty disables the date');
  await removeCoachBlock(db, owner.id, off.id, off.revision);
  assert.equal((await coachSlots(db,coach.id,date2,60)).at(-1)?.time,'9:00 PM — 10:00 PM');
  assert.equal((await coachSlots(db,coach.id,date2,60)).at(-1)?.available,true);

  await db.booking.update({
    where: { id: booking.id },
    data: { status: "CONFIRMED", time: "Unresolved legacy time" },
  });
  assert.equal(
    coachUnavailable(await readCoachAvailability(db, coach.id, date), 480, 540),
    "Coach schedule needs staff review",
  );
  await assert.rejects(
    () => saveCoachBlocks(db, owner.id, { slots: [slot(1080, 1140)] }),
    /staff review/,
  );
  await db.booking.update({
    where: { id: booking.id },
    data: { status: "CANCELLED", time: "12:00 — 13:00" },
  });
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
  await db.schedule.createMany({
    data: [
      {
        person: coach.name,
        role: "coach",
        coachId: coach.id,
        day: String(dow),
        start: "08:00",
        end: "09:00",
      },
      {
        person: coach.name,
        role: "coach",
        coachId: coach.id,
        day: String(dow),
        start: "09:00",
        end: "10:00",
      },
    ],
  });
  assert.equal(
    coachUnavailable(await readCoachAvailability(db, coach.id, date), 510, 570),
    null,
    "adjacent working hours combine",
  );
  assert.equal(
    coachUnavailable(await readCoachAvailability(db, coach.id, date), 450, 510),
    "Outside coach working hours",
  );
  assert.equal(
    coachUnavailable(
      await readCoachAvailability(db, coach.id, date2),
      480,
      540,
    ),
    "Outside coach working hours",
  );
  await assert.rejects(
    () =>
      db.$transaction((tx) =>
        assertDestination(
          tx,
          { date, time: "07:00 — 08:00", courtId: court.id },
          [booking.id],
          coach.id,
        ),
      ),
    /working hours/,
  );
  const competing = await Promise.allSettled([
    saveCoachBlocks(db, owner.id, { slots: [slot(1080, 1140)] }),
    saveCoachBlocks(db, owner.id, { slots: [slot(1110, 1170)] }),
  ]);
  assert.equal(
    competing.filter((r) => r.status === "fulfilled").length,
    1,
    "overlapping concurrent blocks serialize",
  );
});
