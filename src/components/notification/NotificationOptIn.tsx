import { useEffect, useRef, useState } from 'react';
import { BellRing } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBrowserNotifications } from '../../context/BrowserNotificationsContext';
import { pushPreferenceKey } from '../../services/browserPush';
import './staff-notifications.css';

/** A site prompt can appear on login; Chrome's permission request follows the Enable click. */
export function NotificationOptIn() {
  const { user } = useAuth();
  const { enabled, supported, busy, message, toggleBrowser } = useBrowserNotifications();
  const userId=user?.id;
  const [dismissed, setDismissed] = useState('');
  const previous=useRef<string|undefined>(undefined);
  useEffect(()=>{if(previous.current&&previous.current!==userId)sessionStorage.removeItem(`zawana-alert-prompt:${previous.current}`);previous.current=userId;if(!userId)setDismissed('');},[userId]);
  useEffect(()=>{if(enabled&&userId)sessionStorage.setItem(`zawana-alert-prompt:${userId}`,'dismissed');},[enabled,userId]);
  if (!user || !supported || enabled || dismissed === user.id || sessionStorage.getItem(`zawana-alert-prompt:${user.id}`)==='dismissed' || localStorage.getItem(pushPreferenceKey(user.id)) === 'on') return null;
  return <aside className="notification-opt-in" aria-label="Enable notifications" aria-live="polite">
    <BellRing size={23} strokeWidth={1.5} aria-hidden="true"/>
    <div><h2>Stay up to date</h2><p>Get booking updates and requests, even when this page is closed.</p>{message&&<p role="status">{message}</p>}
      <div><button type="button" disabled={busy} onClick={()=>void toggleBrowser()}>{busy?'Enabling…':'Enable notifications'}</button><button type="button" disabled={busy} onClick={()=>{sessionStorage.setItem(`zawana-alert-prompt:${user.id}`,'dismissed');setDismissed(user.id);}}>Not now</button></div>
    </div>
  </aside>;
}
