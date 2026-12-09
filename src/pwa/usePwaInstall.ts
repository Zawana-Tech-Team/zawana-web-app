import { useEffect, useState } from 'react';
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
// One shared listener captures the early browser event even before login/profile mounts.
let promptEvent: InstallEvent | null = null;
const subscribers = new Set<() => void>();
if (typeof window !== 'undefined') window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); promptEvent = event as InstallEvent; subscribers.forEach(listener => listener());
});
export function usePwaInstall() {
  const [installed, setInstalled] = useState(standalone);
  const [available, setAvailable] = useState(!!promptEvent);
  const [busy, setBusy] = useState(false);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const refresh = () => { setInstalled(standalone()); setAvailable(!!promptEvent); };
    const completed = () => { promptEvent = null; setInstalled(true); setAvailable(false); };
    subscribers.add(refresh); media.addEventListener('change', refresh); window.addEventListener('appinstalled', completed);
    refresh();
    return () => { subscribers.delete(refresh); media.removeEventListener('change', refresh); window.removeEventListener('appinstalled', completed); };
  }, []);
  const install = async () => {
    if (!promptEvent || busy) return;
    const event = promptEvent; promptEvent = null; setBusy(true); subscribers.forEach(listener => listener());
    try { await event.prompt(); await event.userChoice; }
    finally { setBusy(false); }
  };
  return { installed, available, ios, busy, install, supported: window.isSecureContext && 'serviceWorker' in navigator };
}
