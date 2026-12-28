import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { PrismaClient, type Prisma, type Role } from '@prisma/client';

test('cafe order transitions preserve terminal decisions and existing staff rules', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'zawana-cafe-status-'));
  const file = join(directory, 'test.db');
  const saved = Object.fromEntries(['DATABASE_URL', 'AUTH_MODE', 'NODE_ENV', 'JWT_SECRET'].map(key => [key, process.env[key]]));
  process.env.DATABASE_URL = `file:${file}`;
  process.env.AUTH_MODE = 'database';
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'synthetic-cafe-status-regression-secret-32-characters';

  const sqlite = new DatabaseSync(file), migrations = new URL('../prisma/migrations/', import.meta.url);
  for (const name of readdirSync(migrations).filter(name => /^\d/.test(name)).sort()) {
    sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'));
  }
  sqlite.close();
  const [{ default: router }, { prisma }, { createSessionService }, { errorHandler }] = await Promise.all([
    import('../src/routes/cafe.js'), import('../src/lib/prisma.js'),
    import('../src/services/authSession.js'), import('../src/middleware/errorHandler.js'),
  ]);
  const competingWriter = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
  const sessions = createSessionService(prisma), tokens = new Map<Role, string>();
  for (const role of ['admin', 'cafe_fo', 'member', 'owner', 'coach'] as const) {
    const user = await prisma.user.create({ data: { name: `Cafe ${role}`, email: `${role}@cafe-status.test`, role } });
    tokens.set(role, (await sessions.issue(prisma, user, 'database_password', [])).accessToken);
  }
  const app = express(); app.use(express.json()); app.use('/cafe', router); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await competingWriter.$disconnect(); await prisma.$disconnect();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  });
  const order = (status: string) => prisma.cafeOrder.create({ data: {
    orderNumber: randomUUID(), customer: 'Synthetic cafe customer', orderTime: '2099-01-01T10:00:00Z',
    items: [{ name: 'Coffee', quantity: 1, price: 5000 }],
    orderItems: { create: { name: 'Coffee', quantity: 1, unitPrice: 5000, notes: 'Synthetic order' } },
    paymentMethod: 'ONLINE', paymentStatus: 'pending', subtotal: 5000, discount: 500, total: 4500, status,
  } });
  const change = async (id: string, status: string, role: Role | null = 'cafe_fo') => {
    const response = await fetch(`${base}/cafe/orders/${id}/status`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${tokens.get(role)}` } : {}) },
      body: JSON.stringify({ status }),
    });
    return { status: response.status, value: await response.json() };
  };

  await t.test('only existing managers may change statuses; invalid and missing records retain their errors', async () => {
    const row = await order('NEW');
    assert.equal((await change(row.id, 'PREPARING', null)).status, 401);
    for (const role of ['member', 'owner', 'coach'] as const) assert.equal((await change(row.id, 'PREPARING', role)).status, 403);
    assert.equal((await change(row.id, 'INVALID')).status, 400);
    assert.equal((await change(randomUUID(), 'PREPARING')).status, 404);
    assert.equal((await change(row.id, 'READY')).status, 409);
    assert.equal((await prisma.cafeOrder.findUniqueOrThrow({ where: { id: row.id } })).status, 'NEW');
    assert.equal((await change(row.id, 'PREPARING', 'admin')).status, 200);
  });

  await t.test('allowed transitions and legacy lowercase states retain their snapshots and financial fields', async () => {
    const transitions: Record<string, readonly string[]> = {
      NEW: ['PREPARING', 'CANCELLED'], PREPARING: ['READY', 'CANCELLED'],
      READY: ['DELIVERING', 'COMPLETED', 'CANCELLED'], DELIVERING: ['COMPLETED', 'CANCELLED'],
      pending: ['PREPARING', 'CANCELLED'], confirmed: ['PREPARING', 'CANCELLED'],
      preparing: ['READY', 'CANCELLED'], ready: ['DELIVERING', 'COMPLETED', 'CANCELLED'],
      delivering: ['COMPLETED', 'CANCELLED'],
    };
    for (const [from, targets] of Object.entries(transitions)) for (const target of targets) {
      const before = await order(from), result = await change(before.id, target);
      assert.equal(result.status, 200, `${from} -> ${target}`);
      assert.equal(result.value.id, before.id);
      assert.equal(result.value.status, target);
      assert.equal(result.value.items[0].name, 'Coffee');
      assert.equal(result.value.orderItems[0].unitPrice, 5000);
      assert.equal(result.value.court, null);
      assert.equal(result.value.subtotal, before.subtotal);
      assert.equal(result.value.discount, before.discount);
      assert.equal(result.value.total, before.total);
      assert.equal(result.value.paymentStatus, before.paymentStatus);
      const after = await prisma.cafeOrder.findUniqueOrThrow({ where: { id: before.id } });
      assert.deepEqual({ ...after, status: before.status, updatedAt: before.updatedAt }, before);
    }
    for (const status of ['COMPLETED', 'CANCELLED', 'completed', 'cancelled']) {
      const row = await order(status);
      for (const target of ['PREPARING', 'COMPLETED', 'CANCELLED']) assert.equal((await change(row.id, target)).status, 409);
      assert.equal((await prisma.cafeOrder.findUniqueOrThrow({ where: { id: row.id } })).status, status);
    }
  });

  await t.test('a stale request cannot overwrite a competing cancellation or completion', async () => {
    for (const scenario of [
      { from: 'NEW', stale: 'PREPARING', winner: 'CANCELLED' },
      { from: 'ready', stale: 'CANCELLED', winner: 'COMPLETED' },
    ]) {
      const row = await order(scenario.from);
      let captured!: () => void, resume!: () => void, paused = false;
      const readCaptured = new Promise<void>(resolve => { captured = resolve; });
      const releaseRead = new Promise<void>(resolve => { resume = resolve; });
      const originalRead = prisma.cafeOrder.findUnique;
      const readOrder = originalRead.bind(prisma.cafeOrder);
      const delayedRead = async (args: Prisma.CafeOrderFindUniqueArgs) => {
        const value = await readOrder(args);
        if (args.where.id === row.id && !paused) { paused = true; captured(); await releaseRead; }
        return value;
      };
      // Prisma's delegate exposes proxy getters rather than ordinary method descriptors.
      Reflect.set(prisma.cafeOrder, 'findUnique', delayedRead);
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        const pending = change(row.id, scenario.stale);
        await Promise.race([readCaptured, new Promise<never>((_resolve, reject) => {
          deadline = setTimeout(() => reject(new Error('Cafe status read was not captured.')), 10_000);
        })]);
        clearTimeout(deadline);
        await competingWriter.cafeOrder.update({ where: { id: row.id }, data: { status: scenario.winner } });
        resume();
        const response = await pending;
        assert.equal(response.status, 409, `stale ${scenario.stale} must not replace ${scenario.winner}`);
        const stored = await competingWriter.cafeOrder.findUniqueOrThrow({ where: { id: row.id } });
        assert.equal(stored.status, scenario.winner);
        assert.equal(stored.total, row.total);
        assert.equal(stored.paymentStatus, row.paymentStatus);
        assert.equal(stored.transactionId, row.transactionId);
      } finally { clearTimeout(deadline); resume(); Reflect.set(prisma.cafeOrder, 'findUnique', originalRead); }
    }
  });

  await t.test('unexpected write failures propagate instead of being reported as status conflicts', async () => {
    const row = await order('NEW'), originalUpdate = prisma.cafeOrder.update;
    Reflect.set(prisma.cafeOrder, 'update', async () => { throw new Error('Synthetic cafe write failure'); });
    try {
      const response = await change(row.id, 'PREPARING');
      assert.equal(response.status, 500);
      assert.deepEqual(response.value, { message: 'Internal server error' });
      assert.equal((await prisma.cafeOrder.findUniqueOrThrow({ where: { id: row.id } })).status, 'NEW');
    } finally { Reflect.set(prisma.cafeOrder, 'update', originalUpdate); }
  });
});
