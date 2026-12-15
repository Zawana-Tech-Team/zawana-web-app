import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { get, patch, post } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { DeskDialog, DeskSteps } from '../court-desk/DeskDialog';
import { Button } from '../UI';
import { PackagePaymentFields } from './PackagePaymentFields';
import './badminton-cart.css';

type Person = { id: string; name: string };
type Offer = { id: string; title: string; price: number; sessions: number; status: string; category?: { name: string; code: string; active: boolean } | null };
type Attendee = { key: string; packageId: string; beneficiaryId: string; name: string; editing: boolean; quantity: number };
type PurchaseItem = { packageId: string; beneficiaryId: string | null };
type QuoteItem = { packageId: string; studentId: string; packageName: string; studentName: string; price: number; sessions: number; startDate: string; expiryDate: string };
type Quote = { revision: string; total: number; items: QuoteItem[] };
const attendeeRow = (packageId = '', beneficiaryId = ''): Attendee => ({ key: crypto.randomUUID(), packageId, beneficiaryId, name: '', editing: false, quantity: 1 });

export function BadmintonCart({ initialPackageId, initialPurchaserId, onClose, onPurchased }: { initialPackageId?: string; initialPurchaserId?: string; onClose: () => void; onPurchased: () => void }) {
  const { user } = useAuth(), staff = user?.role !== 'member';
  const [offers, setOffers] = useState<Offer[]>([]), [people, setPeople] = useState<Person[]>([]), [accounts, setAccounts] = useState<Person[]>([]);
  const [purchaserId, setPurchaserId] = useState(staff ? initialPurchaserId || '' : user?.id || '');
  const [rows, setRows] = useState<Attendee[]>(() => [attendeeRow(initialPackageId)]);
  const [quote, setQuote] = useState<Quote | null>(null), [reviewItems, setReviewItems] = useState<PurchaseItem[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true), [peopleLoading, setPeopleLoading] = useState(false), [retry, setRetry] = useState(0);
  const [method, setMethod] = useState('Cash'), [employee, setEmployee] = useState(user?.name || ''), [reference, setReference] = useState('');
  const requestKey = useRef(crypto.randomUUID()), lock = useRef(false);
  const fixedPackage = offers.find(offer => offer.id === initialPackageId);
  const purchaserName = staff ? accounts.find(person => person.id === purchaserId)?.name || 'Account owner' : user?.name || 'Myself';
  const count = rows.reduce((total, row) => total + row.quantity, 0);
  const ready = !loading && !peopleLoading && !!purchaserId && count > 0 && count <= 30 && rows.every(row => offers.some(offer => offer.id === row.packageId) && Number.isInteger(row.quantity) && row.quantity > 0 && row.beneficiaryId !== 'choose' &&
    (row.beneficiaryId === 'new' || row.editing ? row.name.trim().length >= 2 : !row.beneficiaryId || people.some(person => person.id === row.beneficiaryId)));
  const paymentReady = !staff || employee.trim().length >= 2 && (method === 'Cash' || reference.trim().length >= 3);

  useEffect(() => {
    let live = true; setLoading(true);
    void Promise.all([get<Offer[]>('/packages/badminton'), staff ? get<Person[]>('/badminton/member-accounts') : Promise.resolve([])]).then(([packages, members]) => {
      if (live) { setOffers(packages.filter(row => row.status === 'active' && row.category?.active && row.category.code)); setAccounts(members); }
    }).catch(cause => { if (live) setError(cause.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [staff, retry]);
  useEffect(() => {
    let live = true; setPeople([]);
    if (!purchaserId) { setPeopleLoading(false); return; }
    setPeopleLoading(true);
    void get<Person[]>(`/badminton/beneficiaries?purchaserId=${encodeURIComponent(purchaserId)}`).then(value => { if (live) setPeople(value); }).catch(cause => { if (live) setError(cause.message); }).finally(() => { if (live) setPeopleLoading(false); });
    return () => { live = false; };
  }, [purchaserId, retry]);
  const changed = () => { setQuote(null); setReviewItems([]); setError(''); requestKey.current = crypto.randomUUID(); };
  const editRow = (key: string, changes: Partial<Attendee>) => { setRows(current => current.map(row => row.key === key ? { ...row, ...changes } : row)); changed(); };
  const review = async () => {
    if (lock.current || !ready) return;
    lock.current = true; setBusy(true); setError('');
    const resolved = rows.map(row => ({ ...row }));
    try {
      // Save names during Continue. Keep each resolved ID on failure so retries do not create the person again.
      for (const row of resolved) {
        if (row.beneficiaryId !== 'new' && !row.editing) continue;
        const person = row.editing ? await patch<Person>(`/badminton/beneficiaries/${row.beneficiaryId}`, { name: row.name.trim() }) : await post<Person>('/badminton/beneficiaries', { name: row.name.trim(), purchaserId });
        row.beneficiaryId = person.id; row.name = ''; row.editing = false;
        setPeople(current => [...current.filter(value => value.id !== person.id), person]);
        setRows(resolved.map(value => ({ ...value })));
      }
      const items = resolved.flatMap(row => Array.from({ length: row.quantity }, () => ({ packageId: row.packageId, beneficiaryId: row.beneficiaryId || null })));
      const reviewed = await post<Quote>('/badminton/beneficiaries/quote', { purchaserId, items });
      setReviewItems(items); setQuote(reviewed);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not review your order. Please try again.'); }
    finally { lock.current = false; setBusy(false); }
  };
  const pay = async () => {
    if (lock.current || !quote || !paymentReady) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await post('/badminton/beneficiaries/checkout', { purchaserId, items: reviewItems, confirmed: true, revision: quote.revision, requestKey: requestKey.current,
        ...(staff ? { payment: { paymentMethod: method, employeeName: employee, transactionId: method === 'Online Payment' ? reference : undefined, discountPercent: 0 } } : {}) });
      onPurchased();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Payment confirmation failed. Please try again.'); if ((cause as { status?: number }).status === 409) setQuote(null); }
    finally { lock.current = false; setBusy(false); }
  };
  const groups = new Map<string, QuoteItem & { quantity: number; total: number }>();
  for (const item of quote?.items || []) {
    const key = `${item.packageId}:${item.studentId}`, previous = groups.get(key);
    groups.set(key, previous ? { ...previous, quantity: previous.quantity + 1, total: previous.total + item.price } : { ...item, quantity: 1, total: item.price });
  }
  const packageTitle = quote && initialPackageId ? quote.items[0].packageName : fixedPackage?.title;
  const packageSessions = quote && initialPackageId ? quote.items[0].sessions : fixedPackage?.sessions;
  const packagePrice = quote && initialPackageId ? quote.items[0].price : fixedPackage?.price;
  return <DeskDialog size="compact" className="badminton-cart-dialog" title="Purchase packages" heading={quote ? 'Review & pay' : 'Who will use this package?'} onClose={onClose} onCancel={quote ? () => { setQuote(null); setError(''); } : onClose} cancelLabel={quote ? 'Back' : 'Cancel'} busy={busy}
    steps={<DeskSteps labels={['Attendees', 'Review & pay']} current={quote ? 1 : 0}/>}
    summary={quote && <div><p>Total</p><strong>{quote.total.toLocaleString()} MMK</strong></div>}
    actions={<Button loading={busy} disabled={busy || (quote ? !paymentReady : !ready)} onClick={() => void (quote ? pay() : review())}>{quote ? staff ? 'Confirm payment & activate' : 'Confirm simulated payment' : 'Review order'}</Button>}>
    <div className="badminton-cart">
      {loading ? <p role="status">Loading package…</p> : <>
        {initialPackageId && <div className="badminton-cart-package"><div><h3>{packageTitle || 'Package unavailable'}</h3>{packageSessions !== undefined && <p>{packageSessions} sessions per package</p>}</div>{packagePrice !== undefined && !quote && <span>{packagePrice.toLocaleString()} MMK <small>each</small></span>}</div>}
        <fieldset disabled={busy}>
          {quote ? <>
            {staff && <p className="badminton-cart-purchaser">Purchasing account: {purchaserName}</p>}
            <ol className="badminton-cart-review">{[...groups].map(([key, item]) => <li key={key}><div><strong>{item.studentName}</strong>{!initialPackageId && <p>{item.packageName}</p>}<p>{initialPackageId ? `${item.quantity} ${item.quantity===1?'package':'packages'}` : item.quantity === 1 ? `${item.sessions} sessions` : `${item.quantity} packages · ${item.sessions} sessions each`}</p><p>Valid {item.startDate} – {item.expiryDate}</p></div>{(groups.size>1||!initialPackageId)&&<span>{item.total.toLocaleString()} MMK</span>}</li>)}</ol>
            {staff ? <><label>Payment method<select aria-label="Payment method" value={method} onChange={event => setMethod(event.target.value)}><option>Cash</option><option>Online Payment</option></select></label><PackagePaymentFields employeeName={employee} transactionId={reference} online={method === 'Online Payment'} disabled={busy} onEmployeeName={setEmployee} onTransactionId={setReference}/></> : <p className="membership-simulation">Payment is simulated. No money is charged.</p>}
          </> : <>
            {staff && (initialPurchaserId ? <p className="badminton-cart-purchaser">Purchasing account: {purchaserName}</p> : <label>Purchasing account<select aria-label="Purchasing account" value={purchaserId} onChange={event => { setPurchaserId(event.target.value); setRows([attendeeRow(initialPackageId)]); changed(); }}><option value="">Choose member account</option>{accounts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>)}
            {peopleLoading && <p role="status" className="text-xs">Loading saved attendees…</p>}
            {rows.map((row, index) => <section className="badminton-cart-attendee" key={row.key} aria-label={`Attendee ${index + 1}`}>
              {rows.length > 1 && <header><h3>Attendee {index + 1}</h3><Button variant="ghost" aria-label={`Remove attendee ${index + 1}`} onClick={() => { setRows(current => current.filter(value => value.key !== row.key)); changed(); }}><Trash2 size={15} aria-hidden="true"/>Remove</Button></header>}
              {!initialPackageId && <label>Package<select aria-label={`Package ${index + 1}`} value={row.packageId} onChange={event => editRow(row.key, { packageId: event.target.value })}><option value="">Choose package</option>{offers.map(offer => <option key={offer.id} value={offer.id}>{offer.title} · {offer.price.toLocaleString()} MMK</option>)}</select></label>}
              <div className="badminton-cart-attendee-fields"><label>Attendee<select aria-label={`Attendee ${index + 1}`} disabled={!purchaserId || peopleLoading} value={row.beneficiaryId} onChange={event => editRow(row.key, { beneficiaryId: event.target.value, name: '', editing: false })}>{row.beneficiaryId === 'choose' && <option value="choose" disabled>Choose attendee</option>}<option value="">{staff ? 'Account owner' : 'Myself'} — {purchaserName}</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}<option value="new">Someone else — enter a name</option></select></label><label className="badminton-cart-quantity">Quantity<input aria-label={`Package quantity ${index + 1}`} type="number" min={1} max={30} step={1} inputMode="numeric" value={row.quantity || ''} onChange={event => editRow(row.key, { quantity: Number(event.target.value) })}/></label></div>
              {(row.beneficiaryId === 'new' || row.editing) && <label>Full name<input aria-label={`Full name ${index + 1}`} required minLength={2} maxLength={120} autoComplete="off" value={row.name} onChange={event => editRow(row.key, { name: event.target.value })}/></label>}
              {row.beneficiaryId && !['new', 'choose'].includes(row.beneficiaryId) && !row.editing && <button className="badminton-cart-edit-name" onClick={() => editRow(row.key, { editing: true, name: people.find(person => person.id === row.beneficiaryId)?.name || '' })}>Edit name</button>}
            </section>)}
            <button className="badminton-cart-add-person" disabled={!purchaserId || peopleLoading || count >= 30} onClick={() => { setRows(current => [...current, attendeeRow(initialPackageId || current[0].packageId, 'choose')]); changed(); }}><Plus size={15} aria-hidden="true"/>Add another person</button>
            {count > 30 && <p role="alert" className="membership-error">An order can contain up to 30 packages. Reduce the quantity to continue.</p>}
          </>}
        </fieldset>
      </>}
      {error && <p role="alert" className="membership-error">{error}{!offers.length && <button className="ml-2 underline" onClick={() => setRetry(value => value + 1)}>Retry</button>}</p>}
    </div>
  </DeskDialog>;
}
