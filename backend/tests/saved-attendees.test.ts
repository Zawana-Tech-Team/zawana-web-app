import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { saveAttendee, removeAttendee } from '../src/services/savedAttendees.js';
import { userActivity } from '../src/services/userActivity.js';
import { checkoutBadmintonCart, quoteBadmintonCart } from '../src/services/badmintonCheckout.js';
import { renewBadmintonPackage, quoteBadmintonRenewal } from '../src/services/badmintonRenewals.js';
import { randomUUID } from 'node:crypto';

test('saved attendee concurrency, identity, retained history and combined activity filtering', async t => {
 const dir = mkdtempSync(join(tmpdir(), 'saved-attendees-')), file = join(dir, 'qa.db'), sql = new DatabaseSync(file);
 const root = new URL('../prisma/migrations/', import.meta.url);
 for (const name of readdirSync(root).filter(name => /^\d/.test(name)).sort()) sql.exec(readFileSync(new URL(`${name}/migration.sql`, root), 'utf8'));
 sql.close();
 const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
 try {
  const buyer = await db.user.create({ data: { name: 'Buyer', email: 'buyer@attendees.test', role: 'member' } });
  const other = await db.user.create({ data: { name: 'Other', email: 'other@attendees.test', role: 'member' } });
  const cat = await db.badmintonPackageCategory.findUniqueOrThrow({ where: { code: 'SOCIAL' } });
  const foundation = await db.badmintonPackageCategory.findUniqueOrThrow({ where: { code: 'FOUNDATION' } });
  const pkg = await db.badmintonPackage.create({ data: { title: 'Family Social', price: 999, sessions: 10, validity: 30, description: '', categoryId: cat.id } });
  const pkg2 = await db.badmintonPackage.create({ data: { title: 'Family Foundation', price: 777, sessions: 5, validity: 30, description: '', categoryId: foundation.id } });
  const person = await saveAttendee(db, buyer.id, { name: 'First Child', relationship: 'Daughter' });
  await t.test('duplicates and concurrent writes respect five saved entries excluding self', async () => {
   await assert.rejects(saveAttendee(db, buyer.id, { name: '  FIRST   CHILD ', relationship: 'Sister' }), /already saved/);
   for (const name of ['Second', 'Third', 'Fourth']) await saveAttendee(db, buyer.id, { name, relationship: 'Brother' });
   const result = await Promise.allSettled(['Fifth', 'Sixth'].map(name => saveAttendee(db, buyer.id, { name, relationship: 'Mother' })));
   assert.equal(result.filter(row => row.status === 'fulfilled').length, 1);
   assert.equal(result.filter(row => row.status === 'rejected').length, 1);
   assert.equal(await db.badmintonBeneficiary.count({ where: { purchaserId: buyer.id, removedAt: null } }), 5);
   await assert.rejects(saveAttendee(db, other.id, { name: 'Stolen', relationship: 'Sister' }, person.id), /not found/);
   await assert.rejects(removeAttendee(db, other.id, person.id), /not found/);
  });
  const items = [{ packageId: pkg.id, beneficiaryId: null }, { packageId: pkg.id, beneficiaryId: person.id }, { packageId: pkg2.id, beneficiaryId: person.id }];
  const q = await quoteBadmintonCart(db, buyer, { items });
  const order = await checkoutBadmintonCart(db, buyer, { items, revision: q.revision, requestKey: randomUUID(), confirmed: true });
  const source = order.purchases.find(row => row.packageId === pkg.id && row.beneficiaryId === person.id)!.enrollment!;
  await db.badmintonCheckIn.create({ data: { enrollmentId: source.id, date: source.startDate, time: '10:00', status: 'present' } });
  const renewalQuote = await quoteBadmintonRenewal(db, buyer, source.id), key = randomUUID();
  const renewed = await renewBadmintonPackage(db, buyer, source.id, { revision: renewalQuote.revision, requestKey: key, requestHash: key, paymentMethod: 'Manual (simulated)', discountPercent: 0 });
  await t.test('renaming preserves multiple categories, renewal identity and historical snapshots', async () => {
   assert.equal((await saveAttendee(db, buyer.id, { name: 'Renamed Child', relationship: 'Sister' }, person.id)).id, person.id);
   assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({ where: { id: source.id } })).studentName, 'First Child');
   assert.equal(renewed.beneficiaryId, person.id);
   assert.equal(await db.badmintonEnrollment.count({ where: { beneficiaryId: person.id, status: 'active' } }), 2);
  });
  await t.test('combined filters preserve lifecycle events, database category names and paid totals', async () => {
   await db.badmintonPackageCategory.update({ where: { id: cat.id }, data: { name: 'Social from database' } });
   const purchased = await userActivity(db, buyer.id, { kind: 'packages', status: 'purchased', limit: 50 });
   assert.equal(purchased.data.length, 3); assert.equal(purchased.data.reduce((sum, row) => sum + row.package!.amount!, 0), order.total);
   const events = await userActivity(db, buyer.id, { kind: 'purchased_for', category: 'SOCIAL', status: 'renewed' });
   const renewalEvent=events.data.find(row=>row.kind==='Package')!;
   assert.equal(events.data.length, 2); assert.equal(renewalEvent.id, renewed.id + ':renewed');
   assert.equal(events.data.filter(row=>row.kind==='Payment').length,1);
   assert.equal(events.categories.find(row=>row.code==='SOCIAL')?.activeCount,1); assert.equal(events.categories.find(row=>row.code==='SOCIAL')?.inactiveCount,1); assert.equal(events.categories.find(row=>row.code==='FOUNDATION')?.activeCount,1);
   assert.equal(renewalEvent.package?.purchasedFor, 'Renamed Child'); assert.equal(renewalEvent.package?.relationship, 'Sister');
   assert.equal(renewalEvent.package?.purchasedBy, buyer.name); assert.equal(renewalEvent.package?.category, 'Social from database');
   await db.badmintonEnrollment.update({ where: { id: renewed.id }, data: { expiryDate: '2020-01-01' } });
   const expired = await userActivity(db, buyer.id, { kind: 'purchased_for', category: 'SOCIAL', status: 'expired' });
   assert.equal(expired.data.length, 1); assert.equal(expired.data[0].status, 'expired'); assert.equal(expired.data[0].package?.currentStatus, 'Expired');
   assert.equal((await userActivity(db, buyer.id, { kind: 'purchased_for', category: 'FOUNDATION' })).data.length, 2);
   assert.equal((await userActivity(db, other.id, { kind: 'packages' })).pagination.total, 0);
  });
  await t.test('Purchased For includes linked payments once and keeps mixed-order totals and recipient shares separate', async () => {
   const receipt=await db.transaction.findFirstOrThrow({where:{resourceType:'badminton_order',resourceId:order.id}});
   const all=await userActivity(db,buyer.id,{kind:'purchased_for',limit:50});
   const matching=all.data.filter(row=>row.id===`payment:${receipt.id}`);
   assert.equal(matching.length,1);
   assert.equal(matching[0].kind,'Payment');assert.equal(matching[0].status,'paid');
   assert.equal(matching[0].payment?.amount,order.total);assert.equal(matching[0].payment?.isOrderTotal,true);
   assert.equal(matching[0].payment?.purchasedBy,buyer.name);
   assert.equal(matching[0].payment?.items.length,2);
   assert.ok(matching[0].payment?.items.every(item=>item.attendeeId===person.id&&item.purchasedFor==='Renamed Child'));
   assert.equal(matching[0].payment?.items.reduce((sum,item)=>sum+(item.amount||0),0),1776);
   const foundationPayments=(await userActivity(db,buyer.id,{kind:'purchased_for',category:'FOUNDATION',status:'purchased'})).data.filter(row=>row.kind==='Payment');
   assert.equal(foundationPayments.length,1);assert.equal(foundationPayments[0].payment?.items.length,1);
   assert.equal(foundationPayments[0].payment?.items[0].categoryCode,'FOUNDATION');
   assert.equal(foundationPayments[0].payment?.items[0].amount,777);assert.equal(foundationPayments[0].payment?.amount,order.total);
   assert.ok((await userActivity(db,buyer.id,{kind:'purchased_for',status:'expired'})).data.every(row=>row.kind!=='Payment'));
   const cart={items:[{packageId:pkg.id,beneficiaryId:null}]},selfQuote=await quoteBadmintonCart(db,buyer,cart);
   const selfOrder=await checkoutBadmintonCart(db,buyer,{...cart,revision:selfQuote.revision,requestKey:randomUUID(),confirmed:true});
   const selfReceipt=await db.transaction.findFirstOrThrow({where:{resourceType:'badminton_order',resourceId:selfOrder.id}});
   assert.ok(!(await userActivity(db,buyer.id,{kind:'purchased_for',limit:50})).data.some(row=>row.id===`payment:${selfReceipt.id}`));
   assert.equal((await userActivity(db,other.id,{kind:'purchased_for'})).pagination.total,0);
   const first=await userActivity(db,buyer.id,{kind:'purchased_for',limit:1});
   const ids=[];
   for(let page=1;page<=first.pagination.totalPages;page++)ids.push(...(await userActivity(db,buyer.id,{kind:'purchased_for',limit:1,page})).data.map(row=>row.id));
   assert.equal(ids.length,first.pagination.total);assert.equal(new Set(ids).size,ids.length);
   assert.equal(ids.filter(id=>id===`payment:${receipt.id}`).length,1);
  });
  await t.test('pagination reaches older histories and separates court rentals from private courses', async () => {
   for (let i = 0; i < 65; i++) await db.booking.create({ data: { code: `ACTIVITY-${i}`, userId: buyer.id, kind: i % 2 ? 'private_course' : 'court', title: `Activity ${i}`, date: '2020-01-01', time: '10:00', location: 'Arena', price: 100 } });
   const first = await userActivity(db, buyer.id, { kind: 'court', limit: 10 }), last = await userActivity(db, buyer.id, { kind: 'court', limit: 10, page: 4 });
   assert.equal(first.pagination.total, 33); assert.equal(last.data.length, 3);
   assert.ok(first.data.every(row => row.kind === 'Court Rental' && !last.data.some(next => next.id === row.id)));
   assert.equal((await userActivity(db, buyer.id, { kind: 'private_course' })).pagination.total, 32);
   assert.ok((await userActivity(db, buyer.id, { kind: 'all', page: 7 })).data.length > 0);
  });
  await t.test('legacy payments resolve the real purchaser and exclude gifts paid by another account', async () => {
   const giftPurchase = await db.badmintonPackagePurchase.create({ data: { code: 'GIFT-FROM-OTHER', userId: other.id, packageId: pkg.id, packageName: pkg.title, price: 123, status: 'PAID' } });
   const base = { studentId: person.id, beneficiaryId: person.id, userId: buyer.id, studentName: person.name, phone: '', packageId: pkg.id, packageName: pkg.title, sessionsTotal: 10, sessionsRemaining: 10, categoryCode: 'SOCIAL', startDate: '2020-01-01', expiryDate: '2099-01-01' };
   const gift = await db.badmintonEnrollment.create({ data: { ...base, purchaseId: giftPurchase.id } });
   const legacy = await db.badmintonEnrollment.create({ data: { ...base, studentId: other.id, userId: other.id, beneficiaryId: null } });
   await db.transaction.create({ data: { userId: buyer.id, resourceType: 'badminton_enrollment', resourceId: legacy.id, date: '2020-01-01', customer: other.name, business: 'Badminton', item: pkg.title, amount: 123, discount: 0, tax: 0, finalAmount: 123, paymentMethod: 'Cash', staff: 'Desk', status: 'paid' } });
   const activity = await userActivity(db, buyer.id, { kind: 'purchased_for', limit: 50 });
   assert.ok(!activity.data.some(row => row.id === gift.id + ':purchased'));
   const recorded = activity.data.find(row => row.id === legacy.id + ':purchased');
   assert.equal(recorded?.package?.purchasedBy, buyer.name); assert.equal(recorded?.package?.amount, 123);
   const manualPayment=activity.data.find(row=>row.payment?.items.some(item=>item.enrollmentId===legacy.id));
   assert.equal(manualPayment?.payment?.amount,123);assert.equal(manualPayment?.payment?.isOrderTotal,false);assert.equal(manualPayment?.payment?.items[0].attendeeId,other.id);
   assert.ok((await userActivity(db, other.id, { kind: 'purchased_for' })).data.some(row => row.id === gift.id + ':purchased'));
  });
  await t.test('archival frees a slot while preserving packages, attendance, payments and renewal access', async () => {
   const before = await db.badmintonEnrollment.findMany({ where: { beneficiaryId: person.id } }), payments = await db.transaction.count();
   await removeAttendee(db, buyer.id, person.id); await removeAttendee(db, buyer.id, person.id);
   assert.equal(await db.badmintonBeneficiary.count({ where: { purchaserId: buyer.id, removedAt: null } }), 4);
   assert.deepEqual(await db.badmintonEnrollment.findMany({ where: { beneficiaryId: person.id } }), before);
   assert.equal(await db.badmintonCheckIn.count({ where: { enrollmentId: source.id } }), 1); assert.equal(await db.transaction.count(), payments);
   await assert.rejects(quoteBadmintonCart(db, buyer, { items: [items[1]] }), /Beneficiary not found/);
   assert.ok(await quoteBadmintonRenewal(db, buyer, renewed.id));
   await saveAttendee(db, buyer.id, { name: 'Replacement attendee', relationship: 'Father' });
   assert.equal(await db.badmintonBeneficiary.count({ where: { purchaserId: buyer.id, removedAt: null } }), 5);
  });
 } finally { await db.$disconnect(); rmSync(dir, { recursive: true, force: true }); }
});

test('saved-attendee migration adds optional metadata without rewriting existing IDs or financial history', () => {
 const dir = mkdtempSync(join(tmpdir(), 'attendee-migration-')), sql = new DatabaseSync(join(dir, 'qa.db'));
 const root = new URL('../prisma/migrations/', import.meta.url), migration = '20261221150000_saved_attendee_management';
 try {
  for (const name of readdirSync(root).filter(name => /^\d/.test(name) && name < migration).sort()) sql.exec(readFileSync(new URL(`${name}/migration.sql`, root), 'utf8'));
  sql.exec(`INSERT INTO "User" (id,name,email) VALUES ('buyer','Buyer','buyer@migration.test');
   INSERT INTO "BadmintonBeneficiary" (id,purchaserId,name) VALUES ('child','buyer','Original Child');
   INSERT INTO "BadmintonPackage" (id,title,price,sessions,validity,description) VALUES ('package','Package',100,10,30,'');
   INSERT INTO "BadmintonPackagePurchase" (id,code,userId,beneficiaryId,packageId,packageName,price) VALUES ('purchase','LEGACY','buyer','child','package','Package',100);
   INSERT INTO "BadmintonEnrollment" (id,studentId,userId,beneficiaryId,studentName,phone,packageId,packageName,sessionsTotal,sessionsRemaining,startDate,expiryDate,purchaseId) VALUES ('enrollment','child','buyer','child','Original Child','','package','Package',10,9,'2020-01-01','2020-01-31','purchase');
   INSERT INTO "BadmintonCheckIn" (id,enrollmentId,date,time) VALUES ('visit','enrollment','2020-01-02','10:00');
   INSERT INTO "Transaction" (id,userId,date,customer,business,item,amount,discount,tax,finalAmount,paymentMethod,staff,status) VALUES ('receipt','buyer','2020-01-01','Buyer','Badminton','Package',100,0,0,100,'Cash','Desk','paid');`);
  const tables = ['BadmintonBeneficiary','BadmintonPackagePurchase','BadmintonEnrollment','BadmintonCheckIn','Transaction'];
  const before = tables.map(table => ({table, rows: sql.prepare(`SELECT * FROM "${table}"`).all()}));
  sql.exec(readFileSync(new URL(`${migration}/migration.sql`, root), 'utf8'));
  for (const {table,rows} of before) assert.deepEqual(sql.prepare(`SELECT ${Object.keys(rows[0]).map(column => `"${column}"`).join(',')} FROM "${table}"`).all(), rows);
  const person = sql.prepare('SELECT relationship,removedAt FROM "BadmintonBeneficiary"').get()!;
  assert.equal(person.relationship, null); assert.equal(person.removedAt, null); assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
 } finally { sql.close(); rmSync(dir, { recursive: true, force: true }); }
});
