import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import express from 'express';
import { badmintonCheckInRoster } from '../src/services/badmintonCheckInRoster.js';
import { createBadmintonCheckInRosterRouter } from '../src/routes/badmintonCheckInRoster.js';
import { createSessionService } from '../src/services/authSession.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { today } from '../src/services/courtPolicy.js';
import { addDateKeyDays } from '../src/utils/dateKeys.js';
import { recordManualBadmintonVisit } from '../src/services/badmintonManualCheckIn.js';
import { correctBadmintonVisit } from '../src/services/badmintonAttendance.js';
import { confirmManualPayment, fingerprint, operationId } from '../src/services/manualPayments.js';
import { renewBadmintonPackage } from '../src/services/badmintonRenewals.js';

test('usable-package customer classification, category counts and lifecycle changes', async t => {
  const directory=mkdtempSync(join(tmpdir(),'zawana-check-in-roster-')),file=join(directory,'qa.db'),sql=new DatabaseSync(file),migrations=new URL('../prisma/migrations/',import.meta.url);
  for(const name of readdirSync(migrations).filter(name=>/^\d/.test(name)).sort())sql.exec(readFileSync(new URL(`${name}/migration.sql`,migrations),'utf8'));sql.close();
  const db=new PrismaClient({datasources:{db:{url:`file:${file}`}}}),date=today(),shift=(days:number)=>addDateKeyDays(date,days),filters={q:'',category:'',page:1,pageSize:20};
  try {
    const categories=new Map<string,string>();
    for(const [code,name] of [['SOCIAL','Social'],['FOUNDATION','Foundation'],['PATHWAY','Pathway'],['FUTURE_CATEGORY','Future category']])categories.set(code,(await db.badmintonPackageCategory.upsert({where:{code},create:{name,code},update:{}})).id);
    const catalog=new Map<string,string>();for(const [code,id] of categories)catalog.set(code,(await db.badmintonPackage.create({data:{title:`${code} package`,description:'Roster fixture',sessions:5,validity:30,price:10000,categoryId:id}})).id);
    const member=(name:string)=>db.user.create({data:{name,email:`${randomUUID()}@roster.test`,phone:'099123456',role:'member'}});
    const enroll=(studentId:string,categoryCode='SOCIAL',extra:object={})=>db.badmintonEnrollment.create({data:{studentId,userId:studentId,studentName:studentId,phone:'099000000',packageId:catalog.get(categoryCode)!,packageName:`${categoryCode} package`,categoryCode,sessionsTotal:5,sessionsRemaining:3,startDate:shift(-20),expiryDate:shift(20),...extra}});
    const mixed=await member('Mixed Customer'),multi=await member('Multiple Packages'),expired=await member('Expired Customer'),exhausted=await member('Exhausted Customer'),pending=await member('Never Activated Customer'),unknown=await member('Legacy Exhaustion'),future=await member('Future Start'),draft=await member('Draft Enrollment');
    await enroll(mixed.id);await enroll(mixed.id,'FOUNDATION',{expiryDate:shift(-10)});
    await enroll(multi.id);await enroll(multi.id);await enroll(multi.id,'PATHWAY');
    await enroll(expired.id,'FOUNDATION',{expiryDate:shift(-5)});
    const empty=await enroll(exhausted.id,'SOCIAL',{sessionsRemaining:0,status:'inactive'});await enroll(exhausted.id,'FOUNDATION',{expiryDate:shift(-15)});
    await db.badmintonCheckIn.create({data:{enrollmentId:empty.id,memberId:exhausted.id,categoryCode:'SOCIAL',date:shift(-2),time:'09:00',sessionsUsed:1}});
    await db.badmintonCheckIn.create({data:{enrollmentId:empty.id,memberId:exhausted.id,categoryCode:'SOCIAL',date:shift(-1),time:'09:00',status:'late',sessionsUsed:0}});
    const purchase=await db.badmintonPackagePurchase.create({data:{code:'PENDING-ROSTER',userId:pending.id,packageId:catalog.get('FOUNDATION')!,packageName:'Foundation pending activation',price:10000,status:'PENDING'}});
    await enroll(unknown.id,'SOCIAL',{status:'inactive',sessionsRemaining:0});await enroll(future.id,'SOCIAL',{startDate:shift(1)});await enroll(draft.id,'SOCIAL',{status:'pending'});
    const never=await member('Never Purchased'),disabled=await member('Disabled Account');await enroll(disabled.id);await db.user.update({where:{id:disabled.id},data:{active:false}});
    const renewedMember=await member('Renewed Member'),source=await enroll(renewedMember.id,'SOCIAL',{status:'inactive'});const renewal=await enroll(renewedMember.id,'SOCIAL',{renewalOfId:source.id});
    const roster=(extra:object={},day=date)=>badmintonCheckInRoster(db,{...filters,...extra},day);
    await t.test('activated, started, unexpired packages with positive sessions only; unique global customers',async()=>{
      const data=await roster();assert.equal(data.totalActiveStudents,3);assert.equal(data.totalInactiveStudents,6);assert.equal(data.total,3);assert.deepEqual(data.rows.map(row=>row.id).sort(),[mixed.id,multi.id,renewedMember.id].sort());assert.equal(data.rows.find(row=>row.id===multi.id)!.packages.length,3);assert.deepEqual(data.rows.find(row=>row.id===renewedMember.id)!.packages.map(row=>row.id),[renewal.id]);assert.ok(data.rows.every(row=>row.packages.every(entry=>entry.eligible&&entry.sessionsRemaining>0)));
      assert.ok(!data.rows.some(row=>row.id===never.id||row.id===disabled.id));
    });
    await t.test('global status precedes category; an expired Foundation never puts a usable Social customer in Inactive',async()=>{
      const active=await roster({category:'FOUNDATION'}),inactive=await roster({category:'FOUNDATION',status:'inactive'});assert.equal(active.categories.find(row=>row.code==='FOUNDATION')!.activeStudents,0);assert.equal(active.categories.find(row=>row.code==='FOUNDATION')!.inactiveStudents,3);assert.equal(active.totalActiveStudents,0);assert.equal(active.totalInactiveStudents,3);assert.equal(active.total,0);assert.equal(inactive.total,3);assert.ok(!inactive.rows.some(row=>row.id===mixed.id));assert.ok(inactive.rows.every(row=>row.packages.every(entry=>entry.categoryCode==='FOUNDATION')));
      const social=await roster({category:'SOCIAL'});assert.equal(social.totalActiveStudents,3);assert.equal(social.totalInactiveStudents,4);assert.equal(social.total,3);assert.equal((await roster({category:'SOCIAL',status:'inactive'})).total,4);
      const pathway=await roster({category:'PATHWAY'});assert.equal(pathway.totalActiveStudents,1);assert.equal(pathway.totalInactiveStudents,0);assert.equal(pathway.rows[0].id,multi.id);assert.ok(pathway.categories.some(row=>row.code==='FUTURE_CATEGORY'));
    });
    await t.test('inactive reasons, genuine stop dates, independent attendance and never-activated labels',async()=>{
      const data=await roster({status:'inactive'}),byId=(id:string)=>data.rows.find(row=>row.id===id)!;
      assert.equal(byId(expired.id).lastActiveDate,shift(-5));assert.equal(byId(expired.id).packages[0].inactiveReason,'Expired');assert.equal(byId(expired.id).lastAttendanceDate,null);
      assert.equal(byId(exhausted.id).lastActiveDate,shift(-2));assert.equal(byId(exhausted.id).lastAttendanceDate,shift(-1));assert.equal(byId(exhausted.id).packages.find(row=>row.categoryCode==='SOCIAL')!.inactiveReason,'No Remaining Sessions');
      assert.equal(byId(pending.id).neverActivated,true);assert.equal(byId(pending.id).lastActiveDate,null);assert.equal(byId(pending.id).packages[0].inactiveReason,'Not Activated');assert.equal(byId(pending.id).packages[0].canActivate,true);assert.equal(byId(pending.id).packages[0].activationAmount,10000);
      assert.equal(byId(unknown.id).lastActiveDate,null,'Do not invent an expiry date for legacy exhaustion without a recorded deduction');assert.equal(byId(unknown.id).neverActivated,false);
      for(const id of [future.id,draft.id]){assert.equal(byId(id).neverActivated,true);assert.equal(byId(id).packages[0].inactiveReason,'Not Activated');assert.equal(byId(id).packages[0].canRenew,false);}
    });
    await t.test('search counts match lists; pagination never limits button totals',async()=>{
      const found=await roster({q:'mIxEd'});assert.equal(found.totalActiveStudents,1);assert.equal(found.totalInactiveStudents,0);assert.equal(found.total,1);
      const before=await roster();await db.badmintonEnrollment.createMany({data:Array.from({length:520},(_,i)=>({studentId:`walkin-${i}`,studentName:`Walk-in ${String(i).padStart(3,'0')}`,phone:`098${String(i).padStart(6,'0')}`,packageId:catalog.get('SOCIAL')!,packageName:'Walk-in Social',categoryCode:'SOCIAL',sessionsTotal:5,sessionsRemaining:5,startDate:shift(-1),expiryDate:shift(20)}))});
      const data=await roster({page:999,category:'SOCIAL'});assert.equal(data.totalActiveStudents,523);assert.equal(data.totalInactiveStudents,before.totalInactiveStudents-2);assert.equal(data.total,523);assert.equal(data.page,27);assert.equal(data.rows.length,3);
      const page=await roster({status:'inactive',pageSize:1,category:'FOUNDATION'});assert.equal(page.rows.length,1);assert.equal(page.total,3);assert.equal(page.totalInactiveStudents,3);assert.equal(page.totalActiveStudents,0);
    });
    await t.test('expiry and start dates reclassify automatically without a write or login activity',async()=>{
      const initial=await roster({q:'Future Start'});assert.equal(initial.totalInactiveStudents,1);assert.equal((await roster({q:'Future Start'},shift(1))).totalActiveStudents,1);
      const state=await db.badmintonEnrollment.findMany({orderBy:{id:'asc'}});await db.user.update({where:{id:expired.id},data:{lastLoginAt:new Date()}});assert.equal((await roster({q:'Expired Customer',status:'inactive'})).rows[0].lastActiveDate,shift(-5));assert.deepEqual(await db.badmintonEnrollment.findMany({orderBy:{id:'asc'}}),state);
      const ended=await roster({q:'Mixed Customer',status:'inactive'},shift(21));assert.equal(ended.totalInactiveStudents,1);assert.equal(ended.rows[0].lastActiveDate,shift(20));
    });
    const staff=await db.user.create({data:{name:'Roster FO',email:'roster-fo@test.local',role:'badminton_fo'}});
    await t.test('purchase activation changes status once and retains the existing receipt/payment rules',async()=>{
      const before=await db.transaction.count();await confirmManualPayment(db,staff,'badminton_package',purchase.id,'Cash',{paymentMethod:'Cash',employeeName:staff.name});await confirmManualPayment(db,staff,'badminton_package',purchase.id,'Cash',{paymentMethod:'Cash',employeeName:staff.name});
      const active=await roster({q:'Never Activated Customer'});assert.equal(active.totalActiveStudents,1);assert.equal(active.totalInactiveStudents,0);assert.equal(active.rows[0].packages.length,1);assert.equal(active.rows[0].packages[0].kind,'enrollment');assert.equal(await db.transaction.count(),before+1);assert.equal(await db.badmintonEnrollment.count({where:{purchaseId:purchase.id}}),1);
    });
    await t.test('final deduction, correction and renewal update counts and last-active without altering check-in rules',async()=>{
      const customer=await member('Last Session Customer'),pkg=await enroll(customer.id,'SOCIAL',{sessionsTotal:1,sessionsRemaining:1});assert.equal((await roster({q:customer.name})).totalActiveStudents,1);
      const key=randomUUID(),visit=await recordManualBadmintonVisit(db,staff.id,{enrollmentId:pkg.id,requestKey:key});await recordManualBadmintonVisit(db,staff.id,{enrollmentId:pkg.id,requestKey:key});let data=await roster({q:customer.name,status:'inactive'});assert.equal(data.totalActiveStudents,0);assert.equal(data.totalInactiveStudents,1);assert.equal(data.rows[0].lastActiveDate,date);assert.equal(data.rows[0].packages[0].inactiveReason,'No Remaining Sessions');
      await db.$transaction(tx=>correctBadmintonVisit(tx,visit.checkInId,staff.id,'excused','Correct mistaken check-in'));assert.equal((await roster({q:customer.name})).totalActiveStudents,1);
      await db.$transaction(tx=>correctBadmintonVisit(tx,visit.checkInId,staff.id,'present','Attendance verified'));assert.equal((await roster({q:customer.name})).totalInactiveStudents,1);
      const requestKey=operationId(staff.id,randomUUID());const renewed=await renewBadmintonPackage(db,staff,pkg.id,{packageId:catalog.get('SOCIAL')!,paymentMethod:'Cash',employeeName:staff.name,discountPercent:0,requestKey,requestHash:fingerprint([pkg.id,requestKey])});data=await roster({q:customer.name});assert.equal(data.totalActiveStudents,1);assert.equal(data.totalInactiveStudents,0);assert.deepEqual(data.rows[0].packages.map(row=>row.id),[renewed.id]);
    });
    await t.test('late attendance corrections record the actual exhaustion date separately from attendance',async()=>{
      const customer=await member('Corrected Past Visit'),pkg=await enroll(customer.id,'SOCIAL',{sessionsRemaining:0,status:'inactive'});const visit=await db.badmintonCheckIn.create({data:{enrollmentId:pkg.id,memberId:customer.id,categoryCode:'SOCIAL',date:shift(-4),time:'09:00',sessionsUsed:1}});
      await db.attendanceModification.create({data:{bookingId:`package:${visit.id}`,actorId:staff.id,reason:'Historical correction',previous:JSON.stringify({enrollmentId:pkg.id,sessionsUsed:0}),current:JSON.stringify({enrollmentId:pkg.id,sessionsUsed:1}),createdAt:new Date(`${shift(-1)}T12:00:00Z`)}});
      const row=(await roster({q:customer.name,status:'inactive'})).rows[0];assert.equal(row.lastActiveDate,shift(-1));assert.equal(row.lastAttendanceDate,shift(-4));
    });
    await t.test('authorized no-store endpoint and validated status/query parameters',async()=>{
      const sessions=createSessionService(db),app=express();app.use('/students',createBadmintonCheckInRosterRouter(db,createAuthMiddleware(sessions)));app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.name==='ZodError'?400:error.statusCode||500).json({message:error.message}));const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/students`;
      try {for(const role of ['admin','badminton_fo','member','coach'] as const){const user=await db.user.create({data:{name:role,email:`${role}@roster-access.test`,role}}),token=(await sessions.issue(db,user,'database_password',[])).accessToken,headers={Authorization:`Bearer ${token}`},response=await fetch(base,{headers});assert.equal(response.status,['admin','badminton_fo'].includes(role)?200:403);if(role==='badminton_fo'){assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await fetch(base+'?page=0',{headers})).status,400);assert.equal((await fetch(base+'?status=all',{headers})).status,400);}}assert.equal((await fetch(base)).status,401);}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
    });
  } finally {await db.$disconnect();rmSync(directory,{recursive:true,force:true});}
});
