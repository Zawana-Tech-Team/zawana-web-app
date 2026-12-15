import { RECONNECTED } from '../pwa/protocol';
export const BADMINTON_ROSTER_CHANGED = 'zawana-badminton-roster-changed';
export function badmintonRosterMutation(path: string, method: string) {
  if(path==='/badminton/beneficiaries/quote')return false;
  return ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method.toUpperCase()) && /^\/(?:payments|badminton\/(?:enrollments|check-ins|package-purchases|beneficiaries)|member\/(?:badminton-packages|badminton-enrollments)|attendance\/packages)(?:\/|$)/.test(path);
}
/** Revalidate reads across tabs and after recovery. Never stores or replays an action. */
export function observeBadmintonRoster(refresh: () => void) {
  let pending: ReturnType<typeof setTimeout> | undefined, channel: BroadcastChannel | undefined;
  const schedule = () => { if (!document.hidden && !pending) pending = setTimeout(() => { pending = undefined; refresh(); }, 50); };
  try { channel = new BroadcastChannel('zawana-badminton-roster'); channel.onmessage = event => { if (event.data === 'changed') schedule(); }; } catch { /* Visible polling remains available. */ }
  const changed = () => { channel?.postMessage('changed'); schedule(); };
  const timer = setInterval(schedule, 15000);
  window.addEventListener(BADMINTON_ROSTER_CHANGED, changed); window.addEventListener('focus', schedule); window.addEventListener('online', schedule); window.addEventListener(RECONNECTED, schedule); document.addEventListener('visibilitychange', schedule);
  return () => { clearInterval(timer); clearTimeout(pending); channel?.close(); window.removeEventListener(BADMINTON_ROSTER_CHANGED, changed); window.removeEventListener('focus', schedule); window.removeEventListener('online', schedule); window.removeEventListener(RECONNECTED, schedule); document.removeEventListener('visibilitychange', schedule); };
}
