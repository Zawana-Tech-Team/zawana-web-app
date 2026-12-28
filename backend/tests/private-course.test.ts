import { replacementSlots } from '../src/services/rescheduleAvailability.js';
import { formatRange } from '../src/services/courtPolicy.js';
import { fileURLToPath } from "node:url";
import bcrypt from 'bcryptjs';
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHmac } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { createSessionService } from "../src/services/authSession.js";
import { createCourtBooking } from "../src/services/courtBooking.js";
import { courtAvailability } from "../src/services/courtAvailability.js";
import { today } from "../src/services/courtPolicy.js";

const schema = execFileSync(
  process.execPath,
  [fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url)),
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema-datamodel",
    fileURLToPath(new URL("../prisma/schema.prisma", import.meta.url)),
    "--script",
  ],
  { encoding: "utf8" },
);
test("one-hour migration handles legacy and numeric dates without extending earlier deadlines", () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE Booking (id TEXT, kind TEXT, status TEXT, createdAt DATETIME, coachAcceptedAt DATETIME, reservationExpiresAt DATETIME, paymentExpiresAt DATETIME)');
    const start = Date.parse('2026-12-09T10:00:00Z');
    const insert = db.prepare('INSERT INTO Booking VALUES (?, ?, ?, ?, ?, ?, ?)');
    insert.run('review', 'private_course', 'PENDING_COACH_CONFIRMATION', start, null, null, null);
    insert.run('legacy', 'private_course', 'AWAITING_PAYMENT', '2026-12-09 09:00:00', '2026-12-09 10:00:00', '2026-12-10 10:00:00', '2026-12-10 10:00:00');
    insert.run('earlier', 'private_course', 'AWAITING_PAYMENT', start, start, start + 1800000, start + 86400000);
    insert.run('confirmed', 'private_course', 'CONFIRMED', start, start, null, null);
    db.exec(readFileSync(new URL('../prisma/migrations/20261209120000_private_course_one_hour_expiry/migration.sql', import.meta.url), 'utf8'));
    const row = (id: string) => db.prepare('SELECT * FROM Booking WHERE id = ?').get(id)!;
    assert.equal(row('review').reservationExpiresAt, start + 3600000);
    assert.equal(row('legacy').paymentExpiresAt, start + 3600000);
    assert.equal(row('legacy').reservationExpiresAt, start + 3600000);
    assert.equal(row('earlier').paymentExpiresAt, start + 1800000);
    assert.equal(row('confirmed').reservationExpiresAt, null);
  } finally { db.close(); }
});
test("badminton private courses: independent availability, concurrency, acceptance and payment", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zawana-courts-")),
    file = join(dir, "test.db");
  const sqlite = new DatabaseSync(file);
  sqlite.exec(schema);
  const migration = readFileSync(
    new URL(
      "../prisma/migrations/20261014190000_court_booking_integrity/migration.sql",
      import.meta.url,
    ),
    "utf8",
  );
  sqlite.exec(migration.slice(migration.indexOf("-- These guards")));
  sqlite.close();
  const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
  await db.badmintonQrDeskSlot.createMany({ data: [{ id: 1 }, { id: 2 }] });
  const user = await db.user.create({
    data: {
      name: "Booking QA",
      email: "court-qa@example.test",
      role: "member",
    },
  });
  const other = await db.user.create({
    data: {
      name: "Other QA",
      email: "court-other@example.test",
      role: "member",
    },
  });
  const coach = await db.user.create({
    data: { name: "Coach QA", email: "coach@example.test", role: "coach" },
  });
  const sessions = createSessionService(db);
  const session = await sessions.issue(db, user, "database_password", []);
  const otherSession = await sessions.issue(db, other, "database_password", []);
  const coachSession = await sessions.issue(db, coach, "database_password", []);
  const fo=await db.user.create({data:{name:'FO QA',email:'refinement-fo@example.test',role:'badminton_fo'}});
  const foSession=await sessions.issue(db,fo,'database_password',[]);
  const court = await db.court.create({
    data: {
      name: "QA Court 01",
      price: 20000,
      type: "Standard",
      surface: "Indoor",
      features: ["AC"],
    },
  });
  const second = await db.court.create({
    data: {
      name: "QA Court 02",
      price: 18000,
      type: "Standard",
      surface: "Indoor",
      features: [],
    },
  });
  const date = new Date(`${today()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 2);
  const keyDate = date.toISOString().slice(0, 10);
  const port = 18000 + Math.floor(Math.random() * 1000),
    origin = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "src/server.ts"],
    {
      cwd: new URL("..", import.meta.url),
      env: {
        ...process.env,
        DATABASE_URL: `file:${file}`,
        PORT: String(port),
        AUTH_MODE: 'database',
        JWT_SECRET: 'private-course-qa-session-key-over-thirty-two-characters',
        NODE_ENV: "test",
        KPAY_WEBHOOK_SECRET: "private-course-test-secret",
        KPAY_CHECKOUT_ADAPTER_URL: "",
        KPAY_ADAPTER_API_KEY: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let logs = "";
  child.stdout.on("data", (b) => (logs += b));
  child.stderr.on("data", (b) => (logs += b));
  t.after(async () => {
    const stopped = new Promise(resolve => child.exitCode !== null || child.signalCode ? resolve(null) : child.once('exit', resolve));
    child.kill(); await stopped;
    await db.$disconnect();
    if (!dir.startsWith(join(tmpdir(), 'zawana-courts-'))) throw new Error('Unexpected QA cleanup path');
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(logs);
    if (
      await fetch(`${origin}/api/health`)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((r) => setTimeout(r, 100));
    if (i === 99) throw new Error(logs);
  }
  const request = async (
    path: string,
    method = "GET",
    body?: unknown,
    token = session.accessToken,
    key?: string,
  ) => {
    let verification: Record<string, string> = {};
    if (['POST', 'PATCH', 'DELETE'].includes(method) && path.startsWith('/packages/')) {
      const r = await fetch(`${origin}/api/package-security/challenge`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ method, path, body }) });
      if (r.ok) {
        await db.user.updateMany({ where: { role: { in: ['admin', 'badminton_fo'] } }, data: { passwordHash: await bcrypt.hash('test-package-password', 4) } });
        verification = { 'X-Package-Verification': JSON.stringify({ challengeId: (await r.json()).id, password: 'test-package-password' }) };
      }
    }
    const response = await fetch(`${origin}/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...verification,
        ...(method === "POST" ? { "Idempotency-Key": key || randomUUID() } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value = await response.json().catch(() => null);
    return { status: response.status, value };
  };
  const slot = (hour: number, courtId = court.id) => ({
    date: keyDate,
    courtId,
    time: `${hour}:00 AM — ${hour + 1}:00 ${hour + 1 === 12 ? "PM" : "AM"}`,
  });

  const coachProfile = await db.coach.create({
    data: {
      name: "Coach QA",
      specialty: "Badminton",
      phone: "",
      email: "",
      department: "Badminton",
      status: "active",
      userId: coach.id,
    },
  });
  const anotherCoachUser = await db.user.create({
    data: { name: "Coach Two", email: "coach-two@example.test", role: "coach" },
  });
  const coachTwo = await db.coach.create({
    data: {
      name: "Coach Two",
      specialty: "Badminton",
      phone: "",
      email: "",
      department: "Badminton",
      status: "active",
      userId: anotherCoachUser.id,
    },
  });
  const course = await db.privateCourse.create({
    data: {
      title: "Private badminton",
      price: 50000,
      duration: 90,
      coaches: { connect: [{ id: coachProfile.id }, { id: coachTwo.id }] },
    },
  });
  const input = {
    courseId: course.id,
    coachId: coachProfile.id,
    courtId: court.id,
    date: keyDate,
    time: "8:00 AM — 9:30 AM",
  };
  const availabilityPath = (changes: Record<string, string | number> = {}) =>
    "/private-courses/availability?" +
    new URLSearchParams(
      Object.entries({ ...input, durationMinutes: 90, ...changes }).map(
        ([k, v]) => [k, String(v)],
      ),
    );
  await t.test("60/120/180/240 and partial-hour courses reserve their full continuous span, including reschedules", async () => {
    for (const duration of [60, 90, 120, 180, 240]) {
      await db.privateCourse.update({where:{id:course.id},data:{duration}});
      const time = formatRange(480,480+duration);
      const available = await request(availabilityPath({durationMinutes:duration}));
      const selected = available.value.slots.find((slot:any)=>slot.startMinute===480);
      assert.equal(selected.endMinute-selected.startMinute,duration);assert.equal(selected.available,true);
      const replacements = await db.$transaction(tx=>replacementSlots(tx,{id:'new-duration-test',time,kind:'private_course',coachId:coachProfile.id},keyDate,court.id));
      assert.equal(replacements.slots.find(slot=>slot.time===time)?.available,true);
      const conflict = await db.booking.create({data:{code:randomUUID(),userId:user.id,kind:'court',title:'Last part occupied',courtId:court.id,date:keyDate,time:formatRange(480+duration-15,480+duration),price:1,location:'QA',status:'CONFIRMED'}});
      assert.equal((await request(availabilityPath({durationMinutes:duration}))).value.slots.find((slot:any)=>slot.startMinute===480).available,false);
      if(duration>60){const segments=(await request(availabilityPath({durationMinutes:duration}))).value.segments;assert.equal(segments.find((slot:any)=>slot.startMinute===480&&slot.endMinute===540).available,true,'The first hour remains independently selectable');assert.equal(segments.find((slot:any)=>slot.endMinute===480+duration).available,false,'The occupied final segment is not selectable');}
      assert.equal((await db.$transaction(tx=>replacementSlots(tx,{id:'new-duration-test',time,kind:'private_course',coachId:coachProfile.id},keyDate,court.id))).slots.find(slot=>slot.time===time)?.available,false);
      await db.booking.delete({where:{id:conflict.id}});
      if(duration>60)assert.equal((await request('/member/private-courses','POST',{...input,time:formatRange(480,540)})).status,409);
    }
    await db.privateCourse.update({where:{id:course.id},data:{duration:90}});
  });
  await t.test("auth, duration, and response privacy", async () => {
    assert.equal(
      (await request(availabilityPath(), "GET", undefined, "")).status,
      401,
    );
    assert.equal(
      (await request(availabilityPath({ date: "2026-02-30" }))).status,
      400,
    );
    assert.equal(
      (await request(availabilityPath({ durationMinutes: 60 }))).status,
      409,
    );
    const result = await request(availabilityPath());
    assert.equal(result.status, 200);
    assert.equal(result.value.price, 50000);
    const selected = result.value.slots.find((s: any) => s.startMinute === 480);
    assert.equal(selected.time, input.time);
    assert.equal(selected.available, true);
    assert.equal(selected.userId, undefined);
    assert.equal(result.value.bookings, undefined);
  });
  await t.test("coach availability HTTP authorization, blocking, revision sync and removal", async () => {
    const path = '/coach/availability/blocks';
    const body = { slots: [{ date: keyDate, startMinute: 510, endMinute: 555 }], kind: 'BLOCKED', reason: 'Rest' };
    assert.equal((await request(path, 'POST', body)).status, 403);
    const initialRevision = (await request('/coach/availability/revision')).value.revision;
    const created = await request(path, 'POST', body, coachSession.accessToken);
    assert.equal(created.status, 201, JSON.stringify(created.value));
    const block = created.value[0];
    assert.equal((await request(availabilityPath())).value.slots.find((s: any) => s.startMinute === 480).available, false);
    assert.equal((await request('/member/private-courses', 'POST', input)).status, 409);
    const coachSlotsPath = `/coach/availability/slots?${new URLSearchParams({coachId:coachProfile.id,date:keyDate,durationMinutes:'90'})}`;
    const coachSlots = await request(coachSlotsPath);
    assert.equal(coachSlots.status,200);
    assert.equal(coachSlots.value.slots.find((s:any)=>s.startMinute===480).available,false);
    assert.doesNotMatch(JSON.stringify(coachSlots.value),/Rest/,'Personal block reason is not exposed');
    const offDate = new Date(Date.parse(keyDate)+86400000).toISOString().slice(0,10);
    const off = await request(path,'POST',{slots:[{date:offDate,startMinute:360,endMinute:1320}],kind:'OFF_DUTY',reason:'Rest'},coachSession.accessToken);
    assert.equal(off.status,201);
    const dayQuery = `/coach/availability/days?${new URLSearchParams({coachId:coachProfile.id,start:keyDate,end:offDate,durationMinutes:'90'})}`;
    const daysResponse = await request(dayQuery);
    assert.equal(daysResponse.status,200);
    assert.equal(daysResponse.value.days[0].available,true,'Partial blocks retain dates with a full session remaining');
    assert.equal(daysResponse.value.days[1].available,false,'Full-day off-duty disables date');
    assert.doesNotMatch(JSON.stringify(daysResponse.value),/Rest/);
    await request(`${path}/${off.value[0].id}`,'DELETE',{revision:off.value[0].revision},coachSession.accessToken);
    assert.equal((await request(`${coachSlotsPath}&bookingId=missing`)).status,404);
    const calendar = await request(`/coach/calendar?start=${keyDate}&end=${keyDate}`, 'GET', undefined, coachSession.accessToken);
    assert.equal(calendar.value.blocks[0].id, block.id);
    assert.equal((await request('/coach/availability/revision')).value.revision, initialRevision + 3);
    assert.equal((await request(`${path}/${block.id}`, 'PATCH', {...body, revision: 99}, coachSession.accessToken)).status, 409);
    assert.equal((await request(`${path}/${block.id}`, 'DELETE', {revision: block.revision}, coachSession.accessToken)).status, 204);
    assert.equal((await request(availabilityPath())).value.slots.find((s: any) => s.startMinute === 480).available, true);
  });
  await t.test(
    "coach conflict and court conflict are independent",
    async () => {
      const row = await db.booking.create({
        data: {
          userId: user.id,
          kind: "private_course",
          title: "Other lesson",
          code: randomUUID(),
          courtId: second.id,
          coachId: coachProfile.id,
          date: keyDate,
          time: input.time,
          price: 1,
          location: "QA",
          status: "CONFIRMED",
        },
      });
      let result = await request(availabilityPath());
      let selected = result.value.slots.find((s: any) => s.startMinute === 480);
      assert.equal(selected.coachAvailable, false);
      assert.equal(selected.courtAvailable, true);
      assert.equal(selected.available, false);
      assert.equal(
        (await request("/member/private-courses", "POST", input)).status,
        409,
      );
      await db.booking.update({
        where: { id: row.id },
        data: { courtId: court.id, coachId: coachTwo.id },
      });
      result = await request(availabilityPath());
      selected = result.value.slots.find((s: any) => s.startMinute === 480);
      assert.equal(selected.coachAvailable, true);
      assert.equal(selected.courtAvailable, false);
      assert.equal(selected.available, false);
      await db.booking.delete({ where: { id: row.id } });
    },
  );
  await t.test("24-hour court blocks and malformed time", async () => {
    const block = await db.courtBlock.create({
      data: {
        courtId: court.id,
        date: keyDate,
        start: "08:30",
        end: "09:00",
        title: "Training block",
        type: "reserved",
        active: true,
      },
    });
    const result = await request(availabilityPath());
    assert.equal(
      result.value.slots.find((s: any) => s.startMinute === 480).courtAvailable,
      false,
    );
    assert.equal(
      (await request("/member/private-courses", "POST", input)).status,
      409,
    );
    await db.courtBlock.delete({ where: { id: block.id } });
    assert.equal(
      (
        await request("/member/private-courses", "POST", {
          ...input,
          time: "8:99 AM — 10:29 AM",
        })
      ).status,
      400,
    );
  });
  await t.test(
    "a changed server price requires another explicit review",
    async () => {
      const result = await request("/member/private-courses", "POST", {
        ...input,
        expectedPrice: 49999,
      });
      assert.equal(result.status, 409);
      assert.equal(
        await db.booking.count({ where: { kind: "private_course" } }),
        0,
      );
    },
  );
  let bookingId = "";
  await t.test(
    "concurrent requests reserve at most once and notify both accounts",
    async () => {
      const results = await Promise.all([
        request("/member/private-courses", "POST", input),
        request("/member/private-courses", "POST", input),
      ]);
      assert.equal(
        results.filter((r) => r.status === 201).length,
        1,
        JSON.stringify(results),
      );
      bookingId = results.find((r) => r.status === 201)!.value.booking.id;
      const pending = await db.booking.findUniqueOrThrow({ where: { id: bookingId } });
      assert.ok(Math.abs(pending.reservationExpiresAt!.getTime() - pending.createdAt.getTime() - 3600000) < 1000);

      assert.equal(
        await db.booking.count({
          where: {
            kind: "private_course",
            status: "PENDING_COACH_CONFIRMATION",
          },
        }),
        1,
      );
      assert.equal(
        await db.notification.count({ where: { entityId: bookingId } }),
        4,
      );
      assert.equal(
        (await request(`/member/private-courses/${bookingId}/pay`, "POST", { confirmed: true }))
          .status,
        409,
      );
    },
  );
  await t.test(
    "acceptance gives a fresh one-hour payment window; payment initiation cannot confirm; ownership is enforced",
    async () => {
      assert.equal(
        (
          await request(
            `/coach/private-courses/${bookingId}/decision`,
            "POST",
            { decision: "accept" },
            coachSession.accessToken,
          )
        ).status,
        200,
      );
      const booking = await db.booking.findUniqueOrThrow({
        where: { id: bookingId },
      });
      assert.equal(booking.status, "AWAITING_PAYMENT");
      assert.equal(
        booking.paymentExpiresAt!.getTime() -
          booking.coachAcceptedAt!.getTime(),
        60 * 60 * 1000,
      );
      assert.equal(
        (await request(`/member/private-courses/${bookingId}/pay`, "POST", {}))
          .status,
        400,
      );
      assert.equal(
        (await db.booking.findUniqueOrThrow({ where: { id: bookingId } }))
          .status,
        "AWAITING_PAYMENT",
      );
      assert.equal(
        (
          await request(
            `/member/private-courses/${bookingId}/cancel`,
            "POST",
            {},
            otherSession.accessToken,
          )
        ).status,
        403,
      );
    },
  );
  await t.test(
    "expiry releases both resources and prevents late payment",
    async () => {
      await db.booking.update({
        where: { id: bookingId },
        data: {
          paymentExpiresAt: new Date(Date.now() - 1000),
          reservationExpiresAt: new Date(Date.now() - 1000),
        },
      });
      const result = await request(availabilityPath());
      assert.equal(
        result.value.slots.find((s: any) => s.startMinute === 480).available,
        true,
      );
      assert.equal(
        (await db.booking.findUniqueOrThrow({ where: { id: bookingId } }))
          .status,
        "EXPIRED",
      );
      assert.equal(
        (await request(`/member/private-courses/${bookingId}/pay`, "POST", { confirmed: true }))
          .status,
        409,
      );
      for (const audience of ['admin', 'badminton_fo']) assert.equal(await db.notification.count({
        where: { entityId: bookingId, audience, title: 'Private course payment window expired' },
      }), 1);
      assert.ok(
        (await db.notification.count({
          where: { entityId: bookingId, type: "booking" },
        })) > 2,
      );
    },
  );
  await t.test("coach review expires, notifies all recipients once, and blocks late acceptance", async () => {
    const requested = await request("/member/private-courses", "POST", input);
    assert.equal(requested.status, 201);
    const id = requested.value.booking.id;
    await db.booking.update({ where: { id }, data: { reservationExpiresAt: new Date(Date.now() - 1) } });
    const decision = await request(`/coach/private-courses/${id}/decision`, "POST", { decision: "accept" }, coachSession.accessToken);
    assert.equal(decision.status, 409);
    assert.equal((await db.booking.findUniqueOrThrow({ where: { id } })).status, "EXPIRED");
    const notifications = await db.notification.findMany({ where: { entityId: id, title: { in: ["Private course request expired", "Private course reservation released"] } } });
    assert.equal(notifications.length, 4);
    assert.ok(notifications.some(n => n.userId === user.id));
    assert.ok(notifications.some(n => n.userId === coach.id));
    assert.ok(notifications.some(n => n.audience === "admin"));
    assert.ok(notifications.some(n => n.audience === "badminton_fo"));
    await request(availabilityPath());
    assert.equal(await db.notification.count({ where: { entityId: id } }), 8);
  });
  await t.test("coach rejection releases resources; member cancellation is blocked and staff cancellation remains", async () => {
    const requested = await request("/member/private-courses", "POST", input);
    const id = requested.value.booking.id;
    assert.equal(
      (
        await request(
          `/coach/private-courses/${id}/decision`,
          "POST",
          { decision: "decline" },
          coachSession.accessToken,
        )
      ).status,
      200,
    );
    assert.equal(
      (await request(availabilityPath())).value.slots.find(
        (s: any) => s.startMinute === 480,
      ).available,
      true,
    );
    const next=await request('/member/private-courses','POST',input),nextId=next.value.booking.id;
    const before=await db.booking.findUniqueOrThrow({where:{id:nextId}}),notifications=await db.notification.count();
    assert.equal((await request(`/member/private-courses/${nextId}/cancel`,'POST',{})).status,403);
    assert.equal((await request(`/bookings/${nextId}/status`,'PATCH',{status:'CANCELLED'})).status,403);
    assert.equal((await request(`/bookings/${nextId}`,'PATCH',{status:'CANCELLED'})).status,403);
    assert.equal((await request(`/bookings/${nextId}`,'DELETE')).status,403);
    assert.deepEqual(await db.booking.findUniqueOrThrow({where:{id:nextId}}),before);assert.equal(await db.notification.count(),notifications);
    assert.equal((await request(availabilityPath())).value.slots.find((s:any)=>s.startMinute===480).available,false);
    const cancelled=await request(`/staff/private-courses/bookings/${nextId}/cancel`,'POST',{reason:'Customer confirmed with front desk'},foSession.accessToken);assert.equal(cancelled.status,200,JSON.stringify(cancelled.value));
    assert.equal((await request(availabilityPath())).value.slots.find((s:any)=>s.startMinute===480).available,true);
  });
  await t.test('explicit manual confirmation posts one private-course receipt without a gateway', async () => {
    const requested = await request('/member/private-courses', 'POST', input), id = requested.value.booking.id;
    await request(`/coach/private-courses/${id}/decision`, 'POST', { decision: 'accept' }, coachSession.accessToken);
    const first = await request(`/member/private-courses/${id}/pay`, 'POST', { confirmed: true });
    assert.equal(first.status, 200); assert.equal(first.value.transaction.confirmationMode, 'SIMULATED');
    const retry = await request(`/member/private-courses/${id}/pay`, 'POST', { confirmed: true });
    assert.equal(retry.value.transaction.id, first.value.transaction.id);
    assert.equal((await db.booking.findUniqueOrThrow({ where: { id } })).paymentStatus, 'paid');
  });
  await t.test(
    "package activation and concurrent member check-in debit exactly once",
    async () => {
      const pkg = await db.badmintonPackage.create({
        data: {
          title: "Badminton ten",
          categoryId: (await db.badmintonPackageCategory.upsert({ where: { code: "SOCIAL" }, update: {}, create: { name: "Social", code: "SOCIAL" } })).id,
          sessions: 10,
          validity: 30,
          price: 100000,
          description: "QA sessions",
        },
      });
      const activated = await request(
        `/member/badminton-packages/${pkg.id}/purchase`,
        "POST",
        { requestKey: randomUUID(), confirmed: true },
      );
      assert.equal(activated.status, 201);
      const enrollment = activated.value.enrollment;
      const qrStaff = await db.user.create({ data: { name: 'QR desk', email: 'qr-desk@test.local', role: 'badminton_fo' } });
      const qrSession = await sessions.issue(db, qrStaff, 'database_password', []);
      const issued = await request('/check-in/qr', 'POST', { categoryCode: 'SOCIAL' }, qrSession.accessToken);
      assert.equal(issued.status, 201);
      const secondActivation = await request(`/member/badminton-packages/${pkg.id}/purchase`, 'POST', { requestKey: randomUUID(), confirmed: true });
      assert.equal(secondActivation.status, 201);
      assert.notEqual(secondActivation.value.enrollment.id, enrollment.id);
      assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).sessionsRemaining, 10);
      const renewed = await request(`/badminton/enrollments/${enrollment.id}/renew`, 'POST', { packageId: pkg.id, paymentMethod: 'Cash', employeeName: 'QA Employee' }, qrSession.accessToken);
      assert.equal(renewed.status, 200);
      assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).status, 'inactive');
      assert.equal(await db.badmintonEnrollment.count({ where: { userId: user.id, status: 'active', categoryCode: 'SOCIAL' } }), 2);
      const qrToken = issued.value.token;
      assert.equal(
        (
          await request(
            "/check-in/scan",
            "POST",
            { token: qrToken },
            otherSession.accessToken,
          )
        ).status,
        409,
      );
      const results = await Promise.all([
        request("/check-in/scan", "POST", { token: qrToken }),
        request("/check-in/scan", "POST", { token: qrToken }),
      ]);
      assert.equal(results.filter((r) => r.status === 201).length, 1);
      const active = await db.badmintonEnrollment.findMany({ where: { userId: user.id, categoryCode: 'SOCIAL', status: 'active' } });
      assert.equal(active.reduce((sum, row) => sum + row.sessionsRemaining, 0), 29);
      assert.equal(await db.badmintonCheckIn.count({ where: { enrollmentId: { in: active.map(row => row.id) } } }), 1);
      assert.equal(
        (
          await request("/check-in/scan", "POST", {
            token: qrToken,
          })
        ).status,
        409,
      );
    },
  );
  await t.test('manual package payment snapshots category and preserves active balances', async () => {
    const category = await db.badmintonPackageCategory.create({ data: { name: 'Pathway', code: 'PATHWAY' } });
    const pkg = await db.badmintonPackage.create({ data: { title: 'Paid pathway', categoryId: category.id, price: 100000, sessions: 12, validity: 30, description: '' } });
    const before = await db.badmintonEnrollment.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } });
    const purchase = await db.badmintonPackagePurchase.create({ data: { code: randomUUID(), userId: user.id, packageId: pkg.id, packageName: pkg.title, price: pkg.price, status: 'PENDING' } });
    const body = { resourceType: 'badminton_package', resourceId: purchase.id, confirmed: true };
    assert.equal((await request('/payments/confirm', 'POST', body)).status, 200); assert.equal((await request('/payments/confirm', 'POST', body)).status, 200);
    const enrollment = await db.badmintonEnrollment.findUniqueOrThrow({ where: { purchaseId: purchase.id } });
    assert.equal(enrollment.categoryCode, 'PATHWAY'); assert.equal(enrollment.sessionsRemaining, 12);
    assert.equal(await db.badmintonEnrollment.count({ where: { purchaseId: purchase.id } }), 1);
    assert.deepEqual(await db.badmintonEnrollment.findMany({ where: { id: { in: before.map(e => e.id) } }, orderBy: { id: 'asc' } }), before);
  });
  await t.test('admin catalogue review classifies only unresolved history with an actor audit and no balance changes', async () => {
    const admin = await db.user.create({ data: { name: 'Category reviewer', email: 'category-reviewer@test.local', role: 'admin' } });
    const adminToken = (await sessions.issue(db, admin, 'database_password', [])).accessToken;
    const category = await db.badmintonPackageCategory.findUniqueOrThrow({ where: { code: 'SOCIAL' } });
    const pkg = await db.badmintonPackage.create({ data: { title: 'Legacy review', price: 100000, sessions: 10, validity: 30, description: '' } });
    const enrollment = await db.badmintonEnrollment.create({ data: { studentId: user.id, userId: user.id, studentName: user.name, phone: '', packageId: pkg.id, packageName: pkg.title, sessionsTotal: 10, sessionsRemaining: 4, startDate: '2020-01-01', expiryDate: '2099-01-01' } });
    const visit = await db.badmintonCheckIn.create({ data: { enrollmentId: enrollment.id, date: '2020-01-02', time: '09:00' } });
    assert.equal((await request(`/packages/badminton/${pkg.id}/classify-legacy`, 'POST', { reviewed: true })).status, 403);
    assert.equal((await request(`/packages/badminton/categories/${category.id}`, 'PATCH', { code: 'FOUNDATION' }, adminToken)).status, 400);
    assert.equal((await request(`/packages/badminton/${pkg.id}`, 'PATCH', { categoryId: category.id }, adminToken)).status, 200);
    assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).categoryCode, null);
    const result = await request(`/packages/badminton/${pkg.id}/classify-legacy`, 'POST', { reviewed: true }, adminToken);
    assert.equal(result.status, 200); assert.equal(result.value.enrollments, 1); assert.equal(result.value.checkIns, 1);
    const after = await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } });
    assert.equal(after.categoryCode, 'SOCIAL'); assert.equal(after.sessionsRemaining, 4);
    assert.equal((await db.badmintonCheckIn.findUniqueOrThrow({ where: { id: visit.id } })).categoryCode, 'SOCIAL');
    assert.equal(await db.attendanceModification.count({ where: { bookingId: `enrollment:${enrollment.id}`, actorId: admin.id } }), 1);
    assert.equal((await request(`/packages/badminton/${pkg.id}/classify-legacy`, 'POST', { reviewed: true }, adminToken)).value.enrollments, 0);
    assert.equal((await request(`/packages/badminton/${pkg.id}`, 'DELETE', undefined, adminToken)).status, 204);
    assert.equal((await db.badmintonPackage.findUniqueOrThrow({ where: { id: pkg.id } })).status, 'inactive');
    assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).sessionsRemaining, 4);
    assert.ok(await db.badmintonCheckIn.findUnique({ where: { id: visit.id } }));
    assert.ok(await db.packageSecurityAudit.findFirst({ where: { packageId: pkg.id, success: true }, orderBy: { createdAt: 'desc' } }));
  });
  await t.test(
    "one coach cannot be reserved concurrently on different courts",
    async () => {
      const attempt = { ...input, time: "11:00 AM — 12:30 PM" };
      const results = await Promise.all([
        request("/member/private-courses", "POST", attempt),
        request("/member/private-courses", "POST", {
          ...attempt,
          courtId: second.id,
        }),
      ]);
      assert.equal(results.filter((r) => r.status === 201).length, 1);
      assert.equal(results.filter((r) => r.status === 409).length, 1);
    },
  );
  await t.test('mobile history pages and coach counts preserve ownership and exclude history from upcoming',async()=>{
    const profile=await db.coach.findUniqueOrThrow({where:{userId:coach.id}});
    await db.booking.createMany({data:Array.from({length:25},(_,i)=>({code:`REFINEMENT-${i}`,userId:user.id,kind:'private_course',title:`History ${i}`,date:'2020-01-01',time:'8:00 AM — 9:00 AM',location:'Arena',price:20000,status:'COMPLETED' as const,paymentStatus:'paid' as const,coachId:profile.id}))});
    const one=await request('/bookings?page=1&limit=20&kind=private_course&group=past'),two=await request('/bookings?page=2&limit=20&kind=private_course&group=past');
    assert.equal(one.status,200);assert.equal(one.value.data.length,20);assert(one.value.pagination.total>=25);assert.equal(one.value.appliedGroup,'past');
    assert(one.value.data.every((b:any)=>b.userId===user.id));assert(!one.value.data.some((b:any)=>two.value.data.some((other:any)=>other.id===b.id)));
    const other=await request('/bookings?page=1&group=past','GET',undefined,otherSession.accessToken);assert.equal(other.value.data.length,0);
    const coachHistory=await request('/staff/private-courses/bookings?page=1&group=history','GET',undefined,coachSession.accessToken);assert.equal(coachHistory.status,200);assert.equal(coachHistory.value.data.length,20);assert(coachHistory.value.data.every((b:any)=>b.coachId===profile.id));
    const summary=await request('/staff/private-courses/summary','GET',undefined,coachSession.accessToken);assert.equal(summary.status,200);assert(summary.value.upcoming<25);
  });

});
