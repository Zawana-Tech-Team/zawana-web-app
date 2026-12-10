import { useRef, useState } from 'react';
import { post } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../UI';
import { Select } from '../Select';
import { PackagePaymentFields } from './PackagePaymentFields';

/** Uses the existing purchase settlement; its unique receipt prevents duplicate activation. */
export function BadmintonPurchaseActivation({ purchaseId, customer, packageName, amount, onClose, onActivated }: { purchaseId: string; customer: string; packageName: string; amount: number; onClose: () => void; onActivated: () => void }) {
  const { user } = useAuth();
  const [employeeName, setEmployeeName] = useState(user?.name || ''), [transactionId, setTransactionId] = useState(''), [paymentMethod, setPaymentMethod] = useState('Cash'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), ready = employeeName.trim().length >= 2 && (paymentMethod === 'Cash' || transactionId.trim().length >= 3);
  const activate = async () => {
    if (!ready || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await post(`/badminton/package-purchases/${purchaseId}/settle`, { employeeName: employeeName.trim(), paymentMethod, transactionId: paymentMethod === 'Cash' ? undefined : transactionId.trim(), discountPercent: 0 }); onActivated(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not activate this purchase.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <section className="rounded-2xl border border-zawana-border bg-white p-5" aria-label={`Activate package for ${customer}`}>
    <h2 className="font-semibold">Activate package · {customer}</h2><p className="mt-1 text-sm text-zawana-500">{packageName} · {amount.toLocaleString()} MMK. Confirm payment received to activate this purchase.</p>
    <fieldset disabled={busy} className="mt-4 space-y-4"><label>Payment method<Select value={paymentMethod} onChange={event => { setPaymentMethod(event.target.value); setTransactionId(''); }}><option>Cash</option><option>Online Payment</option></Select></label><PackagePaymentFields employeeName={employeeName} transactionId={transactionId} online={paymentMethod !== 'Cash'} disabled={busy} onEmployeeName={setEmployeeName} onTransactionId={setTransactionId}/></fieldset>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy || !ready} loading={busy} onClick={() => void activate()}>Confirm payment & activate</Button><Button disabled={busy} variant="ghost" onClick={onClose}>Cancel</Button></div>
  </section>;
}
