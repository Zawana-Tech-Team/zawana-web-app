import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient, type Doctor, type Role } from '@prisma/client';
import { createSessionService } from '../src/services/authSession.js';

test('clinic appointment validation preserves scheduling, authorization and historical conflicts', { timeout: 45_000 }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'zawana-clinic-validation-'));
  const file = join(directory, 'test.db'), url = `file:${file}`;
  const db = new PrismaClient({ datasources: { db: { url } } });
  let child: ReturnType<typeof spawn> | undefined;
  t.after(async () => {
    try {
      if (child?.pid && child.exitCode === null && child.signalCode === null) {
        const stopped = new Promise(resolve => child!.once('close', resolve));
        child.kill(); await stopped;
      }
    } finally {
      await db.$disconnect();
      rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
  const sql = new DatabaseSync(file), migrations = new URL('../prisma/migrations/', import.meta.url);
  try {
    for (const name of readdirSync(migrations).filter(name => /^\d/.test(name)).sort()) {
      sql.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'));
    }
  } finally { sql.close(); }
  const sessions = createSessionService(db);
  const actor = async (role: Role) => {
    const user = await db.user.create({ data: { name: `Synthetic ${role}`, email: `${randomUUID()}@clinic.invalid`, role } });
    return { user, token: (await sessions.issue(db, user, 'database_password', [])).accessToken };
  };
  const member = await actor('member'), clinic = await actor('clinic_fo'), admin = await actor('admin');
  const doctor = await actor('doctor'), otherDoctor = await actor('doctor');
  const profiles: Doctor[] = [];
  for (const account of [doctor, otherDoctor]) {
    const profile = await db.doctor.create({ data: { userId: account.user.id } });
    profiles.push(profile);
    for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
      await db.schedule.create({ data: { person: account.user.name, role: 'doctor', doctorId: profile.id, day, start: '06:00', end: '21:00' } });
    }
  }
  const portServer = createServer();
  await new Promise<void>(resolve => portServer.listen(0, '127.0.0.1', resolve));
  const address = portServer.address(); assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  await new Promise<void>(resolve => portServer.close(() => resolve()));
  child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, AUTH_MODE: 'database', NODE_ENV: 'test', JWT_SECRET: 'synthetic-clinic-validation-secret-at-least-32-characters', PORT: String(address.port), CLIENT_URL: origin, PUSH_WORKER_ENABLED: 'false', NATIVE_PUSH_ENABLED: 'false' },
    stdio: 'ignore',
  });
  let ready = false;
  for (let attempt = 0; attempt < 200; attempt++) {
    if (child.exitCode !== null) throw new Error('Isolated clinic backend exited before readiness.');
    if (await fetch(`${origin}/api/health`).then(response => response.ok).catch(() => false)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Isolated clinic backend must become ready.');
  const input = { userId: member.user.id, doctorId: profiles[0].id, date: '2099-06-10', time: '7:30 AM', type: 'Physiotherapy', price: 45000 };
  const request = async (body: Record<string, unknown>, token = clinic.token) => {
    const response = await fetch(`${origin}/api/appointments`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, value: await response.json() };
  };

  await t.test('impossible calendar dates are rejected before any appointment is created', async () => {
    const before = await db.appointment.count();
    for (const date of ['2099-02-29', '2099-04-31', '2099-00-12', '2099-13-01', '2099-02-30', '2099-6-10']) {
      assert.equal((await request({ ...input, date })).status, 400, date);
    }
    assert.equal(await db.appointment.count(), before);
  });
  await t.test('overflowed minutes and invalid 12/24-hour clocks cannot be normalized into valid bookings', async () => {
    const before = await db.appointment.count();
    for (const time of ['6:90 AM', '7:60 AM', '0:00 PM', '13:00 AM', '14:00 AM', '24:00', '12:99 PM', '7:3 AM']) {
      assert.equal((await request({ ...input, time })).status, 400, time);
    }
    assert.equal(await db.appointment.count(), before);
  });
  await t.test('valid 12/24-hour input, leap days and the existing payment fields remain compatible', async () => {
    const cases = [
      { date: '2099-06-11', time: '6:00 AM' },
      { date: '2099-06-12', time: ' 10:30 am ' },
      { date: '2099-06-13', time: '13:00' },
      { date: '2099-06-14', time: '8:00 PM' },
      { date: '2100-03-01', time: '12:00 PM' },
      { date: '2104-02-29', time: '07:30' },
    ];
    for (const schedule of cases) {
      const result = await request({ ...input, ...schedule, paymentStatus: 'paid', notes: 'Synthetic note' }, admin.token);
      assert.equal(result.status, 201);
      assert.equal(result.value.date, schedule.date);
      assert.equal(result.value.time, schedule.time);
      assert.equal(result.value.userId, member.user.id);
      assert.equal(result.value.doctorId, profiles[0].id);
      assert.equal(result.value.paymentStatus, 'pending');
      assert.equal(result.value.price, input.price);
      assert.equal(result.value.notes, 'Synthetic note');
      assert.equal(result.value.user.id, member.user.id);
      assert.equal(result.value.doctorProfile.user.id, doctor.user.id);
    }
    assert.equal((await request({ ...input, date: '2100-02-29' })).status, 400);
  });
  await t.test('hours, half-hour starts, schedules, ownership and overlapping appointments retain existing rules', async () => {
    for (const time of ['5:30 AM', '7:15 AM', '8:30 PM']) assert.equal((await request({ ...input, time })).status, 400);
    assert.equal((await request({ ...input, date: '2000-01-01' })).status, 400);
    assert.equal((await request(input, member.token)).status, 403);
    assert.equal((await request(input, '')).status, 401);
    const own = await request({ ...input, doctorId: profiles[0].id }, otherDoctor.token);
    assert.equal(own.status, 201);
    assert.equal(own.value.doctorId, profiles[1].id);
    assert.equal((await request({ ...input, time: '07:30' })).status, 201);
    assert.equal((await request({ ...input, time: '8:00 AM' })).status, 409);
    const date = '2099-06-15';
    await db.schedule.updateMany({ where: { doctorId: profiles[0].id }, data: { active: false } });
    assert.equal((await request({ ...input, date })).status, 409);
    await db.schedule.updateMany({ where: { doctorId: profiles[0].id }, data: { active: true } });
  });
  await t.test('historical overflowed clock values still block the same interpreted appointment time', async () => {
    const date = '2099-06-16';
    await db.appointment.create({ data: { userId: member.user.id, doctorId: profiles[0].id, doctor: doctor.user.name, patient: member.user.name, date, time: '6:90 AM', type: input.type } });
    assert.equal((await request({ ...input, date, time: '07:30' })).status, 409);
    assert.equal((await db.appointment.findFirstOrThrow({ where: { date } })).time, '6:90 AM');
  });
});
