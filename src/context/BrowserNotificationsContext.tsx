import { observeNotificationStream } from '../services/notificationStream';
import { RECONNECTED } from '../pwa/protocol';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { get, getToken } from '../api';
import { useAuth } from './AuthContext';
import { bindPushAccount, detachBrowserPush, pushPreferenceKey, registerBrowserPush, supportsBrowserPush } from '../services/browserPush';
import { INBOX_REFRESH } from '../services/notificationInbox';
import { BOOKING_CHANGED } from '../services/bookingSync';

type Config={configured:boolean;publicKey:string|null};
const Context=createContext({sound:false,enabled:false,supported:false,busy:false,message:'',toggleSound:()=>{},toggleBrowser:async()=>{},play:()=>{}});
export function BrowserNotificationsProvider({children}:{children:ReactNode}){
 const {user}=useAuth();const userId=user?.id;
 const [sound,setSound]=useState(()=>localStorage.getItem('zawana_notification_sound')==='on'),[owner,setOwner]=useState(''),[enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const audio=useRef<AudioContext|null>(null),generation=useRef(0),lock=useRef(false),config=useRef<Config|null>(null);
 const supported=supportsBrowserPush();
 useEffect(() => { if (userId) return observeNotificationStream(); }, [userId]);
 const unlock=useCallback(()=>{try{audio.current=audio.current||new AudioContext();if(audio.current.state==='suspended')void audio.current.resume().catch(()=>{});}catch{/* Browser autoplay rules remain authoritative. */}},[]);
 useEffect(()=>{const gesture=()=>unlock();window.addEventListener('pointerdown',gesture,{once:true});window.addEventListener('keydown',gesture,{once:true});return()=>{window.removeEventListener('pointerdown',gesture);window.removeEventListener('keydown',gesture);};},[unlock]);
 useEffect(()=>()=>{void audio.current?.close().catch(()=>{});audio.current=null;},[]);
 useEffect(()=>{
  const current=++generation.current;let alive=true;config.current=null;lock.current=false;setOwner('');setEnabled(false);setBusy(false);setMessage('');
  if(!supported)return;
  // Clearing the account binding suppresses stale alerts on a shared browser.
  void bindPushAccount(null).catch(()=>{});
  if(!userId)return;
  let syncing=false, retryTimer:ReturnType<typeof setTimeout>|undefined, failures=0;
  const reconnect=async()=>{
   if(!alive||document.hidden||syncing||lock.current)return;
   syncing=true;
   try{
    const value=await get<Config>('/notifications/push/config');
    if(!alive||current!==generation.current)return;config.current=value;
    if(Notification.permission!=='granted'){setEnabled(false);setOwner('');await bindPushAccount(null).catch(()=>{});}
    if(localStorage.getItem(pushPreferenceKey(userId))==='on'&&Notification.permission==='granted'&&value.configured&&value.publicKey){
     await registerBrowserPush(userId,value.publicKey,localStorage.getItem('zawana_notification_sound')==='on');
     if(alive&&current===generation.current){setOwner(userId);setEnabled(true);setMessage('');}
    }
    failures=0;
    if(!value.configured&&localStorage.getItem(pushPreferenceKey(userId))==='on')setMessage('Browser alerts require server configuration. In-app notifications remain available.');
   }catch{if(alive&&current===generation.current&&localStorage.getItem(pushPreferenceKey(userId))==='on')setMessage('Browser alerts are reconnecting. In-app notifications remain available.');failures++;}
   finally{syncing=false;if(alive)retryTimer=setTimeout(()=>void reconnect(),Math.min(60000,5000*2**Math.min(failures,4)));}
  };
  const resume=()=>{clearTimeout(retryTimer);void reconnect();};
  void reconnect();
  window.addEventListener('online',resume);window.addEventListener(RECONNECTED,resume);document.addEventListener('visibilitychange',resume);navigator.serviceWorker.addEventListener('controllerchange',resume);
  return()=>{alive=false;clearTimeout(retryTimer);window.removeEventListener('online',resume);window.removeEventListener(RECONNECTED,resume);document.removeEventListener('visibilitychange',resume);navigator.serviceWorker.removeEventListener('controllerchange',resume);};
 },[userId,supported]);
 useEffect(()=>{
  if(!supported)return;
  const received=(event:MessageEvent)=>{if(event.data?.type!=='ZAWANA_PUSH_RECEIVED'||event.data.userId!==userId)return;window.dispatchEvent(new Event(INBOX_REFRESH));window.dispatchEvent(new Event(BOOKING_CHANGED));};
  navigator.serviceWorker.addEventListener('message',received);return()=>navigator.serviceWorker.removeEventListener('message',received);
 },[supported,userId]);
 const ownEnabled=enabled&&owner===userId;
 const play=useCallback(()=>{
  if(!sound||ownEnabled||document.hidden||audio.current?.state!=='running')return;
  try{const oscillator=audio.current.createOscillator(),gain=audio.current.createGain();oscillator.frequency.value=880;gain.gain.value=.045;oscillator.connect(gain);gain.connect(audio.current.destination);oscillator.start();oscillator.stop(audio.current.currentTime+.12);}catch{/* Keep the notification readable if audio is unavailable. */}
 },[sound,ownEnabled]);
 const toggleSound=()=>{
  const next=!sound;unlock();setSound(next);localStorage.setItem('zawana_notification_sound',next?'on':'off');
  if(ownEnabled&&userId&&config.current?.publicKey){const current=generation.current;lock.current=true;setBusy(true);void registerBrowserPush(userId,config.current.publicKey,next).catch(()=>{if(current===generation.current)setMessage('Sound preference could not sync. Please retry.');}).finally(()=>{if(current===generation.current){lock.current=false;setBusy(false);}});}
 };
 const toggleBrowser=async()=>{
  if(lock.current||!userId)return;
  if(!supported){setMessage('Browser alerts require HTTPS or localhost and a supported browser.');return;}
  const current=generation.current,token=getToken();lock.current=true;setBusy(true);setMessage('');unlock();
  try{
   if(ownEnabled){await detachBrowserPush(userId);if(current===generation.current){setEnabled(false);setMessage('Browser alerts disabled on this device.');}}
   else{
    // Invoke permission directly from the user's click, before awaiting network work.
    const permission=await Notification.requestPermission();
    if(permission!=='granted')throw new Error(permission==='denied'?'Browser alerts are blocked. Allow notifications in your browser’s site settings, then try again.':'Browser alerts were not enabled. You can try again whenever you are ready.');
    const value=config.current||await get<Config>('/notifications/push/config');
    if(!value?.configured||!value.publicKey)throw new Error('Browser alerts are not configured on this server yet.');
    if(current!==generation.current||getToken()!==token)return;
    await registerBrowserPush(userId,value.publicKey,true);
    if(current===generation.current){config.current=value;setSound(true);localStorage.setItem('zawana_notification_sound','on');setOwner(userId);setEnabled(true);setMessage('Browser alerts enabled. Sound follows your browser and device settings.');}
   }
  }catch(error){if(current===generation.current){if(ownEnabled)setEnabled(false);setMessage(ownEnabled?'Browser alerts are disabled on this device. The server could not confirm the change while offline.':error instanceof Error?error.message:'Browser alerts could not be updated. Please retry.');}}
  finally{if(current===generation.current){lock.current=false;setBusy(false);}}
 };
 return <Context.Provider value={{sound,enabled:ownEnabled,supported,busy,message,toggleSound,toggleBrowser,play}}>{children}</Context.Provider>;
}
export const useBrowserNotifications=()=>useContext(Context);
