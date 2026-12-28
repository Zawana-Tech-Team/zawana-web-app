import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient, type Role, type User } from '@prisma/client';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Request } from 'express';
import bcrypt from 'bcryptjs';
import { createHybridAuth } from '../src/modules/auth/hybrid.service.js';
import { createSessionService } from '../src/services/authSession.js';
import { completeFirebaseProfile } from '../src/modules/auth/auth.service.js';

async function database(t: TestContext, beforeCleanup: () => Promise<void> = async () => {}) {
  const directory = mkdtempSync(join(tmpdir(), 'zawana-closure-guards-'));
  const file = join(directory, 'test.db'), url = `file:${file}`;
  const db = new PrismaClient({ datasources: { db: { url } } });
  t.after(async () => {
    await beforeCleanup();
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const sqlite = new DatabaseSync(file), migrations = new URL('../prisma/migrations/', import.meta.url);
  try {
    for (const name of readdirSync(migrations).filter(name => /^\d/.test(name)).sort()) {
      sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'));
    }
  } finally { sqlite.close(); }
  return { db, url };
}

const account = (db: PrismaClient, role: Role = 'member') => db.user.create({ data: {
  name: `Synthetic ${role}`, email: `${randomUUID()}@closure.invalid`, phone: '09123456789', role,
} });
const proof = (uid: string, email: string) => ({ uid, email, email_verified: true, firebase: { sign_in_provider: 'google.com', identities: {} } }) as DecodedIdToken;

test('identity bindings recheck current account state within their transaction', async t => {
  const { db } = await database(t), user = await account(db), service = createHybridAuth({ db });
  const claims = proof('synthetic-active-uid', user.email);
  await db.$transaction(tx => service.bindClaims(tx, user, claims));
  await db.$transaction(tx => service.bindClaims(tx, user, claims));
  assert.equal(await db.authIdentity.count({ where: { userId: user.id } }), 3);
  const other = await account(db);
  await assert.rejects(db.$transaction(tx => service.bindClaims(tx, other, claims)), { code: 'IDENTITY_CONFLICT', statusCode: 409 });

  await db.user.update({ where: { id: user.id }, data: { active: false } });
  await assert.rejects(db.$transaction(tx => service.bindClaims(tx, user, proof('synthetic-inactive-uid', 'inactive@closure.invalid'))), { code: 'ACCOUNT_UNAVAILABLE', statusCode: 403 });
  await db.user.update({ where: { id: user.id }, data: { deletedAt: new Date(), name: 'Deleted account', phone: null, avatar: null } });
  const before = await db.authIdentity.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } });
  await assert.rejects(db.$transaction(tx => service.bindClaims(tx, user, proof('synthetic-closed-uid', 'closed@closure.invalid'))), { code: 'ACCOUNT_UNAVAILABLE', statusCode: 403 });
  assert.deepEqual(await db.authIdentity.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } }), before);
  const closed = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(closed.name, 'Deleted account'); assert.equal(closed.phone, null);
});

test('legacy profile completion respects alias reservations and current external proof', async t => {
  const { db } = await database(t);
  const req = { headers: { authorization: 'Bearer synthetic-profile-proof' } } as Request;
  const input = { name: 'Synthetic new profile', phone: '+959421234567' };
  await t.test('pending noncanonical provider aliases cannot create a second profile', async () => {
    for (const kind of ['firebase', 'google', 'apple', 'phone_uid']) {
      const owner = await account(db), uid = `synthetic-reserved-${kind}-${randomUUID()}`;
      await db.user.update({ where: { id: owner.id }, data: { active: false, deletedAt: new Date(), name: 'Deleted account', email: `deleted-${owner.id}@accounts.invalid`, firebaseUid: `different-${randomUUID()}` } });
      await db.authIdentity.create({ data: { userId: owner.id, kind, value: uid } });
      const before = await db.user.count(); let sessions = 0;
      await assert.rejects(completeFirebaseProfile(req, input, {
        db, verify: async () => proof(uid, `fresh-${randomUUID()}@closure.invalid`),
        webSession: async () => { sessions++; throw new Error('A closed alias must not reach session creation.'); },
      }), { statusCode: 403 });
      assert.equal(await db.user.count(), before);
      assert.equal(sessions, 0);
      assert.equal((await db.authIdentity.findUniqueOrThrow({ where: { kind_value: { kind, value: uid } } })).userId, owner.id);
    }
  });
  await t.test('a provider proof removed after its initial check creates neither a profile nor session', async () => {
    const before = await db.user.count(); let verified = 0, sessions = 0;
    const claims = proof(`synthetic-removed-${randomUUID()}`, `removed-${randomUUID()}@closure.invalid`);
    await assert.rejects(completeFirebaseProfile(req, input, {
      db, verify: async () => { if (++verified > 1) throw Object.assign(new Error('Synthetic removed provider account'), { code: 'INVALID_PROOF', statusCode: 401 }); return claims; },
      webSession: async () => { sessions++; throw new Error('Removed proof must not create a session.'); },
    }), { code: 'INVALID_PROOF', statusCode: 401 });
    assert.equal(verified, 2); assert.equal(sessions, 0); assert.equal(await db.user.count(), before);
  });
  await t.test('new profiles claim their identity atomically and existing profiles retain their fields', async () => {
    const uid = `synthetic-new-${randomUUID()}`, claims = proof(uid, `new-${randomUUID()}@closure.invalid`);
    let verified = 0, sessions = 0;
    const dependencies = {
      db, verify: async () => { verified++; return claims; },
      webSession: async () => {
        sessions++;
        const user = await db.user.findUniqueOrThrow({ where: { firebaseUid: uid } });
        return createSessionService(db).issue(db, user, 'web_google.com', []);
      },
    };
    const created = await completeFirebaseProfile(req, input, dependencies);
    assert.equal(verified, 2); assert.equal(sessions, 1);
    assert.equal(created.user.name, input.name);
    assert.equal((await db.authIdentity.findUniqueOrThrow({ where: { kind_value: { kind: 'firebase', value: uid } } })).userId, created.user.id);
    const before = await db.user.count(); verified = 0;
    const retained = await completeFirebaseProfile(req, { ...input, name: 'Must not overwrite existing profile' }, dependencies);
    assert.equal(retained.user.id, created.user.id); assert.equal(retained.user.name, input.name);
    assert.equal(verified, 1); assert.equal(await db.user.count(), before);
  });
  await t.test('existing email ownership and incomplete mobile registration still require their original flow', async () => {
    const owner = await account(db), before = await db.user.count();
    const dependencies = {
      db, verify: async () => proof(`synthetic-unlinked-${randomUUID()}`, owner.email),
      webSession: async () => { throw new Error('Unlinked identity must not create a session.'); },
    };
    await assert.rejects(completeFirebaseProfile(req, input, dependencies), { statusCode: 409 });
    assert.equal(await db.user.count(), before);
    const uid = `synthetic-pending-${randomUUID()}`;
    await db.pendingRegistration.create({ data: { firebaseUid: uid, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 300_000) } });
    await assert.rejects(completeFirebaseProfile(req, input, { ...dependencies, verify: async () => proof(uid, `pending-${randomUUID()}@closure.invalid`) }), { code: 'INCOMPLETE_ENROLLMENT', statusCode: 428 });
    assert.equal(await db.user.count(), before);
  });
});

test('bare-client session issuance and closure serialize without leaving a live post-closure session', { timeout: 15_000 }, async t => {
  const { db } = await database(t), user = await account(db);
  let captured!: () => void, release!: () => void, paused = false, locked = false;
  const readCaptured = new Promise<void>(resolve => { captured = resolve; });
  const resume = new Promise<void>(resolve => { release = resolve; });
  const observed = db.$extends({ query: { $allOperations: async ({ model, operation, args, query }) => {
    const result = await query(args);
    if (operation === '$executeRaw') locked = true;
    if (model === 'User' && operation === 'findUnique' && !paused) { paused = true; captured(); await resume; }
    return result;
  } } });
  const client = observed as unknown as PrismaClient;
  const pending = createSessionService(client).issue(client, user, 'database_password', []);
  const close = () => db.$transaction(async tx => {
    await tx.$executeRaw`UPDATE "User" SET "id"="id" WHERE "id"=${user.id}`;
    await tx.user.update({ where: { id: user.id }, data: { active: false, deletedAt: new Date() } });
    await tx.authSession.updateMany({ where: { userId: user.id }, data: { revokedAt: new Date() } });
  });
  try {
    await readCaptured;
    if (locked) { release(); await pending; await close(); }
    else { await close(); release(); await pending; }
    assert.equal(await db.authSession.count({ where: { userId: user.id, revokedAt: null } }), 0);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).active, false);
  } finally { release(); }
});

function waitFor(child: ChildProcess, kind: string) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error(`Isolated backend did not send ${kind}.`)), 10_000);
    const listener = (message: unknown) => {
      if (typeof message === 'object' && message && 'kind' in message && message.kind === kind) finish(undefined, message as Record<string, unknown>);
    };
    const finish = (error?: Error, message: Record<string, unknown> = {}) => {
      clearTimeout(timer); child.off('message', listener);
      if (error) reject(error); else resolve(message);
    };
    child.on('message', listener);
  });
}

test('profile edits authorized before account closure cannot restore redacted fields', { timeout: 60_000 }, async t => {
  let backend: ChildProcess | undefined;
  const { db, url } = await database(t, async () => {
    if (backend?.pid && backend.exitCode === null && backend.signalCode === null) {
      const stopped = new Promise(resolve => backend!.once('close', resolve)); backend.kill(); await stopped;
    }
  }), sessions = createSessionService(db);
  const admin = await account(db, 'admin'), adminToken = (await sessions.issue(db, admin, 'database_password', [])).accessToken;
  const socket = createServer(); await new Promise<void>(resolve => socket.listen(0, '127.0.0.1', resolve));
  const address = socket.address(); assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  await new Promise<void>(resolve => socket.close(() => resolve()));
  // Pause the real route after authorization/preflight but before its DB transaction.
  // The second client commits closure while the HTTP request still holds its old actor.
  const instrumentedServer = `
    const { prisma } = await import('./src/lib/prisma.ts');
    const transact = prisma.$transaction.bind(prisma);
    const updateUser = prisma.user.update.bind(prisma.user);
    let armed = false, resume;
    const pause = async () => {
      if (!armed) return;
      armed = false; process.send({ kind: 'paused' });
      await new Promise(resolve => { resume = resolve; });
    };
    Reflect.set(prisma, '$transaction', async (...args) => {
      await pause();
      return transact(...args);
    });
    Reflect.set(prisma.user, 'update', async (...args) => { await pause(); return updateUser(...args); });
    process.on('message', message => {
      if (message.kind === 'arm') { armed = true; process.send({ kind: 'armed' }); }
      if (message.kind === 'resume' && resume) { const release = resume; resume = undefined; release(); }
    });
    await import('./src/server.ts');
  `;
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', instrumentedServer], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, AUTH_MODE: 'database', NODE_ENV: 'test', JWT_SECRET: 'synthetic-account-closure-regression-secret-32-characters', PORT: String(address.port), CLIENT_URL: origin, PUSH_WORKER_ENABLED: 'false', NATIVE_PUSH_ENABLED: 'false' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  backend = child;
  let ready = false;
  for (let attempt = 0; attempt < 200; attempt++) {
    if (child.exitCode !== null) throw new Error('Isolated profile backend exited before readiness.');
    if (await fetch(`${origin}/api/health`).then(response => response.ok).catch(() => false)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const request = async (path: string, token: string, body: unknown, method = 'PATCH') => {
    const response = await fetch(`${origin}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, value: await response.json() };
  };
  const coachAccount = async () => {
    const user = await account(db, 'coach'), token = (await sessions.issue(db, user, 'database_password', [])).accessToken;
    const coach = await db.coach.create({ data: { userId: user.id, name: user.name, email: user.email, phone: user.phone!, specialty: 'Badminton' } });
    await db.schedule.create({ data: { coachId: coach.id, person: user.name, role: 'coach', day: 'Monday', start: '06:00', end: '12:00' } });
    return { user, token, coach };
  };
  const close = (user: User) => db.$transaction(async tx => {
    await tx.$executeRaw`UPDATE "User" SET "id"="id" WHERE "id"=${user.id}`;
    await tx.user.update({ where: { id: user.id }, data: { active: false, deletedAt: new Date(), name: 'Deleted account', phone: null, avatar: null, lastLoginAt: null } });
    await tx.coach.updateMany({ where: { userId: user.id }, data: { name: 'Deleted account', phone: '', imageUrl: null, status: 'inactive' } });
    await tx.schedule.updateMany({ where: { coach: { is: { userId: user.id } } }, data: { person: 'Deleted account' } });
  });
  const staleRequest = async (user: User, action: () => ReturnType<typeof request>) => {
    const armed = waitFor(child, 'armed'); child.send({ kind: 'arm' }); await armed;
    const paused = waitFor(child, 'paused'), pending = action();
    try { await paused; await close(user); }
    finally { child.send({ kind: 'resume' }); }
    return pending;
  };
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';

  await t.test('current profile and avatar edits retain their existing payloads and coach fields', async () => {
    const actor = await coachAccount();
    const edited = await request('/profile', actor.token, { name: 'Updated coach', phone: '+959421234567' });
    assert.equal(edited.status, 200); assert.equal(edited.value.name, 'Updated coach');
    assert.equal(edited.value.phone, '+959421234567'); assert.equal(Object.hasOwn(edited.value, 'passwordHash'), false);
    assert.equal((await db.coach.findUniqueOrThrow({ where: { id: actor.coach.id } })).name, 'Updated coach');
    assert.equal((await db.schedule.findFirstOrThrow({ where: { coachId: actor.coach.id } })).person, 'Updated coach');
    const photo = await request('/profile/avatar', actor.token, { image }, 'POST');
    assert.equal(photo.status, 200); assert.match(photo.value.avatar, /\/uploads\/profiles\/[0-9a-f-]+\.png$/);
    assert.equal((await db.coach.findUniqueOrThrow({ where: { id: actor.coach.id } })).imageUrl, photo.value.avatar);
  });
  await t.test('a stale self-profile request cannot reintroduce name, phone or coach schedule data', async () => {
    const actor = await coachAccount();
    const result = await staleRequest(actor.user, () => request('/profile', actor.token, { name: 'Must not return', phone: '+959421234567' }));
    assert.equal(result.status, 404);
    const stored = await db.user.findUniqueOrThrow({ where: { id: actor.user.id } });
    assert.equal(stored.name, 'Deleted account'); assert.equal(stored.phone, null);
    assert.equal((await db.coach.findUniqueOrThrow({ where: { id: actor.coach.id } })).name, 'Deleted account');
    assert.equal((await db.schedule.findFirstOrThrow({ where: { coachId: actor.coach.id } })).person, 'Deleted account');
  });
  await t.test('a stale avatar request cannot restore profile or coach image references', async () => {
    const actor = await coachAccount();
    const result = await staleRequest(actor.user, () => request('/profile/avatar', actor.token, { image }, 'POST'));
    assert.equal(result.status, 404);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: actor.user.id } })).avatar, null);
    assert.equal((await db.coach.findUniqueOrThrow({ where: { id: actor.coach.id } })).imageUrl, null);
  });
  await t.test('stale admin edits cannot restore a closed profile while inactive accounts remain editable', async () => {
    const target = await account(db);
    const result = await staleRequest(target, () => request(`/users/${target.id}`, adminToken, { name: 'Must not return', phone: '09123456789' }));
    assert.equal(result.status, 409);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: target.id } })).name, 'Deleted account');
    const inactive = await account(db); await db.user.update({ where: { id: inactive.id }, data: { active: false } });
    const edited = await request(`/users/${inactive.id}`, adminToken, { name: 'Valid inactive edit', phone: '09123456789' });
    assert.equal(edited.status, 200); assert.equal(edited.value.active, false);
    const restored = await request(`/users/${inactive.id}`, adminToken, { active: true });
    assert.equal(restored.status, 200); assert.equal(restored.value.active, true);
  });
  await t.test('a stale database login cannot restore lastLoginAt or issue a new session after closure', async () => {
    const actor = await account(db), password = 'SyntheticClosurePassword1!';
    await db.user.update({ where: { id: actor.id }, data: { passwordHash: await bcrypt.hash(password, 6) } });
    const result = await staleRequest(actor, () => request('/auth/login', '', { username: actor.email, password }, 'POST'));
    assert.equal(result.status, 401);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: actor.id } })).lastLoginAt, null);
    assert.equal(await db.authSession.count({ where: { userId: actor.id } }), 0);
  });
});

test('admin provider updates execute only after the locked account-closure check', { timeout: 60_000 }, async t => {
  let backend: ChildProcess | undefined;
  const { db, url } = await database(t, async () => {
    if (backend?.pid && backend.exitCode === null && backend.signalCode === null) {
      const stopped = new Promise(resolve => backend!.once('close', resolve)); backend.kill(); await stopped;
    }
  });
  const admin = await account(db, 'admin');
  const token = (await createSessionService(db).issue(db, admin, 'database_password', [])).accessToken;
  const socket = createServer(); await new Promise<void>(resolve => socket.listen(0, '127.0.0.1', resolve));
  const address = socket.address(); assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  await new Promise<void>(resolve => socket.close(() => resolve()));
  const fakeProviderServer = `
    import express from 'express';
    const { prisma } = await import('./src/lib/prisma.ts');
    const { registerUserManagementRoutes } = await import('./src/routes/userManagement.ts');
    const { errorHandler } = await import('./src/middleware/errorHandler.ts');
    let calls = [], armed = false, resume, failWriteId, failUpdate = false, created = 0;
    const authorities = new Map();
    const provider = {
      getUser: async uid => authorities.get(uid) ?? { uid, email: 'synthetic@provider.invalid', disabled: false },
      getUserByEmail: async () => { calls.push({ operation: 'lookup' }); throw Object.assign(new Error('Synthetic missing identity'), { code: 'auth/user-not-found' }); },
      updateUser: async (uid, data) => {
        calls.push({ operation: 'update', uid });
        if (failUpdate) { failUpdate = false; throw new Error('Synthetic provider update failed'); }
        const result = { ...(authorities.get(uid) ?? { uid }), ...data }; authorities.set(uid, result); return result;
      },
      createUser: async data => { const uid = 'synthetic-created-' + (++created); calls.push({ operation: 'create', uid }); const result = { uid, ...data }; authorities.set(uid, result); return result; },
      deleteUser: async uid => { calls.push({ operation: 'delete', uid }); authorities.delete(uid); },
      revokeRefreshTokens: async uid => { calls.push({ operation: 'revoke', uid }); },
    };
    const database = prisma.$extends({ query: { user: { update: async ({ args, query }) => {
      if (failWriteId === args.where.id) { failWriteId = undefined; throw new Error('Synthetic later profile write failure'); }
      return query(args);
    } } } });
    const transact = database.$transaction.bind(database);
    Reflect.set(database, '$transaction', async (...args) => {
      if (armed) { armed = false; process.send({ kind: 'paused' }); await new Promise(resolve => { resume = resolve; }); }
      return transact(...args);
    });
    process.on('message', message => {
      if (message.kind === 'arm') { armed = true; process.send({ kind: 'armed' }); }
      if (message.kind === 'resume' && resume) { const release = resume; resume = undefined; release(); }
      if (message.kind === 'inspect') process.send({ kind: 'state', calls });
      if (message.kind === 'reset') { calls = []; failWriteId = undefined; failUpdate = false; process.send({ kind: 'reset' }); }
      if (message.kind === 'fail-write') { failWriteId = message.id; process.send({ kind: 'failure-ready' }); }
      if (message.kind === 'fail-provider') { failUpdate = true; process.send({ kind: 'failure-ready' }); }
    });
    const app = express(); app.use(express.json()); app.get('/health', (_req, res) => res.json({ ok: true }));
    registerUserManagementRoutes(app, database, () => provider); app.use(errorHandler);
    app.listen(Number(process.env.PORT), '127.0.0.1');
  `;
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', fakeProviderServer], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, AUTH_MODE: 'firebase', NODE_ENV: 'test', PORT: String(address.port), CLIENT_URL: origin, PUSH_WORKER_ENABLED: 'false', NATIVE_PUSH_ENABLED: 'false' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  backend = child;
  let ready = false;
  for (let attempt = 0; attempt < 200; attempt++) {
    if (child.exitCode !== null) throw new Error('Isolated fake-provider backend exited before readiness.');
    if (await fetch(`${origin}/health`).then(response => response.ok).catch(() => false)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const command = async (kind: string, expected = kind, extra = {}) => {
    const pending = waitFor(child, expected); child.send({ kind, ...extra }); return pending;
  };
  const calls = async () => (await command('inspect', 'state')).calls as { operation: string; uid?: string }[];
  const request = async (user: User, body: unknown) => {
    const response = await fetch(`${origin}/api/users/${user.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, value: await response.json() };
  };
  const pausedRequest = async (user: User, body: unknown, interleave: () => Promise<unknown>) => {
    await command('arm', 'armed'); const paused = waitFor(child, 'paused'), pending = request(user, body);
    try { await paused; await interleave(); } finally { child.send({ kind: 'resume' }); }
    return pending;
  };
  await t.test('closure before the transaction prevents both existing identity updates and new identity creation', async () => {
    for (const [firebaseUid, body] of [['synthetic-existing', { active: true }], [null, { password: 'SyntheticPassword1!' }]] as const) {
      await command('reset'); const user = await account(db);
      await db.user.update({ where: { id: user.id }, data: { firebaseUid } });
      const result = await pausedRequest(user, body, () => db.user.update({ where: { id: user.id }, data: { active: false, deletedAt: new Date(), name: 'Deleted account' } }));
      assert.equal(result.status, 409);
      assert.deepEqual(await calls(), []);
      assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name, 'Deleted account');
    }
  });
  await t.test('provider updates use the latest canonical UID read under the account lock', async () => {
    await command('reset'); const user = await account(db);
    await db.user.update({ where: { id: user.id }, data: { firebaseUid: 'synthetic-stale-uid' } });
    const result = await pausedRequest(user, { active: false }, () => db.user.update({ where: { id: user.id }, data: { firebaseUid: 'synthetic-current-uid' } }));
    assert.equal(result.status, 200);
    assert.deepEqual(await calls(), [{ operation: 'update', uid: 'synthetic-current-uid' }]);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).firebaseUid, 'synthetic-current-uid');
  });
  await t.test('new identity cleanup still compensates a later database write failure', async () => {
    await command('reset'); const user = await account(db);
    await command('fail-write', 'failure-ready', { id: user.id });
    assert.equal((await request(user, { password: 'SyntheticPassword1!' })).status, 500);
    const recorded = await calls(), created = recorded.find(call => call.operation === 'create');
    assert.ok(created?.uid);
    assert.ok(recorded.some(call => call.operation === 'delete' && call.uid === created.uid));
    const current = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(current.firebaseUid, null); assert.equal(current.passwordHash, null);
  });
  await t.test('provider failure leaves the locked application profile unchanged', async () => {
    await command('reset'); const user = await account(db);
    await db.user.update({ where: { id: user.id }, data: { firebaseUid: 'synthetic-failing-uid' } });
    await command('fail-provider', 'failure-ready');
    assert.equal((await request(user, { active: false })).status, 500);
    const current = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(current.active, true); assert.equal(current.deletedAt, null);
  });
});
