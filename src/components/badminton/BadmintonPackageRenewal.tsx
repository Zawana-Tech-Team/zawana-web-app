import { useEffect, useRef, useState } from 'react';
import { get, post } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../UI';
import { Select } from '../Select';
import { PackagePaymentFields } from './PackagePaymentFields';

type Package = { id: string; title: string; price: number; status: string; category?: { code: string; active: boolean } };
export function BadmintonPackageRenewal({ enrollmentId, categoryCode, customer, onClose, onRenewed }: { enrollmentId: string; categoryCode: string | null; customer: string; onClose: () => void; onRenewed: () => void }) {
  const { user } = useAuth();
  const [packages, setPackages] = useState<Package[]>([]), [packageId, setPackageId] = useState(''), [employeeName, setEmployeeName] = useState(user?.name || ''), [transactionId, setTransactionId] = useState(''), [paymentMethod, setPaymentMethod] = useState('Cash'), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => { let live = true; void get<Package[]>('/packages/badminton').then(rows => { if (live) setPackages(rows.filter(row => row.status === 'active' && row.category?.active && row.category.code === categoryCode)); }).catch(cause => { if (live) setError(cause.message); }); return () => { live = false; }; }, [categoryCode]);
  const ready = !!packageId && employeeName.trim().length >= 2 && (paymentMethod === 'Cash' || transactionId.trim().length >= 3);
  const submit = async () => {
    if (!ready || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await post(`/badminton/enrollments/${enrollmentId}/renew`, { packageId, employeeName: employeeName.trim(), paymentMethod, transactionId: paymentMethod === 'Cash' ? undefined : transactionId.trim(), discountPercent: 0 }); onRenewed(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not renew this package.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <section className="rounded-2xl border border-zawana-border bg-white p-5" aria-label={`Renew package for ${customer}`}>
    <h2 className="font-semibold">Renew package · {customer}</h2><p className="mt-1 text-sm text-zawana-500">Validity restarts today. Eligible unused sessions transfer once.</p>
    <fieldset disabled={busy} className="mt-4 grid gap-4 sm:grid-cols-2"><label>Package<Select value={packageId} onChange={event => setPackageId(event.target.value)}><option value="">Choose package</option>{packages.map(row => <option key={row.id} value={row.id}>{row.title} · {row.price.toLocaleString()} MMK</option>)}</Select></label><label>Payment method<Select value={paymentMethod} onChange={event => { setPaymentMethod(event.target.value); setTransactionId(''); }}><option>Cash</option><option>Online Payment</option></Select></label><PackagePaymentFields employeeName={employeeName} transactionId={transactionId} online={paymentMethod !== 'Cash'} disabled={busy} onEmployeeName={setEmployeeName} onTransactionId={setTransactionId}/></fieldset>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <div className="mt-4 flex gap-2"><Button loading={busy} disabled={busy || !ready} onClick={() => void submit()}>Confirm payment & renew</Button><Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button></div>
  </section>;
}
