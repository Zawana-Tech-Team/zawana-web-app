import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { PrismaClient, type Role } from '@prisma/client';
import { registerBookingQueryRoutes } from '../src/routes/bookingQueries.js';
import { createSessionService } from '../src/services/authSession.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { asyncRoute } from '../src/utils/asyncRoute.js';

test('pending booking filters use valid enum values and preserve member ownership', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zawana-booking-status-')), file = join(dir, 'test.db');
  const sqlite = new DatabaseSync(file), root = new URL('../prisma/migrations/', import.meta.url);
  for (const name of readdirSync(root).filter(n => /^\d/.test(n)).sort()) sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, root), 'utf8'));
  sqlite.close();
  const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
  const users = await Promise.all(['member', 'member', 'admin', 'badminton_fo'].map((role, i) => db.user.create({ data: { name: `Status QA ${i}`, email: `status${i}@test.local`, role: role as Role } })));
  const sessions = createSessionService(db), tokens: string[] = [];
  // SQLite permits one writer; fixture setup does not test concurrent sign-ins.
  for (const user of users) tokens.push((await sessions.issue(db, user, 'database_password', [])).accessToken);
  const app = express();
  registerBookingQueryRoutes({ app, prisma: db, auth: createAuthMiddleware(sessions), memberOnly: (_req, _res, next) => next(), asyncRoute, expireReservations: async () => {}, today: () => '2026-11-30' });
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    for (const user of users.slice(0, 2)) for (const status of ['pending', 'confirmed', 'CONFIRMED', 'completed', 'COMPLETED', 'cancelled', 'CANCELLED'] as const) {
      await db.booking.create({ data: { code: `${user.id}-${status}`, userId: user.id, kind: 'court', title: 'Status QA', date: '2099-01-01', time: '9:00 AM — 10:00 AM', location: 'Court', price: 20000, status } });
    }
    const original = await db.booking.findMany({ orderBy: { id: 'asc' } });
    for (const [index, token] of tokens.entries()) for (const paged of [false, true]) for (const status of ['pending', 'confirmed', 'completed', 'cancelled']) {
      const response = await fetch(`${base}/api/bookings?status=${status}${paged ? '&page=1&limit=100' : ''}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body));
      const rows = paged ? body.data : body;
      const expected = (status === 'pending' ? 1 : 2) * (index < 2 ? 1 : 2);
      assert.equal(rows.length, expected);
      assert.ok(rows.every((row: { status: string; userId: string }) => row.status.toLowerCase() === status && (index >= 2 || row.userId === users[index].id)));
      if (paged) { assert.equal(body.pagination.total, expected); assert.equal(body.dateCounts.all, expected); }
    }
    const invalid = await fetch(`${base}/api/bookings?status=unrecognized`, { headers: { Authorization: `Bearer ${tokens[0]}` } });
    assert.equal(invalid.status, 400);
    assert.deepEqual(await db.booking.findMany({ orderBy: { id: 'asc' } }), original);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.$disconnect(); rmSync(dir, { recursive: true, force: true });
  }
});
