import { get, getToken } from '../api';
import { API_BASE_URL } from '../config/runtime';
import { INBOX_REFRESH } from './notificationInbox';
import { RECONNECTED } from '../pwa/protocol';

/** One authenticated foreground stream per provider. No tokens in URLs or persisted event data. */
export function observeNotificationStream() {
  let stopped = false, flight: AbortController | null = null, timer: ReturnType<typeof setTimeout> | undefined, failures = 0;
  const start = async () => {
    if (stopped || document.hidden || flight || !getToken()) return;
    const controller = new AbortController(); flight = controller;
    try {
      const response = await fetch(`${API_BASE_URL}/notifications/events`, { headers: { Authorization: `Bearer ${getToken()}`, Accept: 'text/event-stream' }, cache: 'no-store', signal: controller.signal });
      if (response.status === 401) { await get('/notifications/push/config'); throw new Error('Session renewed.'); }
      if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream') || !response.body) throw new Error('Notification stream unavailable.');
      failures = 0; const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '';
      while (!controller.signal.aborted) { const { value, done } = await reader.read(); if (done) break; pending += decoder.decode(value, { stream: true }); let end; while ((end = pending.indexOf('\n\n')) !== -1) { const event = pending.slice(0, end); pending = pending.slice(end + 2); if (event.includes('event: refresh')) window.dispatchEvent(new Event(INBOX_REFRESH)); } if (pending.length > 8192) throw new Error('Unexpected stream response.'); }
    } catch { /* The existing inbox polling remains available while stream transport reconnects. */ }
    finally { if (flight === controller) flight = null; if (!stopped && !document.hidden) timer = setTimeout(() => void start(), Math.min(60000, 2000 * 2 ** Math.min(failures++, 5))); }
  };
  const resume = () => { clearTimeout(timer); if (document.hidden) flight?.abort(); else void start(); };
  document.addEventListener('visibilitychange', resume); window.addEventListener(RECONNECTED, resume); void start();
  return () => { stopped = true; clearTimeout(timer); flight?.abort(); document.removeEventListener('visibilitychange', resume); window.removeEventListener(RECONNECTED, resume); };
}
