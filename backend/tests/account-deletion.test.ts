import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { PrismaClient, type Role } from '@prisma/client';
import type { UserRecord } from 'firebase-admin/auth';
import { createHybridAuth } from '../src/modules/auth/hybrid.service.js';
import { credentialHash } from '../src/services/authSession.js';
import { createAccountDeletionService } from '../src/services/accountDeletion.js';
import { createAuthRouter } from '../src/routes/auth.js';
import { savePushSubscription } from '../src/services/browserPush.js';

async function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'zawana-account-removal-')), file = join(directory, 'test.db');
  const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
  t.after(async () => { await db.$disconnect(); rmSync(directory, { recursive: true, force: true }); });
  const sql = new DatabaseSync(file), migrations = new URL('../prisma/migrations/', import.meta.url);
  try {
    for (const name of readdirSync(migrations).filter(name => /^\d/.test(name)).sort()) sql.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'));
  } finally { sql.close(); }
  const identities = new Map<string, UserRecord>(), deleted: string[] = [], read: string[] = [];
  let failUid = '', actors = 0;
  const provider = {
    getUser: async (uid: string) => { read.push(uid); const record = identities.get(uid); if (!record) throw Object.assign(new Error('Synthetic missing identity'), { code: 'auth/user-not-found' }); return record; },
    deleteUser: async (uid: string) => {
      deleted.push(uid);
      if (uid === failUid) throw Object.assign(new Error('Synthetic provider detail must remain private'), { code: 'auth/internal-error' });
      if (!identities.delete(uid)) throw Object.assign(new Error('Synthetic missing identity'), { code: 'auth/user-not-found' });
    },
  };
  const service = createAccountDeletionService(db, { provider: () => provider });
  const auth = createHybridAuth({ db, getIdentity: provider.getUser });
  const actor = async (role: Role = 'member', apple = false) => {
    const uid = `synthetic-${randomUUID()}`, email = `${randomUUID()}@removal.invalid`, phone = `099${String(++actors).padStart(7, '0')}`;
    identities.set(uid, { uid, providerData: [{ providerId: apple ? 'apple.com' : 'password' }] } as UserRecord);
    const user = await db.user.create({ data: { name: `Synthetic ${role}`, role, email, phone, avatar: 'https://images.invalid/synthetic-profile.webp', passwordHash: 'synthetic-password-hash', firebaseUid: uid } });
    await db.authIdentity.createMany({ data: [{ userId: user.id, kind: 'firebase', value: uid }, { userId: user.id, kind: 'email', value: email }, { userId: user.id, kind: 'phone', value: phone }] });
    const session = await auth.session.issue(db, user, 'database_password', []);
    return { user, session, token: session.accessToken, uid };
  };
  const app = express(); app.use(express.json()); app.use('/api/auth', createAuthRouter(auth, auth.session, db, service));
  app.use((_req, res) => res.status(404).json({ message: 'Route not found' }));
  app.use((error: { name?: string; statusCode?: number; code?: string; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error.name === 'ZodError' ? 400 : error.statusCode || 500;
    res.status(status).json({ code: error.code || 'INTERNAL_ERROR', message: status < 500 ? error.message : 'Synthetic request failed.' });
  });
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const request = async (path: string, token: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/auth${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, value: await response.json() };
  };
  return { db, service, auth, actor, request, identities, deleted, read, fail: (uid: string) => { failUid = uid; } };
}

test('account removal requires current ownership, confirmation and a recent session before provider work', async t => {
  const f = await fixture(t), member = await f.actor(), other = await f.actor(), admin = await f.actor('admin', true);
  assert.equal((await f.request('/account-deletion', '')).status, 401);
  assert.equal((await f.request('/account', member.token, { confirmation: 'DELETE', userId: other.user.id }, 'DELETE')).status, 400);
  assert.equal((await f.request('/account', member.token, {}, 'DELETE')).status, 400);
  assert.equal((await f.request('/account', member.token, { confirmation: 'delete' }, 'DELETE')).status, 400);
  assert.equal((await f.request('/account-deletion', admin.token)).status, 409);
  assert.equal((await f.request('/account', admin.token, { confirmation: 'DELETE' }, 'DELETE')).status, 409);
  assert.equal(f.read.length, 0); assert.equal(f.deleted.length, 0);
  await f.db.authSession.update({ where: { accessHash: credentialHash(member.token) }, data: { authenticatedAt: new Date(Date.now() - 360_000) } });
  for (const result of [await f.request('/account-deletion', member.token), await f.request('/account', member.token, { confirmation: 'DELETE' }, 'DELETE')]) {
    assert.equal(result.status, 403); assert.equal(result.value.code, 'RECENT_AUTH_REQUIRED');
  }
  assert.equal(f.deleted.length, 0);
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).active, true);
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: other.user.id } })).active, true);
});

test('Apple deletion plans enumerate only the authenticated account and do not revoke identities', async t => {
  const f = await fixture(t), member = await f.actor(), other = await f.actor('member', true), linked = `apple-${randomUUID()}`;
  f.identities.set(linked, { uid: linked, providerData: [{ providerId: 'apple.com' }] } as UserRecord);
  await f.db.authIdentity.createMany({ data: [{ userId: member.user.id, kind: 'firebase', value: linked }, { userId: member.user.id, kind: 'apple', value: linked }] });
  const response = await f.request(`/account-deletion?userId=${other.user.id}`, member.token);
  assert.equal(response.status, 200); assert.deepEqual(response.value, { appleUids: [linked] });
  assert.equal(f.deleted.length, 0); assert.ok(!f.read.includes(other.uid));
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).active, true);
});

test('removal clears profile, identities and device access while preserving operational history byte for byte', async t => {
  const f = await fixture(t), member = await f.actor('coach'), other = await f.actor();
  const secondSession = await f.auth.session.issue(f.db, member.user, 'database_password', []);
  const session = await f.db.authSession.findUniqueOrThrow({ where: { accessHash: credentialHash(member.token) } });
  const coach = await f.db.coach.create({ data: { userId: member.user.id, name: member.user.name, phone: member.user.phone!, email: member.user.email, specialty: 'Synthetic profile', imageUrl: member.user.avatar } });
  const doctor = await f.db.doctor.create({ data: { userId: member.user.id, phone: member.user.phone!, specialty: 'Synthetic profile' } });
  await f.db.deskCustomerContact.create({ data: { userId: member.user.id, phone: member.user.phone! } });
  await f.db.nativePushDevice.create({ data: { id: randomUUID(), userId: member.user.id, sessionId: session.id, secretHash: 'a'.repeat(64), binding: randomUUID(), token: `ExpoPushToken[${randomUUID()}]`, platform: 'android', projectId: randomUUID() } });
  await f.db.browserPushSubscription.create({ data: { userId: member.user.id, endpoint: `https://push.invalid/${member.user.id}`, p256dh: 'synthetic', auth: 'synthetic' } });
  const booking = await f.db.booking.create({ data: { userId: member.user.id, coachId: coach.id, code: randomUUID(), kind: 'private_course', title: 'Historical booking', date: '2026-12-01', time: '10:00 AM — 11:00 AM', location: 'Arena', price: 50000, paymentStatus: 'paid', status: 'COMPLETED' } });
  await f.db.bookingAttendance.create({ data: { bookingId: booking.id, recordedById: other.user.id } });
  await f.db.transaction.create({ data: { userId: member.user.id, date: '2026-12-01', customer: member.user.name, business: 'Badminton', item: 'Historical record', amount: 50000, discount: 0, tax: 0, finalAmount: 50000, paymentMethod: 'Cash', staff: 'Historical employee', status: 'paid' } });
  const enrollment = await f.db.badmintonEnrollment.create({ data: { userId: member.user.id, studentId: member.user.id, studentName: member.user.name, phone: member.user.phone!, packageId: 'historical-package', packageName: 'Historical package', sessionsTotal: 5, sessionsRemaining: 4, startDate: '2026-12-01', expiryDate: '2026-12-31' } });
  await f.db.badmintonCheckIn.create({ data: { enrollmentId: enrollment.id, date: '2026-12-01', time: '10:00', sessionsUsed: 1 } });
  await f.db.appointment.create({ data: { userId: member.user.id, doctorId: doctor.id, patient: member.user.name, doctor: 'Historical doctor', date: '2026-12-01', time: '12:00', type: 'Historical assessment', price: 45000, paymentStatus: 'paid' } });
  const history = async () => JSON.stringify(await Promise.all([f.db.booking.findMany(), f.db.bookingAttendance.findMany(), f.db.transaction.findMany(), f.db.badmintonEnrollment.findMany(), f.db.badmintonCheckIn.findMany(), f.db.appointment.findMany()]));
  const before = await history(), otherBefore = await f.db.user.findUniqueOrThrow({ where: { id: other.user.id } });
  const result = await f.request('/account', member.token, { confirmation: 'DELETE' }, 'DELETE');
  assert.equal(result.status, 200); assert.deepEqual(result.value, { deleted: true, cleanupPending: false });
  assert.equal(await history(), before);
  assert.deepEqual(await f.db.user.findUniqueOrThrow({ where: { id: other.user.id } }), otherBefore);
  const removed = await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } });
  assert.equal(removed.id, member.user.id); assert.equal(removed.active, false); assert.ok(removed.deletedAt);
  assert.equal(removed.name, 'Deleted account'); assert.equal(removed.email, `deleted-${member.user.id}@accounts.invalid`);
  for (const field of ['firebaseUid', 'passwordHash', 'phone', 'avatar', 'membership', 'lastLoginAt'] as const) assert.equal(removed[field], null);
  assert.equal(await f.db.authIdentity.count({ where: { userId: member.user.id } }), 0);
  assert.equal(await f.db.authRefreshToken.count({ where: { session: { userId: member.user.id } } }), 0);
  assert.equal(await f.db.authSession.count({ where: { userId: member.user.id, revokedAt: null } }), 0);
  assert.equal((await f.db.authSession.findUniqueOrThrow({ where: { id: session.id } })).proofs, '[]');
  assert.equal(await f.db.nativePushDevice.count({ where: { userId: member.user.id } }), 0);
  assert.equal(await f.db.browserPushSubscription.count({ where: { userId: member.user.id } }), 0);
  assert.equal(await f.db.deskCustomerContact.count({ where: { userId: member.user.id } }), 0);
  assert.deepEqual(await f.db.coach.findUnique({ where: { id: coach.id }, select: { name: true, email: true, phone: true, imageUrl: true, status: true } }), { name: 'Deleted coach', email: '', phone: '', imageUrl: null, status: 'inactive' });
  assert.deepEqual(await f.db.doctor.findUnique({ where: { id: doctor.id }, select: { phone: true, specialty: true, status: true } }), { phone: '', specialty: '', status: 'inactive' });
  for (const token of [member.token, secondSession.accessToken]) assert.equal((await f.request('/me', token)).status, 401);
  assert.equal((await f.request('/refresh', '', { refreshToken: member.session.refreshToken })).status, 401);
  assert.equal((await f.request('/me', other.token)).status, 200);
  assert.deepEqual(f.deleted, [member.uid]);
});

test('provider failure leaves a discoverable closed account and administrator-only retry completes removal', async t => {
  const f = await fixture(t), member = await f.actor(), other = await f.actor(), admin = await f.actor('admin');
  f.fail(member.uid);
  const response = await f.request('/account', member.token, { confirmation: 'DELETE' }, 'DELETE');
  assert.equal(response.status, 202); assert.deepEqual(response.value, { deleted: true, cleanupPending: true });
  const pending = await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } });
  assert.equal(pending.active, false); assert.equal(pending.name, 'Deleted account'); assert.equal(pending.phone, null);
  assert.equal(pending.firebaseUid, member.uid);
  assert.ok(await f.db.authIdentity.count({ where: { userId: member.user.id } }));
  assert.equal((await f.request('/me', member.token)).status, 401);
  assert.equal((await f.request('/account-deletions', other.token)).status, 403);
  assert.equal((await f.request(`/account-deletions/${member.user.id}/retry`, other.token, {})).status, 403);
  const list = await f.request('/account-deletions', admin.token);
  assert.equal(list.status, 200); assert.equal(list.value.data[0].id, member.user.id);
  for (const privateValue of [member.uid, member.user.email, member.user.phone!]) assert.ok(!JSON.stringify(list.value).includes(privateValue));
  assert.equal((await f.request(`/account-deletions/${other.user.id}/retry`, admin.token, {})).status, 409);
  assert.ok(!f.deleted.includes(other.uid));
  f.fail('');
  const retry = await f.request(`/account-deletions/${member.user.id}/retry`, admin.token, {});
  assert.equal(retry.status, 200); assert.equal(retry.value.cleanupPending, false);
  assert.equal((await f.request('/account-deletions', admin.token)).value.data.length, 0);
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).firebaseUid, null);
  assert.equal(await f.db.authIdentity.count({ where: { userId: member.user.id } }), 0);
  const calls = f.deleted.length;
  assert.equal((await f.request(`/account-deletions/${member.user.id}/retry`, admin.token, {})).status, 200);
  assert.equal(f.deleted.length, calls);
});

test('a failed local closure changes no profile/access/history and never calls the provider', async t => {
  const f = await fixture(t), member = await f.actor();
  const before = await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } });
  await f.db.$executeRawUnsafe(`CREATE TRIGGER account_closure_failure BEFORE UPDATE ON "User" WHEN NEW."name" = 'Deleted account' BEGIN SELECT RAISE(ABORT, 'Synthetic closure failure'); END`);
  const result = await f.request('/account', member.token, { confirmation: 'DELETE' }, 'DELETE');
  assert.equal(result.status, 500); assert.equal(f.deleted.length, 0);
  assert.deepEqual(await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } }), before);
  assert.equal((await f.request('/me', member.token)).status, 200);
  assert.equal(await f.db.authSecurityEvent.count({ where: { userId: member.user.id, kind: 'account_deletion_requested' } }), 0);
});

test('completed external deletion followed by local cleanup failure remains retryable and treats missing provider users as complete', async t => {
  const f = await fixture(t), member = await f.actor(), admin = await f.actor('admin');
  await f.db.$executeRawUnsafe(`CREATE TRIGGER account_cleanup_failure BEFORE DELETE ON "AuthIdentity" BEGIN SELECT RAISE(ABORT, 'Synthetic cleanup failure'); END`);
  const result = await f.request('/account', member.token, { confirmation: 'DELETE' }, 'DELETE');
  assert.equal(result.status, 202); assert.equal(result.value.cleanupPending, true);
  assert.ok(!f.identities.has(member.uid));
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).active, false);
  await f.db.$executeRawUnsafe('DROP TRIGGER account_cleanup_failure');
  assert.equal((await f.request(`/account-deletions/${member.user.id}/retry`, admin.token, {})).status, 200);
  assert.equal(await f.db.authIdentity.count({ where: { userId: member.user.id } }), 0);
});

test('conflicting identity ownership stops removal before profile or provider changes', async t => {
  const f = await fixture(t), member = await f.actor(), other = await f.actor();
  await f.db.authIdentity.create({ data: { userId: other.user.id, kind: 'apple', value: member.uid } });
  assert.equal((await f.request('/account-deletion', member.token)).status, 409);
  assert.equal((await f.request('/account', member.token, { confirmation: 'DELETE' }, 'DELETE')).status, 409);
  assert.equal(f.deleted.length, 0); assert.equal(f.read.length, 0);
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).active, true);
});

test('concurrent cleanup retries are idempotent and cannot initiate removal of an admin-closed account', async t => {
  const f = await fixture(t), member = await f.actor(), other = await f.actor();
  f.fail(member.uid); await f.service.remove(member.user.id); f.fail('');
  const results = await Promise.all([f.service.retry(member.user.id), f.service.retry(member.user.id)]);
  assert.ok(results.every(result => result.deleted && !result.cleanupPending));
  assert.equal(await f.db.authSecurityEvent.count({ where: { userId: member.user.id, kind: 'account_deletion_completed' } }), 1);
  await f.db.user.update({ where: { id: other.user.id }, data: { active: false, deletedAt: new Date() } });
  const before = f.deleted.length;
  await assert.rejects(f.service.retry(other.user.id), { statusCode: 409 });
  assert.equal(f.deleted.length, before);
});

test('pending removals paginate at 100 records and exclude completed requests', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 102; index++) {
    const id = `synthetic-closed-${String(index).padStart(3, '0')}`;
    await f.db.user.create({ data: { id, name: 'Deleted account', email: `${id}@accounts.invalid`, active: false, deletedAt: new Date() } });
    await f.db.authSecurityEvent.create({ data: { userId: id, kind: 'account_deletion_requested' } });
  }
  await f.db.authSecurityEvent.create({ data: { userId: 'synthetic-closed-000', kind: 'account_deletion_completed' } });
  const first = await f.service.pending(); assert.equal(first.data.length, 100); assert.ok(first.nextCursor);
  const last = await f.service.pending(first.nextCursor!); assert.equal(last.data.length, 1); assert.equal(last.nextCursor, null);
  assert.equal(new Set([...first.data, ...last.data].map(row => row.id)).size, 101);
  assert.ok(!first.data.some(row => row.id === 'synthetic-closed-000'));
});

test('partial linked-identity deletion retains reservations and retries already-missing identities safely', async t => {
  const f = await fixture(t), member = await f.actor(), linked = `linked-${randomUUID()}`;
  f.identities.set(linked, { uid: linked, providerData: [{ providerId: 'apple.com' }] } as UserRecord);
  await f.db.authIdentity.create({ data: { userId: member.user.id, kind: 'apple', value: linked } });
  f.fail(linked);
  assert.deepEqual(await f.service.remove(member.user.id), { deleted: true, cleanupPending: true });
  assert.ok(!f.identities.has(member.uid)); assert.ok(f.identities.has(linked));
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).firebaseUid, member.uid);
  assert.equal((await f.db.authIdentity.findUniqueOrThrow({ where: { kind_value: { kind: 'apple', value: linked } } })).userId, member.user.id);
  f.fail('');
  assert.deepEqual(await f.service.retry(member.user.id), { deleted: true, cleanupPending: false });
  assert.ok(!f.identities.has(linked));
  assert.equal(await f.db.authIdentity.count({ where: { userId: member.user.id } }), 0);
});

test('a status-read outage after local commit still reports accepted removal and leaves a recoverable request', async t => {
  const f = await fixture(t), member = await f.actor();
  let closed = false;
  const unavailable = f.db.$extends({ query: { user: {
    update: async ({ args, query }) => { const result = await query(args); if (args.data.name === 'Deleted account') closed = true; return result; },
    findUnique: async ({ args, query }) => { if (closed) throw new Error('Synthetic status store unavailable'); return query(args); },
  } } });
  const service = createAccountDeletionService(unavailable as unknown as PrismaClient, { provider: () => { throw new Error('Must not reach the provider before the failed status read'); } });
  assert.deepEqual(await service.remove(member.user.id), { deleted: true, cleanupPending: true });
  assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).active, false);
  assert.equal(f.deleted.length, 0);
  assert.deepEqual(await f.service.retry(member.user.id), { deleted: true, cleanupPending: false });
});

test('closed accounts cannot recreate browser device credentials from a previously authenticated actor', async t => {
  const f = await fixture(t), member = await f.actor();
  const names = ['PUSH_VAPID_PUBLIC_KEY', 'PUSH_VAPID_PRIVATE_KEY', 'PUSH_VAPID_SUBJECT'] as const;
  const previous = names.map(name => process.env[name]);
  t.after(() => names.forEach((name, index) => { if (previous[index] === undefined) delete process.env[name]; else process.env[name] = previous[index]; }));
  const issuer = createECDH('prime256v1'); issuer.generateKeys();
  process.env.PUSH_VAPID_PUBLIC_KEY = issuer.getPublicKey().toString('base64url');
  process.env.PUSH_VAPID_PRIVATE_KEY = issuer.getPrivateKey().toString('base64url');
  process.env.PUSH_VAPID_SUBJECT = 'mailto:synthetic@removal.invalid';
  const device = createECDH('prime256v1'); device.generateKeys();
  const input = { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, keys: { p256dh: device.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } };
  await f.service.remove(member.user.id);
  await assert.rejects(savePushSubscription(f.db, member.user, input), { statusCode: 403, code: 'PUSH_UNAUTHORIZED' });
  assert.equal(await f.db.browserPushSubscription.count({ where: { userId: member.user.id } }), 0);
});

test('cleanup discovery and retries reject missing and stale administrator sessions before provider work', async t => {
  const f = await fixture(t), admin = await f.actor('admin'), member = await f.actor();
  assert.equal((await f.request('/account-deletions', '')).status, 401);
  assert.equal((await f.request(`/account-deletions/${member.user.id}/retry`, '', {})).status, 401);
  await f.db.authSession.update({ where: { accessHash: credentialHash(admin.token) }, data: { authenticatedAt: new Date(Date.now() - 360_000) } });
  for (const result of [await f.request('/account-deletions', admin.token), await f.request(`/account-deletions/${member.user.id}/retry`, admin.token, {})]) {
    assert.equal(result.status, 403); assert.equal(result.value.code, 'RECENT_AUTH_REQUIRED');
  }
  assert.equal(f.deleted.length, 0); assert.equal((await f.db.user.findUniqueOrThrow({ where: { id: member.user.id } })).active, true);
});
