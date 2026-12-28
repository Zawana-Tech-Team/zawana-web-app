import { categoryLabel } from '../components/BadmintonCategoryField';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import type QrScanner from 'qr-scanner';
import { Camera, Check, QrCode, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { get, post } from '../api';
import '../components/member-premium.css';
type Preview = { categoryCode: string; enrollment: { id: string; studentName:string; packageName: string; sessionsRemaining: number; expiryDate: string }; sessionsDeducted: number; expectedRemaining: number };
const key = 'zawana_pending_checkin';
function parse(value: string) {
  const input = value.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(input)) return input;
  const url = new URL(input);
  if (url.origin !== location.origin || url.pathname !== '/check-in' || !/^[A-Za-z0-9_-]{43}$/.test(url.hash.slice(1))) throw new Error('Scan a Zawana front desk check-in QR code.');
  return url.hash.slice(1);
}
export default function QrCheckIn() {
  const { user, loading } = useAuth();
  const [params]=useSearchParams(),route=useLocation(),navigate=useNavigate();
  const [beneficiaryId,setBeneficiaryId]=useState(params.get('beneficiary')||''),[beneficiaries,setBeneficiaries]=useState<{id:string;name:string}[]>([]),[beneficiariesLoading,setBeneficiariesLoading]=useState(true);
  useEffect(()=>{let live=true;setBeneficiariesLoading(true);if(user?.role==='member')void get<{id:string;name:string}[]>('/badminton/beneficiaries').then(rows=>{if(live)setBeneficiaries(rows);}).catch(()=>{if(live)setError('Beneficiaries could not load. Refresh to try again.');}).finally(()=>{if(live)setBeneficiariesLoading(false);});return()=>{live=false;};},[user?.id,user?.role]);
  const userId = user?.id, userRole = user?.role;
  const [token, setToken] = useState(() => location.hash.slice(1) || sessionStorage.getItem(key) || '');
  const [camera, setCamera] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null), [previewBusy, setPreviewBusy] = useState(false), [previewVersion, setPreviewVersion] = useState(0);
  const [result, setResult] = useState<{ categoryCode: string; enrollment: { packageName: string; sessionsRemaining: number } } | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (token) sessionStorage.setItem(key, token); }, [token]);
  useEffect(()=>{if(route.hash){setToken(route.hash.slice(1));setResult(null);navigate({pathname:route.pathname,search:route.search,hash:''},{replace:true});}},[route.hash,route.pathname,route.search,navigate]);
  const accept = useCallback((value: string) => { try { setToken(parse(value)); setCamera(false); setError(''); } catch { setError('Scan a Zawana front desk check-in QR code.'); } }, []);
  useEffect(() => {
    if (!camera || !video.current) return;
    let scanner: QrScanner | undefined, cancelled = false;
    void import('qr-scanner').then(async ({ default: Scanner }) => {
      if (cancelled || !video.current) return;
      scanner = new Scanner(video.current, value => accept(value.data), { preferredCamera: 'environment', returnDetailedScanResult: true });
      try { await scanner.start(); if (cancelled) scanner.destroy(); } catch { scanner.destroy(); if (!cancelled) { setCamera(false); setError('Camera unavailable. Allow camera access, upload a QR photo, or scan with your phone camera.'); } }
    }).catch(() => { if (!cancelled) { setCamera(false); setError('Scanner could not load. Please retry.'); } });
    return () => { cancelled = true; scanner?.destroy(); };
  }, [camera, accept]);
  useEffect(() => {
    setPreview(null);
    if (!token || !userId || userRole !== 'member') return;
    let active = true;
    setPreviewBusy(true); setError('');
    post<Preview>('/check-in/preview', { token, ...(beneficiaryId?{beneficiaryId}:{}) }).then(data => { if (active) setPreview(data); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setPreviewBusy(false); });
    return () => { active = false; };
  }, [token, userId, userRole, previewVersion,beneficiaryId]);
  const confirm = async () => {
    setBusy(true); setError('');
    try { const data = await post<{ categoryCode: string; enrollment: { packageName: string; sessionsRemaining: number } }>('/check-in/scan', { token: parse(token), ...(beneficiaryId?{beneficiaryId}:{}) }); setResult(data); sessionStorage.removeItem(key); setToken(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Check-in failed.'); }
    finally { setBusy(false); }
  };
  return <main className="qr-member"><Link to="/membership" className="premium-back">← Back to Packages</Link><section className="qr-member-card"><span className="qr-icon"><QrCode size={26} strokeWidth={1.5} /></span><p className="premium-kicker">BADMINTON · CHECK-IN</p><h1>{result ? 'You’re checked in.' : 'Your next session starts here.'}</h1>
    {loading ? <p role="status">Loading your account…</p> : !user ? <><p>Sign in to check in with the front desk QR code.</p><Link className="premium-primary" to="/login">Sign in to continue</Link></> : user.role !== 'member' ? <p>Use your member account to scan a check-in code.</p> : result ? <div role="status"><Check size={32} /><p className="premium-kicker">{categoryLabel(result.categoryCode)}</p><h2>{result.enrollment.packageName}</h2><p>One session used · {result.enrollment.sessionsRemaining} remaining.</p><Link className="premium-primary" to="/attendance">View attendance</Link></div> : <><label className="block my-4 text-sm">Who is attending?<select aria-label="Who is attending?" className="block mt-2 w-full rounded-lg border p-3" disabled={busy||beneficiariesLoading} value={beneficiaryId} onChange={e=>{setBeneficiaryId(e.target.value);setPreview(null);}}><option value="">Myself — {user.name}</option>{beneficiariesLoading&&beneficiaryId&&<option value={beneficiaryId}>Loading attendee…</option>}{!beneficiariesLoading&&beneficiaryId&&!beneficiaries.some(person=>person.id===beneficiaryId)&&<option value={beneficiaryId}>Selected attendee · existing package</option>}{beneficiaries.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label><p>Scan the code displayed at the front desk. You can review the category, package and session balance before confirming.</p>{camera && <video ref={video} className="qr-video" muted playsInline />}{token ? <div className="qr-confirm">{previewBusy ? <p role="status">Checking category and package…</p> : preview ? <><p className="font-semibold">{preview.enrollment.studentName}</p><span className="qr-live">{categoryLabel(preview.categoryCode)}</span><h2 className="mt-4 text-xl font-semibold">{preview.enrollment.packageName}</h2><dl className="qr-preview-facts"><div><dt>Current balance</dt><dd>{preview.enrollment.sessionsRemaining} sessions</dd></div><div><dt>This visit</dt><dd>1 session</dd></div><div><dt>After check-in</dt><dd>{preview.expectedRemaining} remaining</dd></div><div><dt>Package expires</dt><dd>{preview.enrollment.expiryDate}</dd></div></dl><p className="text-xs">We use the eligible {categoryLabel(preview.categoryCode).toLowerCase()} package expiring soonest. The final balance is checked again when you confirm.</p></> : <button className="premium-secondary" disabled={busy} onClick={() => setPreviewVersion(v => v + 1)}>Retry package preview</button>}<button className="premium-primary" disabled={busy || previewBusy || !preview} onClick={() => void confirm()}>{busy ? 'Checking in…' : 'Confirm check-in'}</button><button className="premium-secondary" disabled={busy} onClick={() => { setToken(''); sessionStorage.removeItem(key); }}>Scan another code</button></div> : <div className="qr-scan-actions"><button className="premium-primary" onClick={() => setCamera(v => !v)}><Camera size={17} />{camera ? 'Stop camera' : 'Scan front desk QR'}</button><label className="premium-secondary"><Upload size={16} />Upload QR photo<input aria-label="Upload QR photo" className="sr-only" type="file" accept="image/*" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { const { default: Scanner } = await import('qr-scanner'); accept((await Scanner.scanImage(file, { returnDetailedScanResult: true })).data); } catch { setError('No valid QR code found in this image.'); } e.target.value = ''; }} /></label></div>}</>}{error && <p className="premium-error" role="alert">{error}</p>}</section></main>;
}
