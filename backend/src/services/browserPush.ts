import { notificationDestination } from './notificationDestination.js';
import { createECDH, ECDH, timingSafeEqual } from 'node:crypto';
import type { PrismaClient, Notification } from '@prisma/client';
import * as webpush from 'web-push';
import { z } from 'zod';
import { notificationLifecycle, NOTIFICATION_LIFETIME_MS } from './notificationLifecycle.js';
import { changeError } from './courtChanges.js';

export function pushConfiguration() {
 const publicKey=process.env.PUSH_VAPID_PUBLIC_KEY||'',privateKey=process.env.PUSH_VAPID_PRIVATE_KEY||'',subject=process.env.PUSH_VAPID_SUBJECT||'';
 try { const pair=createECDH('prime256v1');pair.setPrivateKey(Buffer.from(privateKey,'base64url'));if(pair.getPublicKey().toString('base64url')!==publicKey)return null;webpush.setVapidDetails(subject,publicKey,privateKey); return {publicKey,privateKey,subject}; } catch { return null; }
}
export function validPushEndpoint(value:string) {
 try { const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&['fcm.googleapis.com','push.services.mozilla.com','web.push.apple.com','notify.windows.com','wns.windows.com'].some(host=>url.hostname===host||url.hostname.endsWith(`.${host}`)); } catch { return false; }
}
const base64=(bytes:number)=>z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/).refine(value=>Buffer.from(value,'base64url').length===bytes,'Invalid subscription key.');
export const subscriptionInput=z.object({endpoint:z.string().max(2048).refine(validPushEndpoint,'Choose a supported browser push endpoint.'),keys:z.object({p256dh:base64(65),auth:base64(16)}).strict(),expirationTime:z.number().nullable().optional(),sound:z.boolean().default(true)}).strict();
type Actor={id:string;role:string};
export async function savePushSubscription(db:PrismaClient,actor:Actor,raw:unknown) {
 if(!pushConfiguration())throw changeError('PUSH_UNAVAILABLE','Browser alerts are not configured on this server.',503);
 const value=subscriptionInput.parse(raw);
 try{ECDH.convertKey(Buffer.from(value.keys.p256dh,'base64url'),'prime256v1');}catch{throw changeError('INVALID_PUSH_KEY','Invalid browser encryption key.',400);}
 if(Buffer.from(value.keys.p256dh,'base64url')[0]!==4)throw changeError('INVALID_PUSH_KEY','Invalid browser encryption key.',400);
 return db.$transaction(async tx=>{
  await tx.$executeRaw`UPDATE "User" SET "id"="id" WHERE "id"=${actor.id}`;
  const user=await tx.user.findFirst({where:{id:actor.id,active:true,deletedAt:null}});if(!user)throw changeError('PUSH_UNAUTHORIZED','An active account is required.',403);
  const existing=await tx.browserPushSubscription.findUnique({where:{endpoint:value.endpoint}});
  if((!existing||existing.userId!==actor.id)&&await tx.browserPushSubscription.count({where:{userId:actor.id,enabled:true}})>=50)throw changeError('PUSH_DEVICE_LIMIT','Too many devices are registered for browser alerts. Disable alerts on another device first.',409);
  const equal=(a:string,b:string)=>{const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb);};
  if(existing&&existing.userId!==actor.id&&(!equal(existing.auth,value.keys.auth)||!equal(existing.p256dh,value.keys.p256dh)))throw changeError('PUSH_DEVICE_CONFLICT','This browser subscription does not match this device.',409);
  const data={userId:actor.id,p256dh:value.keys.p256dh,auth:value.keys.auth,sound:value.sound,enabled:true,...(!existing||!existing.enabled||existing.userId!==actor.id?{enabledAt:new Date()}:{})};
  const row=await tx.browserPushSubscription.upsert({where:{endpoint:value.endpoint},create:{endpoint:value.endpoint,...data},update:data});
  return {enabled:true,id:row.id};
 });
}
export async function disablePushSubscription(db:PrismaClient,actor:Actor,endpoint:string) {
 await db.browserPushSubscription.updateMany({where:{endpoint,userId:actor.id},data:{enabled:false}});
 return {enabled:false};
}
const recipient=(notice:Notification,user:{id:string;role:string})=>notice.userId===user.id||notice.userId===null&&(notice.audience==='all'||notice.audience===user.role);
export type PushSender=(subscription:{endpoint:string;keys:{p256dh:string;auth:string}},payload:string,options:webpush.RequestOptions)=>Promise<unknown>;
/** Durable, recipient-specific delivery; notifications remain the domain event source. */
export async function dispatchBrowserPush(db:PrismaClient,sender:PushSender=webpush.sendNotification,configuration=pushConfiguration()) {
 if(!configuration)return {delivered:0};
 const now=new Date(),cutoff=new Date(now.getTime()-NOTIFICATION_LIFETIME_MS);
 let cursor:string|undefined;
 do {
  const subscriptions=await db.browserPushSubscription.findMany({where:{enabled:true,user:{active:true,deletedAt:null}},include:{user:{select:{id:true,role:true}}},orderBy:{id:'asc'},take:100,...(cursor?{cursor:{id:cursor},skip:1}:{})});
  for(const subscription of subscriptions){
   const since=subscription.enabledAt>cutoff?subscription.enabledAt:cutoff;
   const notices=await db.notification.findMany({where:{activeInInbox:true,createdAt:{gte:since},recipientReads:{none:{userId:subscription.userId}},OR:[{userId:subscription.userId,read:false},{userId:null,audience:{in:['all',subscription.user.role]}}],browserPushDeliveries:{none:{subscriptionId:subscription.id}}},orderBy:{createdAt:'asc'},take:50});
   for(const notice of notices)await db.browserPushDelivery.upsert({where:{subscriptionId_notificationId:{subscriptionId:subscription.id,notificationId:notice.id}},create:{subscriptionId:subscription.id,notificationId:notice.id,userId:subscription.userId},update:{}});
  }
  cursor=subscriptions.length===100?subscriptions.at(-1)!.id:undefined;
 }while(cursor);
 let delivered=0;
 const candidates=await db.browserPushDelivery.findMany({where:{status:'PENDING',availableAt:{lte:new Date()},OR:[{leaseUntil:null},{leaseUntil:{lt:new Date()}}]},select:{id:true},orderBy:{createdAt:'asc'},take:25});
 for(const candidate of candidates){
  const lease=new Date(Date.now()+90000);
  const claimed=await db.browserPushDelivery.updateMany({where:{id:candidate.id,status:'PENDING',availableAt:{lte:new Date()},OR:[{leaseUntil:null},{leaseUntil:{lt:new Date()}}]},data:{leaseUntil:lease,attempts:{increment:1}}});
  if(!claimed.count)continue;
  const delivery=await db.browserPushDelivery.findUniqueOrThrow({where:{id:candidate.id},include:{subscription:{include:{user:{select:{id:true,role:true,active:true,deletedAt:true}}}},notification:{include:{recipientReads:{select:{userId:true}}}}}});
  const sub=delivery.subscription,notice=delivery.notification;
  const skip=async()=>db.browserPushDelivery.update({where:{id:delivery.id},data:{status:'SKIPPED',leaseUntil:null}});
  if(!sub.enabled||!sub.user.active||sub.user.deletedAt||sub.userId!==delivery.userId||!recipient(notice,sub.user)||notice.createdAt<sub.enabledAt||notice.createdAt<cutoff||notice.recipientReads.some(row=>row.userId===sub.userId)||notice.userId===sub.userId&&notice.read||!validPushEndpoint(sub.endpoint)){await skip();continue;}
  const [current]=await notificationLifecycle(db,[notice]);
  if(!current.activeInInbox){await skip();continue;}
  try {
   await sender({endpoint:sub.endpoint,keys:{auth:sub.auth,p256dh:sub.p256dh}},JSON.stringify({id:notice.id,userId:sub.userId,title:current.title,body:current.body.slice(0,500),url:notificationDestination(notice,sub.user.role)||(sub.user.role==='member'?'/notifications':`/${sub.user.role.replaceAll('_','-')}/notifications`),sound:sub.sound}),{vapidDetails:configuration,TTL:3600,urgency:'normal',timeout:15000,topic:Buffer.from(notice.id).toString('base64url').slice(0,32)});
   await db.browserPushDelivery.update({where:{id:delivery.id},data:{status:'DELIVERED',deliveredAt:new Date(),leaseUntil:null}});delivered++;
  }catch(error){
   const status=(error as {statusCode?:number}).statusCode;
   if(status===404||status===410){await db.browserPushSubscription.updateMany({where:{id:sub.id,userId:delivery.userId},data:{enabled:false}});await skip();}
   else await db.browserPushDelivery.update({where:{id:delivery.id},data:{status:delivery.attempts>=6?'FAILED':'PENDING',leaseUntil:null,availableAt:new Date(Date.now()+Math.min(300000,5000*2**Math.min(delivery.attempts,6)))}});
  }
 }
 return {delivered};
}
export function startBrowserPushWorker(db:PrismaClient) {
 if(!pushConfiguration())console.warn('Browser push is not configured: configure a matching persistent VAPID key pair and subject. In-app notifications remain available.');
 let busy=false;
 const run=async()=>{if(busy||!pushConfiguration())return;busy=true;try{await dispatchBrowserPush(db);}catch{console.error('Browser notification delivery could not refresh; pending deliveries will retry.');}finally{busy=false;}};
 const timer=setInterval(()=>void run(),5000);timer.unref();void run();return()=>clearInterval(timer);
}
