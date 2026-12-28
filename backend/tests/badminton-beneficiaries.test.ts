import { categoryWhere, presentTransactions } from '../src/services/transactionPresentation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createSessionService } from '../src/services/authSession.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createBadmintonBeneficiariesRouter } from '../src/routes/badmintonBeneficiaries.js';
import { createQrCheckInRouter } from '../src/routes/qrCheckIn.js';
import { createAttendanceRouter } from '../src/routes/attendance.js';
import { checkoutBadmintonCart, quoteBadmintonCart } from '../src/services/badmintonCheckout.js';
import { recordManualBadmintonVisit } from '../src/services/badmintonManualCheckIn.js';
import { badmintonCheckInRoster } from '../src/services/badmintonCheckInRoster.js';
import { quoteBadmintonRenewal, renewBadmintonPackage } from '../src/services/badmintonRenewals.js';
import { badmintonExpiry } from '../src/services/badmintonValidity.js';
import { today } from '../src/services/courtPolicy.js';

test('validity uses configured calendar months and preserves inclusive legacy days', () => {
  for (const [start, duration, unit, expected] of [
    ['2026-11-16', 1, 'MONTHS', '2026-12-16'], ['2026-12-05', 1, 'MONTHS', '2027-01-05'], ['2026-11-20', 3, 'MONTHS', '2027-02-20'],
    ['2027-01-31', 1, 'MONTHS', '2027-02-28'], ['2028-01-31', 1, 'MONTHS', '2028-02-29'], ['2028-02-29', 12, 'MONTHS', '2029-02-28'], ['2026-11-24', 30, 'DAYS', '2026-12-23'],
  ] as const) assert.equal(badmintonExpiry(start, duration, unit), expected);
  assert.throws(() => badmintonExpiry('2026-02-30', 1, 'MONTHS'));
});

test('beneficiary checkout, manual and QR visits, renewal, permissions and historical identity', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'badminton-beneficiaries-')), file = join(dir, 'db');
  const postgresUrl = process.env.BADMINTON_BENEFICIARY_POSTGRES_URL;
  if (postgresUrl) {
    const target = new URL(postgresUrl);
    assert.ok(['localhost', '127.0.0.1'].includes(target.hostname), 'Only a local isolated PostgreSQL test database is allowed');
    assert.equal(target.pathname, '/beneficiary_qa_ci');
  } else {
    const sql = new DatabaseSync(file), root = new URL('../prisma/migrations/', import.meta.url);
    for (const name of readdirSync(root).filter(name => /^\d/.test(name)).sort()) sql.exec(readFileSync(new URL(`${name}/migration.sql`, root), 'utf8'));
    sql.close();
  }
  const db = new PrismaClient({ datasources: { db: { url: postgresUrl || `file:${file}` } } }), sessions = createSessionService(db), auth = createAuthMiddleware(sessions);
  const app = express(); app.use(express.json()); app.use('/people', createBadmintonBeneficiariesRouter(db, auth)); app.use('/qr', createQrCheckInRouter(db, auth)); app.use('/attendance', createAttendanceRouter(db, auth)); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string'); const base = `http://127.0.0.1:${address.port}`, tokens = new Map<string, string>();
  const makeUser = async (name: string, role: 'member' | 'badminton_fo' | 'coach' = 'member') => { const row = await db.user.create({ data: { name, email: `${randomUUID()}@beneficiary.test`, role } }); tokens.set(row.id, (await sessions.issue(db, row, 'database_password', [])).accessToken); return row; };
  const request = async (user: { id: string }, path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => { const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${tokens.get(user.id)}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: response.status, data: response.status === 204 ? null : await response.json() }; };
  try {
    const buyer = await makeUser('Purchasing Parent'), other = await makeUser('Other purchaser'), fo = await makeUser('Desk', 'badminton_fo'), coach = await makeUser('Coach', 'coach');
    const cat = await db.badmintonPackageCategory.findUniqueOrThrow({ where: { code: 'SOCIAL' } }), foundation = await db.badmintonPackageCategory.findUniqueOrThrow({ where: { code: 'FOUNDATION' } });
    const pkg = await db.badmintonPackage.create({ data: { title: 'Monthly social', price: 100000, sessions: 10, validity: 1, validityUnit: 'MONTHS', description: '', categoryId: cat.id } });
    const foundationPkg = await db.badmintonPackage.create({ data: { title: 'Foundation', price: 50000, sessions: 5, validity: 30, description: '', categoryId: foundation.id } });
    const b = (await request(buyer, '/people', { name: 'Beneficiary Bee', relationship: 'Daughter' })).data, c = (await request(buyer, '/people', { name: 'Beneficiary Cee', relationship: 'Son' })).data;
    const items = [{ packageId: pkg.id, beneficiaryId: null }, { packageId: pkg.id, beneficiaryId: b.id }, { packageId: pkg.id, beneficiaryId: b.id }, { packageId: foundationPkg.id, beneficiaryId: b.id }, { packageId: pkg.id, beneficiaryId: c.id }];
    const cart = { items }, quote = await quoteBadmintonCart(db, buyer, cart), input = { ...cart, confirmed: true, revision: quote.revision, requestKey: randomUUID() };
    const order = await checkoutBadmintonCart(db, buyer, input);
    const self = order.purchases.find(row => !row.beneficiaryId)!.enrollment!, bee = order.purchases.find(row => row.beneficiaryId === b.id && row.packageId === pkg.id)!.enrollment!, cee = order.purchases.find(row => row.beneficiaryId === c.id)!.enrollment!;
    await t.test('one cart keeps five independent entitlements and exactly one paid ledger entry', async () => {
      assert.equal(order.purchases.length, 5); assert.equal(order.total, 450000); assert.equal(await db.transaction.count({ where: { resourceId: order.id } }), 1);
      const ledger=await db.transaction.findMany({where:{AND:[await categoryWhere(db,'Badminton Package'),{resourceId:order.id}]}});assert.equal(ledger.length,1);assert.equal((await presentTransactions(db,ledger))[0].category,'Badminton Package');assert.equal(ledger[0].finalAmount,450000);
      assert.equal(bee.studentName, b.name); assert.equal(bee.studentId, b.id); assert.equal(bee.userId, buyer.id); assert.equal(bee.expiryDate, badmintonExpiry(today(), 1, 'MONTHS'));
      assert.equal((await checkoutBadmintonCart(db, buyer, input)).id, order.id);
      await assert.rejects(checkoutBadmintonCart(db, buyer, { ...input, items: items.slice(1) }), /another checkout/);
      await assert.rejects(checkoutBadmintonCart(db, buyer, { ...input, confirmed: false }), /./);
    });
    await t.test('ownership and role checks protect saved names, checkout and history', async () => {
      assert.equal((await request(other, '/people/' + b.id, { name: 'Stolen name' }, 'PATCH')).status, 404);
      assert.equal((await request(other, '/people/people/' + b.id)).status, 404);
      assert.equal((await request(coach, '/people')).status, 403);
      assert.equal((await request(fo, '/people/people/' + coach.id)).status, 404);
      await assert.rejects(quoteBadmintonCart(db, other, { items: [{ packageId: pkg.id, beneficiaryId: b.id }] }), /Beneficiary not found/);
      await assert.rejects(quoteBadmintonCart(db, buyer, { ...cart, purchaserId: other.id }), /own purchasing account/);
      assert.equal((await request(buyer, '/people/people/' + b.id)).data.packages.length, 3);
    });
    await t.test('manual visits isolate the beneficiary and allow distinct repeated visits on the same day', async () => {
      const input = { enrollmentId: bee.id, requestKey: randomUUID() };
      const first = await recordManualBadmintonVisit(db, fo.id, input); assert.equal(first.enrollment.beneficiaryId, b.id);
      assert.equal((await recordManualBadmintonVisit(db, fo.id, input)).checkInId, first.checkInId);
      const second = await recordManualBadmintonVisit(db, fo.id, { ...input, requestKey: randomUUID() }); assert.notEqual(first.checkInId, second.checkInId);
      assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: self.id } })).sessionsRemaining, 10);
      assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: cee.id } })).sessionsRemaining, 10);
      const history = await request(fo, `/attendance/package/${first.checkInId}/detail`); assert.equal(history.data.history.length, 2); assert.ok(history.data.history.every((row: { personId: string }) => row.personId === b.id));
    });
    await t.test('category roster counts distinct beneficiaries and searches their purchasing account', async () => {
      const roster = await badmintonCheckInRoster(db, { q: buyer.name, category: 'SOCIAL', page: 1, pageSize: 20 });
      assert.equal(roster.totalActiveStudents, 3); assert.equal(roster.rows.find(row => row.id === b.id)!.packages.length, 2);
      const foundation = await badmintonCheckInRoster(db, { q: '', category: 'FOUNDATION', page: 1, pageSize: 20 }); assert.equal(foundation.totalActiveStudents, 1);
    });
    await t.test('one category QR resolves each beneficiary independently and rejects token replay per person', async () => {
      process.env.QR_TOKEN_ENCRYPTION_KEY = 'beneficiary-test-encryption-key-thirty-two-plus';
      const qr = await request(fo, '/qr/qr', { categoryCode: 'SOCIAL', slot: 1 }); assert.equal(qr.status, 201);
      assert.equal((await request(other, '/qr/preview', { token: qr.data.token, beneficiaryId: b.id })).status, 404);
      for (const beneficiaryId of [b.id, c.id, undefined]) { const body = { token: qr.data.token, ...(beneficiaryId ? { beneficiaryId } : {}) }; const preview = await request(buyer, '/qr/preview', body); assert.equal(preview.status, 200); const scan = await request(buyer, '/qr/scan', body); assert.equal(scan.status, 201, JSON.stringify(scan.data)); assert.equal(scan.data.enrollment.beneficiaryId, beneficiaryId || null); assert.equal((await request(buyer, '/qr/scan', body)).status, 409); }
      const next = await request(fo, '/qr/qr', { categoryCode: 'SOCIAL', slot: 1, regenerate: true }); assert.equal((await request(buyer, '/qr/scan', { token: next.data.token, beneficiaryId: b.id })).status, 201);
    });
    await t.test('renewal keeps the beneficiary and active carry rule while retaining attendance and payment history', async () => {
      const quote = await quoteBadmintonRenewal(db, buyer, cee.id); assert.equal(quote.carriedSessions, 9);
      const key = randomUUID(), renewed = await renewBadmintonPackage(db, buyer, cee.id, { requestKey: key, requestHash: key, revision: quote.revision, paymentMethod: 'Manual (simulated)', discountPercent: 0 });
      assert.equal(renewed.beneficiaryId, c.id); assert.equal(renewed.studentId, c.id); assert.equal(renewed.studentName, c.name); assert.equal(renewed.sessionsRemaining, 19); assert.equal(renewed.startDate, today());
      const details = (await request(buyer, '/people/people/' + c.id)).data; assert.equal(details.packages.length, 2); assert.equal(details.attendance.length, 1); assert.equal(details.payments.length, 2);
    });
    await t.test('concurrent identical checkouts activate each item only once', async () => {
      const q = await quoteBadmintonCart(db, buyer, { items: [items[0]] }), request = { items: [items[0]], revision: q.revision, requestKey: randomUUID(), confirmed: true };
      const results = await Promise.all([checkoutBadmintonCart(db, buyer, request), checkoutBadmintonCart(db, buyer, request)]); assert.equal(results[0].id, results[1].id); assert.equal(await db.badmintonPackagePurchase.count({ where: { orderId: results[0].id } }), 1);
    });
    await t.test('legacy studentId ownership can renew without rewriting the historical owner or visits', async () => {
      const legacy=await db.badmintonEnrollment.create({data:{studentId:buyer.id,studentName:buyer.name,phone:'',packageId:pkg.id,packageName:pkg.title,categoryCode:'SOCIAL',sessionsTotal:10,sessionsRemaining:3,startDate:today(),expiryDate:'2099-01-01'}});
      const q=await quoteBadmintonRenewal(db,buyer,legacy.id),key=randomUUID();
      const renewed=await renewBadmintonPackage(db,buyer,legacy.id,{revision:q.revision,requestKey:key,requestHash:key,paymentMethod:'Manual (simulated)',discountPercent:0});assert.equal(renewed.userId,buyer.id);assert.equal(renewed.sessionsRemaining,13);assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({where:{id:legacy.id}})).userId,null);
    });
    await t.test('stale cart prices cannot activate entitlements or create a receipt', async () => {
      const cart = {items:[items[0]]}, q = await quoteBadmintonCart(db,buyer,cart), before = await db.transaction.count();
      await db.badmintonPackage.update({where:{id:pkg.id},data:{price:100001}});
      await assert.rejects(checkoutBadmintonCart(db,buyer,{...cart,revision:q.revision,requestKey:randomUUID(),confirmed:true}),/changed/);
      assert.equal(await db.transaction.count(),before);
      await db.badmintonPackage.update({where:{id:pkg.id},data:{price:100000}});
    });
    await t.test('category deduction and inactive filtering remain independent for each beneficiary', async () => {
      const foundation = order.purchases.find(row=>row.beneficiaryId===b.id&&row.packageId===foundationPkg.id)!.enrollment!;
      const visit = await recordManualBadmintonVisit(db,fo.id,{enrollmentId:foundation.id,requestKey:randomUUID()});assert.equal(visit.categoryCode,'FOUNDATION');assert.equal(visit.enrollment.sessionsRemaining,4);
      await db.badmintonEnrollment.updateMany({where:{beneficiaryId:b.id},data:{status:'inactive',expiryDate:'2020-01-01'}});
      const inactive = await badmintonCheckInRoster(db,{q:'',category:'SOCIAL',page:1,pageSize:20,status:'inactive'});assert.equal(inactive.totalInactiveStudents,1);assert.equal(inactive.rows[0].id,b.id);assert.equal(inactive.totalActiveStudents,2);
      assert.equal((await request(buyer,'/people/people/'+b.id)).data.attendance.length,5);
      const quote = await quoteBadmintonRenewal(db,buyer,bee.id);assert.equal(quote.carriedSessions,0);
    });
    await t.test('staff payments require employee and online reference and produce one audited receipt', async () => {
      const cart = { purchaserId: buyer.id, items: [items[1], items[4]] }, q = await quoteBadmintonCart(db, fo, cart), request = { ...cart, revision: q.revision, requestKey: randomUUID(), confirmed: true };
      await assert.rejects(checkoutBadmintonCart(db, fo, request), /./);
      await assert.rejects(checkoutBadmintonCart(db, fo, { ...request, payment: { paymentMethod: 'Online Payment', employeeName: 'Desk' } }), /./);
      const order = await checkoutBadmintonCart(db, fo, { ...request, payment: { paymentMethod: 'Online Payment', employeeName: 'Desk Employee', transactionId: 'BENEFICIARY-RECEIPT' } });
      const receipt = await db.transaction.findFirstOrThrow({ where: { resourceId: order.id } }); assert.equal(receipt.staff, 'Desk Employee'); assert.equal(receipt.externalReference, 'beneficiary-receipt'); assert.equal(receipt.confirmationMode, 'MANUAL');
      await assert.rejects(checkoutBadmintonCart(db, fo, { ...request, requestKey: randomUUID(), payment: { paymentMethod: 'Online Payment', employeeName: 'Desk Employee', transactionId: 'BENEFICIARY-RECEIPT' } }));
    });
    await t.test('attendee relationships, deletion authorization and historical entitlements survive removal', async () => {
      assert.equal((await request(buyer, '/people', { name: 'Invalid relationship', relationship: 'Cousin' })).status, 400);
      assert.equal((await request(buyer, '/people', { name: 'Missing relationship' })).status, 400);
      assert.equal((await request(other, '/people/' + c.id, undefined, 'DELETE')).status, 404);
      const renamed = await request(buyer, '/people/' + c.id, { name: 'Cee Updated', relationship: 'Brother' }, 'PATCH');
      assert.equal(renamed.data.id, c.id); assert.equal(renamed.data.relationship, 'Brother');
      const before = (await request(buyer, '/people/people/' + c.id)).data;
      assert.equal((await request(buyer, '/people/' + c.id, undefined, 'DELETE')).status, 204);
      assert.equal((await request(buyer, '/people/' + c.id, undefined, 'DELETE')).status, 204);
      assert.ok(!(await request(buyer, '/people')).data.some((row: {id:string}) => row.id === c.id));
      const after = (await request(buyer, '/people/people/' + c.id)).data;
      assert.deepEqual(after.packages, before.packages); assert.deepEqual(after.attendance, before.attendance); assert.deepEqual(after.payments, before.payments);
      await assert.rejects(quoteBadmintonCart(db, buyer, { items: [items[4]] }), /Beneficiary not found/);
    });
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); await db.$disconnect(); rmSync(dir, { recursive: true, force: true }); }
});

test('additive beneficiary migration retains legacy ownership, attendance and ledger byte for byte', () => {
  const dir = mkdtempSync(join(tmpdir(), 'beneficiary-migration-')), sql = new DatabaseSync(join(dir, 'db')), root = new URL('../prisma/migrations/', import.meta.url);
  try {
    const migrations = readdirSync(root).filter(name => /^\d/.test(name)).sort(), latest = '20261215100000_badminton_beneficiaries';
    for (const name of migrations.filter(name => name < latest)) sql.exec(readFileSync(new URL(`${name}/migration.sql`, root), 'utf8'));
    sql.exec(`INSERT INTO "User" (id,name,email) VALUES ('legacy-member','Original member','legacy@migration.test');
      INSERT INTO "BadmintonPackage" (id,title,price,sessions,validity,description) VALUES ('legacy-package','Legacy package',100,10,30,'');
      INSERT INTO "BadmintonPackagePurchase" (id,code,userId,packageId,packageName,price) VALUES ('legacy-purchase','LEGACY','legacy-member','legacy-package','Legacy package',100);
      INSERT INTO "BadmintonEnrollment" (id,studentId,userId,studentName,phone,packageId,packageName,sessionsTotal,sessionsRemaining,startDate,expiryDate,purchaseId) VALUES ('legacy-enrollment','legacy-member','legacy-member','Original member','','legacy-package','Legacy package',10,9,'2026-11-01','2026-11-30','legacy-purchase');
      INSERT INTO "BadmintonCheckIn" (id,enrollmentId,date,time) VALUES ('legacy-attendance','legacy-enrollment','2026-11-04','10:00');
      INSERT INTO "Transaction" (id,userId,date,customer,business,item,amount,discount,tax,finalAmount,paymentMethod,staff,status) VALUES ('legacy-ledger','legacy-member','2026-11-01','Original member','Badminton','Legacy package',100,0,0,100,'Cash','Original FO','paid');`);
    const before = new Map(['BadmintonPackage', 'BadmintonPackagePurchase', 'BadmintonEnrollment', 'BadmintonCheckIn', 'Transaction'].map(table => [table, sql.prepare(`SELECT * FROM "${table}"`).all()]));
    sql.exec(readFileSync(new URL(`${latest}/migration.sql`, root), 'utf8'));
    for (const [table, original] of before) {
      const columns = Object.keys(original[0]).map(key => `"${key}"`).join(',');
      assert.deepEqual(sql.prepare(`SELECT ${columns} FROM "${table}"`).all(), original);
    }
    assert.equal(sql.prepare('SELECT beneficiaryId FROM "BadmintonEnrollment"').get()!.beneficiaryId, null);
    assert.equal(sql.prepare('SELECT validityUnit FROM "BadmintonPackage"').get()!.validityUnit, 'DAYS');
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { sql.close(); rmSync(dir, { recursive: true, force: true }); }
});
