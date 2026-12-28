import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { PrismaClient } from '@prisma/client';
import { createHybridAuth } from '../src/modules/auth/hybrid.service.js';
import { createAuthRouter } from '../src/routes/auth.js';
import { credentialHash } from '../src/services/authSession.js';

const fixedNow = Date.UTC(2026, 11, 15, 12, 3);
const counterService = (db: PrismaClient, counterNow: () => number = () => fixedNow) => createHybridAuth({ db, counterNow });
async function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'zawana-auth-counter-'));
  const file = join(directory, 'test.db'), sqlite = new DatabaseSync(file);
  const migrations = new URL('../prisma/migrations/', import.meta.url);
  for (const name of readdirSync(migrations).filter(name => /^\d/.test(name)).sort())
    sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'));
  sqlite.close();
  const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
  t.after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });
  return db;
}
async function serve(t: TestContext, service: ReturnType<typeof createHybridAuth>) {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(service, service.session));
  app.use((_req, res) => res.status(404).json({ message: 'Route not found' }));
  app.use((error: { statusCode?: number; code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
    res.status(error.statusCode || 500).json({ code: error.code || 'INTERNAL_ERROR' }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`;
  return async (path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', origin?: string) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
}

test('unknown auth paths and unsupported methods share one bounded fallback scope', async t => {
  const db = await fixture(t), request = await serve(t, counterService(db));
  for (let index = 0; index < 30; index++) {
    const result = index % 2
      ? await request(`/unmatched-${index}?query=${index}`)
      : await request('/mobile/account-check', undefined, 'DELETE');
    assert.equal(result.status, 404);
  }
  assert.equal((await request('/another-unmatched-path')).status, 429);
  const counters = await db.authAbuseCounter.findMany();
  assert.equal(counters.length, 1);
  assert.equal(counters[0].count, 31);
  // A filled unmatched bucket must not consume a legitimate route's separate budget.
  assert.equal((await request('/mobile/account-check', { email: 'synthetic@example.test' })).status, 200);
  assert.equal(await db.authAbuseCounter.count(), 2);
});

test('known route aliases share the existing 30-request threshold while refresh retains 240', async t => {
  const db = await fixture(t), request = await serve(t, counterService(db));
  for (let index = 0; index < 30; index++) {
    const path = index % 2 ? '/MOBILE/ACCOUNT-CHECK/' : '/mobile/account-check';
    assert.equal((await request(path, { email: 'synthetic@example.test' })).status, 200);
  }
  assert.equal((await request('/mobile/account-check', { email: 'synthetic@example.test' })).status, 429);
  assert.equal(await db.authAbuseCounter.count(), 1);
  for (let index = 0; index < 240; index++) {
    const path = index % 2 ? '/REFRESH/' : '/refresh';
    assert.equal((await request(path, { refreshToken: 'a'.repeat(43) })).status, 401);
  }
  assert.equal((await request('/refresh', { refreshToken: 'a'.repeat(43) })).status, 429);
  const counters = await db.authAbuseCounter.findMany();
  assert.deepEqual(counters.map(row => row.count).sort((a, b) => a - b), [31, 241]);
});

test('rejected origins do not create counters and counter-write failures do not reach handlers', async t => {
  const db = await fixture(t), service = counterService(db);
  let handlerCalls = 0;
  service.accountAvailability = async () => { handlerCalls++; return { emailExists: false }; };
  const request = await serve(t, service);
  assert.equal((await request('/mobile/account-check', { email: 'synthetic@example.test' }, 'POST', 'https://unapproved.invalid')).status, 403);
  assert.equal(await db.authAbuseCounter.count(), 0);
  const failingDb = db.$extends({ query: { authAbuseCounter: { upsert: async () => { throw new Error('Synthetic unavailable counter store'); } } } });
  const failingService = counterService(failingDb as unknown as PrismaClient);
  failingService.accountAvailability = service.accountAvailability;
  const failed = await serve(t, failingService);
  assert.equal((await failed('/mobile/account-check', { email: 'synthetic@example.test' })).status, 500);
  assert.equal(handlerCalls, 0);
});

test('known protected routes enforce their fixed request limit before authentication', async t => {
  const db = await fixture(t), request = await serve(t, counterService(db));
  for (let index = 0; index < 30; index++)
    assert.equal((await request(index % 2 ? '/ME/' : '/me')).status, 401);
  assert.equal((await request('/me')).status, 429);
  const counters = await db.authAbuseCounter.findMany();
  assert.equal(counters.length, 1);
  assert.equal(counters[0].key, credentialHash(`ip:/me:127.0.0.1:${Math.floor(fixedNow / 900_000)}`));
  assert.equal(counters[0].count, 31);
});

test('expiry maintenance is bounded and throttled without removing live or package-proof counters', async t => {
  let now = fixedNow;
  const db = await fixture(t), service = counterService(db, () => now);
  await db.authAbuseCounter.createMany({ data: [
    ...Array.from({ length: 130 }, (_, index) => ({ key: credentialHash(`expired-${index}`), count: 1, expiresAt: new Date(now - 1) })),
    { key: 'live-counter', count: 5, expiresAt: new Date(now + 900_000) },
    { key: 'package-proof:synthetic:123', count: 1, expiresAt: new Date(now - 1) },
    { key: 'package-reauth:synthetic:123', count: 5, expiresAt: new Date(now - 1) },
  ] });
  const expired = () => db.authAbuseCounter.count({ where: { expiresAt: { lte: new Date(now) }, NOT: { key: { startsWith: 'package-' } } } });
  await service.limited('test', 'synthetic', 30);
  assert.equal(await expired(), 30);
  await service.limited('test', 'synthetic', 30);
  now += 59_999;
  await service.limited('test', 'synthetic', 30);
  assert.equal(await expired(), 30);
  now += 1;
  await service.limited('test', 'synthetic', 30);
  assert.equal(await expired(), 0);
  assert.equal((await db.authAbuseCounter.findUniqueOrThrow({ where: { key: 'live-counter' } })).count, 5);
  assert.equal(await db.authAbuseCounter.count({ where: { key: { startsWith: 'package-' } } }), 2);
});

test('cleanup rechecks expiry and cannot clear a counter renewed after selection', async t => {
  const db = await fixture(t), key = credentialHash('synthetic-renewed-counter');
  await db.authAbuseCounter.create({ data: { key, count: 5, expiresAt: new Date(fixedNow - 1) } });
  const renewedDb = db.$extends({ query: { authAbuseCounter: { findMany: async ({ args, query }) => {
    const rows = await query(args);
    await db.authAbuseCounter.update({ where: { key }, data: { expiresAt: new Date(fixedNow + 900_000) } });
    return rows;
  } } } });
  await counterService(renewedDb as unknown as PrismaClient).limited('test', 'synthetic');
  assert.equal((await db.authAbuseCounter.findUniqueOrThrow({ where: { key } })).count, 5);
});

test('cleanup errors emit only a static warning and cannot reset the active limit', async t => {
  const db = await fixture(t), warnings: unknown[][] = [];
  t.mock.method(console, 'warn', (...args: unknown[]) => warnings.push(args));
  const failingDb = db.$extends({ query: { authAbuseCounter: { findMany: async () => { throw new Error('synthetic-sensitive-cleanup-detail'); } } } });
  const service = counterService(failingDb as unknown as PrismaClient);
  for (let index = 0; index < 5; index++) await service.limited('password', 'synthetic-subject');
  await assert.rejects(service.limited('password', 'synthetic-subject'), { statusCode: 429, code: 'RATE_LIMITED' });
  assert.deepEqual(warnings, [['Expired authentication rate-limit counters could not be cleaned up.']]);
  assert.equal((await db.authAbuseCounter.findMany())[0].count, 6);
});

test('slow expiry maintenance has only one in-flight batch and remains awaited', async t => {
  let now = fixedNow;
  const db = await fixture(t);
  let release!: () => void, entered!: () => void, scans = 0, finished = false;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { entered = resolve; });
  const slowDb = db.$extends({ query: { authAbuseCounter: { findMany: async ({ args, query }) => {
    scans++; entered(); await waiting;
    return query(args);
  } } } });
  const service = counterService(slowDb as unknown as PrismaClient, () => now);
  const first = service.limited('test', 'first').then(() => { finished = true; });
  await started;
  now += 60_000;
  await service.limited('test', 'second');
  assert.equal(scans, 1);
  assert.equal(finished, false);
  release(); await first;
  assert.equal(finished, true);
});
