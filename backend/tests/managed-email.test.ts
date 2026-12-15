import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import type { Auth } from 'firebase-admin/auth';
import { prepareManagedEmailChange } from '../src/services/managedEmail.js';
import { createSessionService } from '../src/services/authSession.js';
import { adminPhonePattern } from '../src/domain/customerPhone.js';

test('Admin phone format accepts only a local 09 prefix and 9–11 digits',()=>{
 for(const value of ['091234567','0912345678','09123456789'])assert.ok(adminPhonePattern.test(value));
 for(const value of ['', '123456789','+959123456789','09123456','091234567890','09 123456789','09abcdefghi'])assert.equal(adminPhonePattern.test(value),false);
});
test('managed email changes preserve account identity and compensate Firebase on database failure',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'managed-email-')),file=join(dir,'db'),sql=new DatabaseSync(file),root=new URL('../prisma/migrations/',import.meta.url);
 for(const name of readdirSync(root).filter(name=>/^\d/.test(name)).sort())sql.exec(readFileSync(new URL(`${name}/migration.sql`,root),'utf8'));sql.close();
 const db=new PrismaClient({datasources:{db:{url:`file:${file}`}}});
 try{
  const user=await db.user.create({data:{name:'Managed account',email:'original@example.test',firebaseUid:'canonical-uid',phone:'09123456789',passwordHash:'unchanged-password-hash'}});
  await db.authIdentity.createMany({data:[{userId:user.id,kind:'email',value:user.email},{userId:user.id,kind:'firebase',value:user.firebaseUid!}]});
  await createSessionService(db).issue(db,user,'database_password',[]);
  let authority={uid:user.firebaseUid!,email:user.email,emailVerified:true};let calls=0;
  let revocations=0;
  const firebase={revokeRefreshTokens:async()=>{revocations++;},getUser:async()=>({...authority}),getUserByEmail:async()=>({...authority}),updateUser:async(_uid:string,data:Partial<typeof authority>)=>{calls++;authority={...authority,...data};return {...authority};}} as unknown as Pick<Auth,'getUser'|'getUserByEmail'|'updateUser'|'revokeRefreshTokens'>;
  const change=async(email:string,fail=false)=>{
   let rollback:(()=>Promise<void>)|undefined;
   try{return await db.$transaction(async tx=>{const current=await tx.user.findUniqueOrThrow({where:{id:user.id}});const plan=await prepareManagedEmailChange(tx,current,email,firebase);rollback=plan.rollback;await plan.record();if(fail)throw new Error('Later profile write failed');return tx.user.update({where:{id:user.id},data:{email,emailVerified:false}});});}
   catch(error){await rollback?.();throw error;}
  };
  await t.test('duplicate application and reserved sign-in emails never modify Firebase',async()=>{
   const other=await db.user.create({data:{name:'Other',email:'Existing@Example.test'}});
   await db.authIdentity.create({data:{userId:other.id,kind:'email',value:'reserved@example.test'}});
   for(const email of ['existing@example.test','reserved@example.test'])await assert.rejects(change(email),/already used/);
   assert.equal(calls,0);
  });
  await t.test('later database errors restore Firebase, identities and active sessions',async()=>{
   await assert.rejects(change('failed@example.test',true),/Later profile write failed/);
   assert.equal(authority.email,user.email);assert.equal(authority.emailVerified,true);
   assert.equal((await db.user.findUniqueOrThrow({where:{id:user.id}})).email,user.email);
   assert.equal(await db.authIdentity.count({where:{value:'failed@example.test'}}),0);
   assert.equal(await db.authSession.count({where:{userId:user.id,revokedAt:null}}),1);
  });
  await t.test('successful change updates Firebase and alias, revokes sessions and keeps the user ID and password',async()=>{
   const saved=await change('updated@example.test');assert.equal(saved.id,user.id);assert.equal(saved.firebaseUid,user.firebaseUid);assert.equal(saved.passwordHash,user.passwordHash);assert.equal(saved.phone,user.phone);assert.equal(saved.emailVerified,false);
   assert.ok(revocations>0);assert.equal(authority.email,saved.email);assert.equal(authority.emailVerified,false);
   assert.equal(await db.authIdentity.count({where:{kind:'email',value:user.email}}),0);
   assert.equal((await db.authIdentity.findUniqueOrThrow({where:{kind_value:{kind:'email',value:saved.email}}})).userId,user.id);
   assert.equal(await db.authSession.count({where:{userId:user.id,revokedAt:null}}),0);
   assert.equal(await db.authIdentity.count({where:{userId:user.id,kind:'firebase',value:user.firebaseUid!}}),1);
  });
  await t.test('legacy accounts recover their own canonical UID from the registered identity binding',async()=>{
   const current=await db.user.findUniqueOrThrow({where:{id:user.id}});
   const boundOnly={...firebase,getUserByEmail:async()=>{throw new Error('An email lookup must not replace a registered UID');}};
   const plan=await db.$transaction(tx=>prepareManagedEmailChange(tx,{...current,firebaseUid:null},'recovered@example.test',boundOnly));
   assert.equal(plan.uid,user.firebaseUid);assert.equal(authority.email,'recovered@example.test');await plan.rollback?.();assert.equal(authority.email,current.email);
  });
  await t.test('an unbound Firebase account cannot be taken over by email lookup',async()=>{
   const current=await db.user.findUniqueOrThrow({where:{id:user.id}});const rollbackCalls=calls;
   await assert.rejects(db.$transaction(tx=>prepareManagedEmailChange(tx,{...current,id:'not-the-owner',firebaseUid:null},'unbound@example.test',firebase)),/must be linked/);
   assert.equal(calls,rollbackCalls);
  });
 }finally{await db.$disconnect();rmSync(dir,{recursive:true,force:true});}
});
