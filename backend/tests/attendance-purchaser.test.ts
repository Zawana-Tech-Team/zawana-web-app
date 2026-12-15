import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,readdirSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { badmintonPurchasers } from '../src/services/badmintonPurchasers.js';
import { createBadmintonBeneficiariesRouter } from '../src/routes/badmintonBeneficiaries.js';
import { createAttendanceRouter } from '../src/routes/attendance.js';
import { createSessionService } from '../src/services/authSession.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { today } from '../src/services/courtPolicy.js';

test('attendance resolves registered purchasers independently for each self, gifted and legacy entitlement',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'attendance-purchasers-')),file=join(dir,'db'),sql=new DatabaseSync(file),root=new URL('../prisma/migrations/',import.meta.url);
 for(const name of readdirSync(root).filter(name=>/^\d/.test(name)).sort())sql.exec(readFileSync(new URL(`${name}/migration.sql`,root),'utf8'));sql.close();
 const db=new PrismaClient({datasources:{db:{url:`file:${file}`}}}),sessions=createSessionService(db),auth=createAuthMiddleware(sessions),app=express();app.use(express.json());app.use('/people',createBadmintonBeneficiariesRouter(db,auth));app.use('/attendance',createAttendanceRouter(db,auth));app.use(errorHandler);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const address=server.address();assert.ok(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}`;
 try{
  const makeUser=(name:string,role:'member'|'admin'|'badminton_fo'='member')=>db.user.create({data:{name,email:`${name.replaceAll(' ','-')}@payer.test`,role}});
  const contact=await makeUser('Beneficiary account'),first=await makeUser('Registered purchaser B'),second=await makeUser('Registered purchaser C'),admin=await makeUser('Admin','admin'),fo=await makeUser('FO','badminton_fo');
  const dependent=await db.badmintonBeneficiary.create({data:{name:'Customer A',purchaserId:contact.id}}),pkg=await db.badmintonPackage.create({data:{title:'Foundation twelve',price:120000,sessions:12,validity:30,description:''}});
  const enroll=async(key:string,userId:string|null,beneficiaryId:string|null=null,purchaseId:string|null=null)=>db.badmintonEnrollment.create({data:{studentId:beneficiaryId||userId||key,userId,beneficiaryId,studentName:beneficiaryId?dependent.name:'Attendee snapshot',phone:'',packageId:pkg.id,packageName:pkg.title,sessionsTotal:12,sessionsRemaining:8,startDate:today(),expiryDate:'2099-01-01',purchaseId}});
  const purchase=async(key:string,buyerId:string,beneficiaryId:string|null)=>db.badmintonPackagePurchase.create({data:{code:key,userId:buyerId,beneficiaryId,packageId:pkg.id,packageName:pkg.title,price:pkg.price,status:'PAID'}});
  const ownPurchase=await purchase('OWN',first.id,null),own=await enroll('own',first.id,null,ownPurchase.id);
  const firstPurchase=await purchase('GIFT-B',first.id,dependent.id),giftB=await enroll('gift-b',contact.id,dependent.id,firstPurchase.id);
  const secondPurchase=await purchase('GIFT-C',second.id,dependent.id),giftC=await enroll('gift-c',contact.id,dependent.id,secondPurchase.id);
  const manual=await enroll('manual',contact.id),legacy=await enroll('legacy',contact.id),unknown=await enroll('unlinked-walkin',null);
  await db.transaction.create({data:{resourceType:'badminton_enrollment',resourceId:manual.id,userId:second.id,date:today(),customer:'Old receipt label',business:'Badminton',item:pkg.title,amount:120000,discount:0,tax:0,finalAmount:120000,paymentMethod:'Cash',staff:fo.name,status:'paid'}});
  const visit=await db.badmintonCheckIn.create({data:{enrollmentId:giftB.id,date:today(),time:'10:00'}});
  await t.test('purchase and payment links take precedence over an attendee/contact account',async()=>{
   const resolved=await badmintonPurchasers(db,[own.id,giftB.id,giftC.id,manual.id,legacy.id,unknown.id]);
   assert.deepEqual(resolved.get(own.id),{id:first.id,name:first.name});assert.deepEqual(resolved.get(giftB.id),{id:first.id,name:first.name});assert.deepEqual(resolved.get(giftC.id),{id:second.id,name:second.name});assert.deepEqual(resolved.get(manual.id),{id:second.id,name:second.name});assert.deepEqual(resolved.get(legacy.id),{id:contact.id,name:contact.name});assert.equal(resolved.get(unknown.id),null);
  });
  await t.test('Admin and FO get the same per-package payer data in both attendance overview routes',async()=>{
   for(const actor of [admin,fo]){
    const token=(await sessions.issue(db,actor,'database_password',[])).accessToken,headers={Authorization:`Bearer ${token}`};
    const response=await fetch(`${base}/people/people/${dependent.id}`,{headers});assert.equal(response.status,200);const detail=await response.json();assert.equal(detail.name,dependent.name);assert.equal(detail.purchasers.length,2);assert.equal(detail.packages.find((row:{id:string})=>row.id===giftB.id).purchasedBy.name,first.name);assert.equal(detail.packages.find((row:{id:string})=>row.id===giftC.id).purchasedBy.name,second.name);
    const attendance=await fetch(`${base}/attendance/package/${visit.id}/detail`,{headers});assert.equal(attendance.status,200);const overview=await attendance.json();assert.equal(overview.history[0].package.purchasedBy.name,first.name);assert.equal(overview.activePackages.find((row:{id:string})=>row.id===giftC.id).purchasedBy.name,second.name);
   }
  });
  await t.test('multi-item order purchaser is resolved from the original registered checkout account',async()=>{
   const order=await db.badmintonOrder.create({data:{id:'ORDER-PAYER',requestHash:'test-checkout-hash',purchaserId:second.id,total:120000,status:'PAID'}});
   const item=await db.badmintonPackagePurchase.create({data:{code:'ORDER-ITEM',userId:first.id,beneficiaryId:dependent.id,packageId:pkg.id,packageName:pkg.title,price:120000,status:'PAID',orderId:order.id}});
   const entitlement=await enroll('order',contact.id,dependent.id,item.id);
   assert.deepEqual((await badmintonPurchasers(db,[entitlement.id])).get(entitlement.id),{id:second.id,name:second.name});
  });
  await t.test('inactive original purchasing accounts remain visible in historical records',async()=>{
   await db.user.update({where:{id:first.id},data:{active:false,deletedAt:new Date()}});assert.equal((await badmintonPurchasers(db,[giftB.id])).get(giftB.id)?.name,first.name);
  });
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));await db.$disconnect();rmSync(dir,{recursive:true,force:true});}
});
