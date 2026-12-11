import { getServiceWorkerRegistration } from '../pwa/registration';
import { api, getToken } from '../api';
export const PUSH_MESSAGE='zawana-browser-push';
export const pushPreferenceKey=(userId:string)=>`zawana_browser_alerts:${userId}`;
export const supportsBrowserPush=()=>typeof window!=='undefined'&&window.isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window;
export async function bindPushAccount(userId:string|null,registration?:ServiceWorkerRegistration){
 if(!('serviceWorker'in navigator))return;
 const current=registration||await navigator.serviceWorker.getRegistration('/');
 const worker=current?.active;if(!worker)return;
 await new Promise<void>((resolve,reject)=>{
  const channel=new MessageChannel(),timeout=window.setTimeout(()=>{channel.port1.close();reject(new Error('Browser notifications could not finish updating. Please retry.'));},4000);
  channel.port1.onmessage=()=>{clearTimeout(timeout);channel.port1.close();resolve();};
  worker.postMessage({type:'ZAWANA_PUSH_ACCOUNT',userId},[channel.port2]);
 });
}
export async function registerBrowserPush(userId:string,publicKey:string,sound:boolean){
 const token=getToken();
 const registration=await getServiceWorkerRegistration();
 await navigator.serviceWorker.ready;
 const bytes=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),value=>value.charCodeAt(0));
 let subscription=await registration.pushManager.getSubscription();
 if(subscription?.expirationTime!=null&&subscription.expirationTime<=Date.now()){await subscription.unsubscribe();subscription=null;}
 // A key change requires a fresh browser subscription, rather than a mismatched server record.
 const existing=subscription?.options.applicationServerKey;
 if(subscription&&existing&&(new Uint8Array(existing).length!==bytes.length||new Uint8Array(existing).some((value,index)=>value!==bytes[index]))){await subscription.unsubscribe();subscription=null;}
 subscription=subscription||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
 if(!token||getToken()!==token)throw new Error('Your account changed. Enable browser alerts again.');
 await api('/notifications/push/subscription',{method:'POST',body:JSON.stringify({...subscription.toJSON(),sound}),headers:{Authorization:`Bearer ${token}`}});
 if(getToken()!==token)throw new Error('Your account changed. Enable browser alerts again.');
 await bindPushAccount(userId,registration);
 localStorage.setItem(pushPreferenceKey(userId),'on');
 return subscription;
}
export async function detachBrowserPush(userId?:string){
 if(!('serviceWorker'in navigator))return;
 if(userId)localStorage.removeItem(pushPreferenceKey(userId));
 await bindPushAccount(null).catch(()=>{});
 const registration=await navigator.serviceWorker.getRegistration('/'),subscription=await registration?.pushManager.getSubscription();
 for(const notification of await registration?.getNotifications()||[])notification.close();
 if(!subscription)return;
 let timer:ReturnType<typeof setTimeout>|undefined;
 const unsubscribe=Promise.race([subscription.unsubscribe(),new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Browser subscription cleanup timed out.')),4000);})]);
 const controller=new AbortController(),abortTimer=setTimeout(()=>controller.abort(),4000);
 const results=await Promise.allSettled([api('/notifications/push/subscription',{method:'DELETE',body:JSON.stringify({endpoint:subscription.endpoint}),signal:controller.signal}),unsubscribe]);
 clearTimeout(timer);clearTimeout(abortTimer);
 for(const result of results)if(result.status==='rejected')throw result.reason;
}
