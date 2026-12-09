import { RECONNECTED } from './protocol';
let online = typeof navigator === 'undefined' || navigator.onLine;
const listeners = new Set<() => void>();
export const networkSnapshot = () => online;
export const subscribeNetwork = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export class ConnectionError extends TypeError {
  readonly code = 'CONNECTION_UNAVAILABLE';
}
export function connectionFailed() {
  online = false;
  listeners.forEach(listener => listener());
}
let probe: Promise<boolean> | undefined;
export function checkConnection() {
  if (!probe) probe = (async () => {
    if (!navigator.onLine) return false;
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:8000/api'}/health`, {
        cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return false;
      const wasOffline = !online;
      online = true; listeners.forEach(listener => listener());
      if (wasOffline) window.dispatchEvent(new Event(RECONNECTED));
      return true;
    } catch { return false; }
  })().finally(() => { probe = undefined; });
  return probe;
}
export function observeNetwork() {
  const offline = () => connectionFailed();
  const connected = () => { void checkConnection(); };
  window.addEventListener('offline', offline); window.addEventListener('online', connected);
  const timer = window.setInterval(() => { if (!online && navigator.onLine && !document.hidden) connected(); }, 15000);
  return () => { clearInterval(timer); window.removeEventListener('offline', offline); window.removeEventListener('online', connected); };
}
