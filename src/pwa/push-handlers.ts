/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope;
export {};
// Preserve the existing subscription, account binding and notification deduplication store.
type Notice = { id: string; userId: string; url?: string; title?: string; body?: string; sound?: boolean };
const dbName='zawana-browser-alerts';
function database(){return new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open(dbName,1);request.onupgradeneeded=()=>request.result.createObjectStore('state');request.onsuccess=()=>resolve((request as IDBOpenDBRequest).result);request.onerror=()=>reject(request.error);});}
async function state(key: string, value?: unknown, write=false){const db=await database();try{return await new Promise<any>((resolve,reject)=>{const tx=db.transaction('state',write?'readwrite':'readonly'),store=tx.objectStore('state'),request=write?store.put(value,key):store.get(key);tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
self.addEventListener('message',event=>{
 if(event.data?.type!=='ZAWANA_PUSH_ACCOUNT'||!event.source||!('url' in event.source)||new URL(event.source.url).origin!==self.location.origin)return;
 event.waitUntil((async()=>{const userId=typeof event.data.userId==='string'?event.data.userId:null,previous=await state('userId');await state('userId',userId,true);if(previous!==userId){for(const notification of await self.registration.getNotifications())notification.close();}event.ports[0]?.postMessage({ok:true});})());
});
let pending=Promise.resolve();
self.addEventListener('push',event=>{
 const handle=async()=>{
  let notice: Notice | undefined;try{notice=event.data?.json();}catch{return;}
  const userId=await state('userId');
  if(!notice?.id||!userId||notice.userId!==userId)return;
  const seen=(await state('seen'))||[],key=`${userId}:${notice.id}`;
  if(seen.includes(key))return;
  let url;try{url=new URL(notice.url||'/notifications',self.location.origin);if(url.origin!==self.location.origin)url=new URL('/notifications',self.location.origin);}catch{url=new URL('/notifications',self.location.origin);}
  await self.registration.showNotification(String(notice.title||'The Zawana'),{body:String(notice.body||''),icon:'/logo.png',badge:'/logo.png',tag:`zawana:${notice.id}`,silent:notice.sound===false,data:{url:url.href,userId,id:notice.id}});
  await state('seen',[...seen,key].slice(-200),true);
  const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const page of pages)page.postMessage({type:'ZAWANA_PUSH_RECEIVED',id:notice.id,userId});
 };
 pending=pending.catch(()=>{}).then(handle);event.waitUntil(pending);
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const data=event.notification.data,userId=await state('userId');if(!userId||data?.userId!==userId)return;
  let url;try{url=new URL(data.url,self.location.origin);if(url.origin!==self.location.origin)return;}catch{return;}
  const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const page of pages)if(new URL(page.url).origin===self.location.origin&&'focus'in page){await page.navigate(url.href);await page.focus();return;}
  await self.clients.openWindow(url.href);
 })());
});
