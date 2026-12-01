import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PrismaClient } from '@prisma/client';
import * as webpush from 'web-push';
import { dispatchBrowserPush, savePushSubscription, disablePushSubscription, validPushEndpoint, type PushSender } from '../src/services/browserPush.js';

test('browser push preserves recipient ownership, delivery state and notification records',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'zawana-web-push-')),file=join(dir,'qa.db'),sql=new DatabaseSync(file),migrations=new URL('../prisma/migrations/',import.meta.url);
 for(const name of readdirSync(migrations).filter(name=>/^\d/.test(name)).sort())sql.exec(readFileSync(new URL(`${name}/migration.sql`,migrations),'utf8'));sql.close();
 const db=new PrismaClient({datasources:{db:{url:`file:${file}`}}}),keys=webpush.generateVAPIDKeys();
 const previous=[process.env.PUSH_VAPID_PUBLIC_KEY,process.env.PUSH_VAPID_PRIVATE_KEY,process.env.PUSH_VAPID_SUBJECT];
 Object.assign(process.env,{PUSH_VAPID_PUBLIC_KEY:keys.publicKey,PUSH_VAPID_PRIVATE_KEY:keys.privateKey,PUSH_VAPID_SUBJECT:'mailto:push@example.test'});
 try{
  const make=async(role:'admin'|'badminton_fo'|'member')=>db.user.create({data:{role,name:role,email:`${role}@push.test`}}),admin=await make('admin'),fo=await make('badminton_fo'),member=await make('member');
  const subscription=(name:string)=>{const ecdh=createECDH('prime256v1');ecdh.generateKeys();return {endpoint:`https://fcm.googleapis.com/fcm/send/${name}`,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')},sound:true};};
  const adminDevice=subscription('admin'),foDevice=subscription('fo'),memberDevice=subscription('member');
  await db.notification.create({data:{title:'Old unread item',body:'Do not replay backlog on opt-in',audience:'all',createdAt:new Date(Date.now()-60000)}});
  await savePushSubscription(db,admin,adminDevice);await savePushSubscription(db,fo,foDevice);await savePushSubscription(db,member,memberDevice);
  const sent:{endpoint:string;payload:Record<string,unknown>}[]=[],sender:PushSender=async(sub,payload)=>{sent.push({endpoint:sub.endpoint,payload:JSON.parse(payload)});};
  const notice=(title:string,scope:{userId?:string;audience?:string})=>db.notification.create({data:{title,body:'A real domain update',...scope}});
  await t.test('validates trusted HTTPS push services and prevents another account hijacking a device',async()=>{
   for(const url of ['http://fcm.googleapis.com/a','https://127.0.0.1/private','https://fcm.googleapis.com.evil.test/a','https://user:secret@fcm.googleapis.com/a','https://fcm.googleapis.com:444/a'])assert.equal(validPushEndpoint(url),false);
   assert.equal(validPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/device'),true);
   await assert.rejects(savePushSubscription(db,member,{...adminDevice,keys:memberDevice.keys}),/does not match/);
   await assert.rejects(savePushSubscription(db,member,{...memberDevice,keys:{auth:'bad',p256dh:'bad'}}));
   assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{endpoint:adminDevice.endpoint}})).userId,admin.id);
  });
  await t.test('routes member and staff events only to their audience; mute preferences are per device',async()=>{
   await savePushSubscription(db,fo,{...foDevice,sound:false});
   await notice('Admin update',{audience:'admin'});await notice('FO update',{audience:'badminton_fo'});await notice('Member request',{userId:member.id});
   await dispatchBrowserPush(db,sender);assert.equal(sent.length,3);
   assert.equal(sent.find(item=>item.payload.title==='Admin update')?.endpoint,adminDevice.endpoint);assert.equal(sent.find(item=>item.payload.title==='FO update')?.endpoint,foDevice.endpoint);assert.equal(sent.find(item=>item.payload.title==='FO update')?.payload.sound,false);assert.equal(sent.find(item=>item.payload.title==='Member request')?.payload.userId,member.id);
   assert.ok(!JSON.stringify(sent).includes('Old unread item'));await dispatchBrowserPush(db,sender);assert.equal(sent.length,3);assert.equal(await db.notification.count(),4);
  });
  await t.test('concurrent dispatchers claim each recipient delivery once',async()=>{
   await notice('For everyone',{audience:'all'});const before=sent.length;
   const delayed:PushSender=async(sub,payload,options)=>{await new Promise(resolve=>setTimeout(resolve,30));return sender(sub,payload,options);};
   await Promise.all([dispatchBrowserPush(db,delayed),dispatchBrowserPush(db,delayed)]);assert.equal(sent.length,before+3);assert.equal(new Set(sent.filter(item=>item.payload.title==='For everyone').map(item=>item.payload.userId)).size,3);
  });
  await t.test('coach messages reach only the assigned recipient, including historical audience defaults',async()=>{
   const coach=await db.user.create({data:{role:'coach',name:'Assigned coach',email:'assigned@push.test'}}),other=await db.user.create({data:{role:'coach',name:'Other coach',email:'other@push.test'}});
   const device=subscription('assigned-coach');await savePushSubscription(db,coach,device);await savePushSubscription(db,other,subscription('other-coach'));
   const before=sent.length;const row=await notice('Coach approval required',{userId:coach.id,audience:'member'});
   await dispatchBrowserPush(db,sender);const deliveries=sent.slice(before);assert.equal(deliveries.length,1);assert.equal(deliveries[0].payload.id,row.id);assert.equal(deliveries[0].payload.userId,coach.id);assert.equal(deliveries[0].endpoint,device.endpoint);assert.equal(deliveries[0].payload.url,'/coach/notifications');
   await dispatchBrowserPush(db,sender);assert.equal(sent.length,before+1);
  });
  await t.test('transient failures retry durably while expired subscriptions are disabled',async()=>{
   const pending=await notice('Retry this',{userId:member.id});let calls=0;
   await dispatchBrowserPush(db,async()=>{calls++;throw Object.assign(new Error('Temporarily unavailable'),{statusCode:503});});
   const row=await db.browserPushDelivery.findFirstOrThrow({where:{notificationId:pending.id}});assert.equal(row.status,'PENDING');assert.equal(row.attempts,1);assert.equal(calls,1);
   await db.browserPushDelivery.update({where:{id:row.id},data:{availableAt:new Date(0)}});await dispatchBrowserPush(db,sender);assert.equal((await db.browserPushDelivery.findUniqueOrThrow({where:{id:row.id}})).status,'DELIVERED');
   await notice('Gone device',{userId:member.id});await dispatchBrowserPush(db,async()=>{throw Object.assign(new Error('Gone'),{statusCode:410});});assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{endpoint:memberDevice.endpoint}})).enabled,false);
  });
  await t.test('read notifications, revoked devices and transferred ownership cannot leak pending messages',async()=>{
   const read=await notice('Already read',{userId:admin.id});await db.notificationRead.create({data:{notificationId:read.id,userId:admin.id}});const before=sent.length;await dispatchBrowserPush(db,sender);assert.equal(sent.length,before);
   await disablePushSubscription(db,fo,foDevice.endpoint);await notice('FO after sign-out',{audience:'badminton_fo'});await dispatchBrowserPush(db,sender);assert.equal(sent.length,before);
   await savePushSubscription(db,member,foDevice);assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{endpoint:foDevice.endpoint}})).userId,member.id);
   await notice('Old account private message',{userId:fo.id});await dispatchBrowserPush(db,sender);assert.equal(sent.length,before);
   await db.user.update({where:{id:admin.id},data:{active:false}});await notice('Disabled account',{userId:admin.id});await dispatchBrowserPush(db,sender);assert.equal(sent.length,before);
  });
 }finally{const names=['PUSH_VAPID_PUBLIC_KEY','PUSH_VAPID_PRIVATE_KEY','PUSH_VAPID_SUBJECT'];names.forEach((name,index)=>{if(previous[index]===undefined)delete process.env[name];else process.env[name]=previous[index];});await db.$disconnect();rmSync(dir,{recursive:true,force:true});}
});
