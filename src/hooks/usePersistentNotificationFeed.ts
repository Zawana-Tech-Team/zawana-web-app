import { useCallback, useEffect, useRef, useState } from 'react';
import { get } from '../api';
import { useAuth } from '../context/AuthContext';
import { INBOX_CHANGED, INBOX_REFRESH, markNotificationsRead } from '../services/notificationInbox';
import type { InboxNotice } from '../components/notification/NotificationPresentation';
type Feed={data:InboxNotice[];pagination:{page:number;limit:number;total:number;totalPages:number};unreadCount:number};
const empty:Feed={data:[],pagination:{page:1,limit:20,total:0,totalPages:0},unreadCount:0};
export function usePersistentNotificationFeed({page=1,query='',category='',unreadOnly=false,onPage}:{page?:number;query?:string;category?:string;unreadOnly?:boolean;onPage:(page:number)=>void}){
 const {user}=useAuth();const userId=user?.id,role=user?.role;
 const [feed,setFeed]=useState(empty),[owner,setOwner]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState<string[]>([]);
 const epoch=useRef(0),marked=useRef(new Set<string>()),pending=useRef(new Set<string>()),alive=useRef(false);
 useEffect(()=>{marked.current=new Set();pending.current=new Set();setFeed(empty);setOwner('');setError('');setBusy([]);},[userId,role]);
 const load=useCallback(async()=>{
  if(!userId)return;const request=++epoch.current;setLoading(true);
  const params=new URLSearchParams({page:String(page),limit:'20'});if(query.trim())params.set('q',query.trim());if(category)params.set('category',category);if(unreadOnly)params.set('unread','1');
  try{
   const result=await get<Feed>(`/notifications?${params}`);
   if(alive.current&&request===epoch.current){
    if(!Array.isArray(result.data))throw new Error('Notification history could not be loaded.');
    const last=Math.max(1,result.pagination.totalPages);if(page>last){onPage(last);return;}
    result.data.forEach(row=>{if(row.read)marked.current.add(row.id);});
    setFeed({...result,data:result.data.map(row=>marked.current.has(row.id)?{...row,read:true}:row)});setOwner(`${userId}:${role}`);setError('');
   }
  }catch(failure){if(alive.current&&request===epoch.current)setError(failure instanceof Error?failure.message:'Could not load notification history.');}
  finally{if(alive.current&&request===epoch.current)setLoading(false);}
 },[userId,role,page,query,category,unreadOnly,onPage]);
 useEffect(()=>{
  const activeEpoch=epoch;alive.current=true;void load();
  const refresh=()=>{if(!document.hidden)void load();};
  const changed=(event:Event)=>{const ids=(event as CustomEvent<{ids:string[]}>).detail.ids;ids.forEach(id=>marked.current.add(id));setFeed(current=>({...current,data:current.data.map(row=>marked.current.has(row.id)?{...row,read:true}:row)}));refresh();};
  const timer=setInterval(refresh,10000);window.addEventListener(INBOX_CHANGED,changed);window.addEventListener(INBOX_REFRESH,refresh);window.addEventListener('focus',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{alive.current=false;activeEpoch.current++;clearInterval(timer);window.removeEventListener(INBOX_CHANGED,changed);window.removeEventListener(INBOX_REFRESH,refresh);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 const markRead=async(id:string)=>{const operations=pending.current;if(operations.has(id))return;operations.add(id);setBusy([...operations]);setError('');try{await markNotificationsRead([id]);}catch(failure){if(alive.current&&operations===pending.current)setError(failure instanceof Error?failure.message:'Could not mark this notification as read.');}finally{operations.delete(id);if(alive.current&&operations===pending.current)setBusy([...operations]);}};
 const own=owner===`${userId}:${role}`?feed:empty;
 return {...own,loading,error,busy,markRead,refresh:load};
}
