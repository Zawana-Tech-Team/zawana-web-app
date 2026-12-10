import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from 'react-router-dom';
import { connectivitySnapshot, networkSnapshot, observeNetwork, subscribeNetwork, checkConnection } from '../../pwa/network';
import { isUpdateLocked, lockForUpdate, observeActivity, subscribeActivity, updateBlockedReason } from '../../pwa/activity';
import { observeRegistration, subscribeWaiting, waitingSnapshot } from '../../pwa/registration';
import { RECONNECTED, UPDATE_CANCEL, UPDATE_COMMIT, UPDATE_PREPARE, UPDATE_REQUEST } from '../../pwa/protocol';
import './pwa.css';
export function PwaBoundary({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const route = useLocation();
  const state = useSyncExternalStore(subscribeNetwork, connectivitySnapshot);
  const online = useSyncExternalStore(subscribeNetwork, networkSnapshot);
  const waiting = useSyncExternalStore(subscribeWaiting, waitingSnapshot);
  const reason = useSyncExternalStore(subscribeActivity, updateBlockedReason);
  const frozen = useSyncExternalStore(subscribeActivity, isUpdateLocked);
  const [dismissed, setDismissed] = useState<ServiceWorker | null>(null);
  const [message, setMessage] = useState('');
  const [reconnected, setReconnected] = useState(false);
  useEffect(() => {
    if (!reconnected) return;
    const timer = setTimeout(() => setReconnected(false), 4000);
    return () => clearTimeout(timer);
  }, [reconnected]);
  // DialogSurface and other business overlays render through portals outside
  // #root. Pause those controls too, while leaving the connection/update UI usable.
  useLayoutEffect(() => {
    if (!frozen) return;
    const previous = new Map<HTMLElement, boolean>();
    const pausePortals = () => {
      for (const node of Array.from(document.body.children)) {
        if (!(node instanceof HTMLElement) || node.id === 'root' || ['SCRIPT', 'STYLE', 'LINK'].includes(node.tagName)) continue;
        if (!previous.has(node)) previous.set(node, node.inert);
        node.inert = true;
      }
    };
    pausePortals();
    const observer = new MutationObserver(pausePortals); observer.observe(document.body, { childList: true });
    return () => { observer.disconnect(); previous.forEach((inert, node) => { node.inert = inert; }); };
  }, [frozen]);

  useEffect(() => {
    const stopNetwork = observeNetwork(), stopActivity = observeActivity(), stopRegistration = observeRegistration();
    const connected = () => {
      setReconnected(true);
      for (const event of ['zawana-bookings-changed', 'zawana-payments-refresh', 'zawana-notifications-refresh']) window.dispatchEvent(new Event(event));
    };
    window.addEventListener(RECONNECTED, connected);
    let committed = false, fallback: ReturnType<typeof setTimeout> | undefined;
    const release = () => { clearTimeout(fallback); lockForUpdate(false); };
    const receive = (event: MessageEvent) => {
      if (event.data?.type === 'ZAWANA_PWA_VERSION') {
        event.ports[0]?.postMessage({ version: __PWA_VERSION__ });
      } else if (event.data?.type === UPDATE_PREPARE) {
        const ready = networkSnapshot() && !updateBlockedReason() && !isUpdateLocked();
        if (ready) { lockForUpdate(true); fallback = setTimeout(release, 15000); }
        event.ports[0]?.postMessage({ ready });
      } else if (event.data?.type === UPDATE_CANCEL) { committed = false; release(); }
      else if (event.data?.type === UPDATE_COMMIT && isUpdateLocked()) {
        committed = true; event.ports[0]?.postMessage({ ready: true });
      }
    };
    const controllerChanged = () => { if (committed && isUpdateLocked()) location.reload(); };
    navigator.serviceWorker?.addEventListener('message', receive);
    navigator.serviceWorker?.addEventListener('controllerchange', controllerChanged);
    return () => {
      stopNetwork(); stopActivity(); stopRegistration(); release(); window.removeEventListener(RECONNECTED, connected);
      navigator.serviceWorker?.removeEventListener('message', receive); navigator.serviceWorker?.removeEventListener('controllerchange', controllerChanged);
    };
  }, []);
  const update = async () => {
    if (!waiting || reason || !online) return;
    setMessage('Checking other open tabs…');
    const ready = await new Promise<boolean>(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 9000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data?.ready === true); };
      waiting.postMessage({ type: UPDATE_REQUEST }, [channel.port2]);
    });
    if (!ready) setMessage('Another tab has active work or could not respond. Finish or close it, then try again.');
  };
  return <>
    <div className="pwa-status" data-pwa-ui>
      {state !== 'online' && (user || route.pathname !== '/') && <section className="pwa-connectivity" role="status" aria-label="Connection status" data-state={state}>
        {state === 'reconnecting' ? <RefreshCw size={15} aria-hidden="true"/> : <WifiOff size={15} aria-hidden="true"/>}
        <span>{state === 'offline' ? 'Device connection unavailable' : state === 'backend-unavailable' ? 'Zawana server unavailable' : 'Checking connection…'}</span>
        <button type="button" onClick={() => void checkConnection()}>Check connection</button>
      </section>}
      {online && reconnected && user && <section className="pwa-connectivity" role="status"><span>Connection restored. Data is refreshing.</span><button type="button" aria-label="Dismiss connection notice" onClick={() => setReconnected(false)}><X size={14}/></button></section>}
    </div>
    <div inert={frozen} aria-busy={frozen || undefined} className="pwa-app">{children}</div>
    {waiting && dismissed !== waiting && <section className="pwa-update" data-pwa-ui aria-label="Zawana update" role="status"><div><strong>A new Zawana version is ready.</strong><p>{reason || 'Update and reload all idle Zawana tabs when you’re ready.'}</p>{message && <p>{message}</p>}</div><div className="pwa-actions"><button type="button" disabled={!!reason || !online || frozen} onClick={() => void update().catch(() => { setMessage('Unable to update. Your current version is still available.'); })}>Update now</button><button type="button" disabled={frozen} onClick={() => setDismissed(waiting)}>Later</button></div></section>}
    {frozen && <div className="pwa-updating" data-pwa-ui role="status">Updating Zawana safely…</div>}
  </>;
}
