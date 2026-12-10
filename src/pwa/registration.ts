import { RECONNECTED, WORKER_PATH } from './protocol';
let flight: Promise<ServiceWorkerRegistration> | undefined;
let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();
export const waitingSnapshot = () => waiting;
export const subscribeWaiting = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function getServiceWorkerRegistration() {
  if (!flight) flight = navigator.serviceWorker.register(WORKER_PATH, { scope: '/', updateViaCache: 'none' }).then(registration => {
    const refresh = () => { waiting = registration.waiting; listeners.forEach(listener => listener()); };
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed') queueMicrotask(refresh); else refresh();
      });
    });
    refresh();
    void navigator.serviceWorker.ready.then(ready => ready.active?.postMessage({ type: 'ZAWANA_CACHE_CLEANUP' }));
    return registration;
  }).catch(error => { flight = undefined; throw error; });
  return flight;
}
export function observeRegistration() {
  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return () => {};
  let lastCheck = 0, disposed = false, checking = false;
  const check = (force = false) => {
    if (document.hidden || checking || !force && Date.now() - lastCheck < 60 * 60 * 1000) return;
    checking = true;
    void getServiceWorkerRegistration().then(registration => { if (!disposed) return registration.update(); })
      .then(() => { lastCheck = Date.now(); })
      .catch(() => { /* Retain this client and retry after reconnection; no global offline state. */ })
      .finally(() => { checking = false; });
  };
  const visible = () => check();
  const reconnect = () => check(true);
  check(); document.addEventListener('visibilitychange', visible); window.addEventListener('online', reconnect); window.addEventListener(RECONNECTED, reconnect);
  return () => { disposed = true; document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', reconnect); window.removeEventListener(RECONNECTED, reconnect); };
}
