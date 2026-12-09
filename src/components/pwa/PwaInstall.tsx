import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePwaInstall } from '../../pwa/usePwaInstall';
import './pwa.css';
export function PwaInstall() {
  const { installed, available, ios, busy, install, supported } = usePwaInstall();
  const [instructions, setInstructions] = useState(false);
  const [error, setError] = useState('');
  if (installed || !supported) return null;
  return <section className="pwa-install" data-pwa-ui aria-label="Install Zawana">
    <button type="button" className="pwa-link" disabled={busy} onClick={() => {
      setError('');
      if (available) void install().catch(() => setError('Installation could not start. Try your browser’s install menu.'));
      else setInstructions(value => !value);
    }}><Download size={16} aria-hidden="true"/>{busy ? 'Opening installation…' : 'Install Zawana'}</button>
    {instructions && <div className="pwa-instructions">
      <button type="button" className="pwa-dismiss" aria-label="Close installation instructions" onClick={() => setInstructions(false)}><X size={16}/></button>
      <strong>Add Zawana to your device</strong>
      <p>{ios ? 'In Safari, open the Share menu, choose Add to Home Screen, then tap Add. If you are using another browser, open this page in Safari first.' : 'Open your browser menu and choose Install Zawana or Add to Home Screen. On Safari for Mac, choose File → Add to Dock. Installation options depend on your browser.'}</p>
      <p>You will still need an internet connection for bookings, payments and attendance.</p>
    </div>}
    {error && <p role="status">{error}</p>}
  </section>;
}
