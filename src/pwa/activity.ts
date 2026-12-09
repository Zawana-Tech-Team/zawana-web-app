// Only counters and UI state live here; no payloads, credentials or records.
let requests = 0, locked = false, uncertain = false, dirty = false;
let path = typeof location === 'undefined' ? '/' : location.pathname;
const listeners = new Set<() => void>();
const persistentWork = new Map<symbol, string>();
const changed = () => listeners.forEach(listener => listener());
export const subscribeActivity = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function updateBlockedReason() {
  if (typeof document === 'undefined') return 'Updates are available in the browser.';
  if (!navigator.onLine) return 'Reconnect before updating.';
  if (requests) return 'Wait for current requests to finish.';
  if (uncertain) return 'A request lost its connection. Check its history before manually reloading this tab.';
  if (persistentWork.size) return persistentWork.values().next().value!;
  if (dirty) return 'Finish or discard your changes, then return to your dashboard to update.';
  if (document.querySelector('[role="dialog"], [aria-modal="true"], [aria-busy="true"]')) return 'Close open dialogs and finish current work before updating.';
  // Transactional screens stay protected even between API calls or when a
  // checkout is awaiting an external provider. Idle dashboards/login/profile only.
  if (!/^\/(?:login|profile|settings|member|coach|admin|owner|badminton-fo)?\/?$/.test(location.pathname))
    return 'Finish this workflow, then open your dashboard or Settings to update.';
  return '';
}
export function blockUpdateForWork(reason: string) {
  const key = Symbol(); persistentWork.set(key, reason); changed();
  return () => { persistentWork.delete(key); changed(); };
}
export const isUpdateLocked = () => locked;
export function lockForUpdate(value: boolean) { locked = value; changed(); }
export function beginRequest() {
  if (locked) throw new Error('Zawana is updating. Please wait before starting another action.');
  requests++; changed();
  let done = false;
  return () => { if (!done) { done = true; requests--; changed(); } };
}
export function markUncertainRequest() { uncertain = true; changed(); }
export function observeActivity() {
  const input = (event: Event) => {
    if (event.target instanceof Element && !event.target.closest('[data-pwa-ui]')) { dirty = true; changed(); }
  };
  // Track pathname changes without taking over React Router or its forms.
  const timer = window.setInterval(() => {
    if (path !== location.pathname) { path = location.pathname; dirty = false; changed(); }
    else changed();
  }, 1000);
  document.addEventListener('input', input, true); document.addEventListener('change', input, true);
  return () => { clearInterval(timer); document.removeEventListener('input', input, true); document.removeEventListener('change', input, true); };
}
