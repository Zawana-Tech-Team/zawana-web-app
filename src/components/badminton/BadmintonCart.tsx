import { relationships } from './SavedAttendees';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CreditCard, Info, Package, Plus, Trash2, UserRound, Users } from 'lucide-react';
import { formatBookingDate } from '../../utils/bookingDates';
import { get, patch, post } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { DeskDialog, DeskSteps } from '../court-desk/DeskDialog';
import { Button } from '../UI';
import { PackagePaymentFields } from './PackagePaymentFields';
import './badminton-cart.css';

type Person = { id: string; name: string; relationship?: string | null };
type Offer = { id: string; title: string; price: number; sessions: number; status: string; category?: { name: string; code: string; active: boolean } | null };
type Attendee = { key: string; packageId: string; beneficiaryId: string; name: string; relationship: string; editing: boolean; quantity: number };
type PurchaseItem = { packageId: string; beneficiaryId: string | null };
type QuoteItem = { packageId: string; studentId: string; packageName: string; studentName: string; price: number; sessions: number; startDate: string; expiryDate: string };
type Quote = { revision: string; total: number; items: QuoteItem[] };
const attendeeRow = (packageId = '', beneficiaryId = ''): Attendee => ({ key: crypto.randomUUID(), packageId, beneficiaryId, name: '', relationship: '', editing: false, quantity: 1 });

export function BadmintonCart({ initialPackageId, initialPurchaserId, initialBeneficiaryId, onClose, onPurchased }: { initialPackageId?: string; initialPurchaserId?: string; initialBeneficiaryId?: string; onClose: () => void; onPurchased: () => void }) {
  const { user } = useAuth(), staff = user?.role !== 'member';
  const [offers, setOffers] = useState<Offer[]>([]), [people, setPeople] = useState<Person[]>([]), [accounts, setAccounts] = useState<Person[]>([]);
  const [purchaserId, setPurchaserId] = useState(staff ? initialPurchaserId || '' : user?.id || '');
  const [rows, setRows] = useState<Attendee[]>(() => [attendeeRow(initialPackageId, initialBeneficiaryId)]);
  const [quote, setQuote] = useState<Quote | null>(null), [reviewItems, setReviewItems] = useState<PurchaseItem[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true), [peopleLoading, setPeopleLoading] = useState(false), [retry, setRetry] = useState(0);
  const [method, setMethod] = useState('Cash'), [employee, setEmployee] = useState(user?.name || ''), [reference, setReference] = useState('');
  const requestKey = useRef(crypto.randomUUID()), lock = useRef(false);
  const fixedPackage = offers.find(offer => offer.id === initialPackageId);
  const purchaserName = staff ? accounts.find(person => person.id === purchaserId)?.name || 'Account owner' : user?.name || 'Myself';
  const count = rows.reduce((total, row) => total + row.quantity, 0);
  const ready = !loading && !peopleLoading && !!purchaserId && count > 0 && count <= 30 && rows.every(row => offers.some(offer => offer.id === row.packageId) && Number.isInteger(row.quantity) && row.quantity > 0 && row.beneficiaryId !== 'choose' &&
    (row.beneficiaryId === 'new' || row.editing ? row.name.trim().length >= 2 && !!row.relationship && (row.editing || people.length + rows.filter(value => value.beneficiaryId === 'new').length <= 5) : !row.beneficiaryId || people.some(person => person.id === row.beneficiaryId)));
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
        const person = row.editing ? await patch<Person>(`/badminton/beneficiaries/${row.beneficiaryId}`, { name: row.name.trim(), relationship: row.relationship }) : await post<Person>('/badminton/beneficiaries', { name: row.name.trim(), relationship: row.relationship, purchaserId });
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
  return <DeskDialog size="standard" className="badminton-cart-dialog" title="Purchase packages" heading={quote ? 'Review & pay' : initialPackageId ? 'Who will use this package?' : 'People & packages'} eyebrow="PACKAGE CHECKOUT" description={quote ? 'Check the details below, then confirm your payment.' : 'Choose each attendee and their package. Everyone keeps their own session balance.'} onClose={onClose} onCancel={quote ? () => { setQuote(null); setError(''); } : onClose} cancelLabel={quote ? 'Back' : 'Cancel'} busy={busy}
    steps={<DeskSteps labels={['Attendees', 'Review & pay']} current={quote ? 1 : 0}/>}
    summary={<div className="badminton-cart-total"><p>{quote ? 'Order total' : 'Your order'}</p><strong>{quote ? <>{quote.total.toLocaleString()} <small>MMK</small></> : `${rows.length} ${rows.length === 1 ? 'person' : 'people'} · ${count} ${count === 1 ? 'package' : 'packages'}`}</strong></div>}
    actions={<Button loading={busy} disabled={busy || (quote ? !paymentReady : !ready)} onClick={() => void (quote ? pay() : review())}>{quote ? staff ? 'Confirm payment & activate' : 'Confirm simulated payment' : 'Review order'}{quote ? <Check size={16} aria-hidden="true"/> : <ArrowRight size={16} aria-hidden="true"/>}</Button>}>
    <div className="badminton-cart">
      {loading ? <p role="status">Loading package…</p> : <>
        {initialPackageId && <div className="badminton-cart-package"><span className="badminton-cart-package-icon" aria-hidden="true"><Package size={21}/></span><div><h3>{packageTitle || 'Package unavailable'}</h3>{packageSessions !== undefined && <p>{packageSessions} sessions per package</p>}</div>{packagePrice !== undefined && !quote && <span className="badminton-cart-package-price">{packagePrice.toLocaleString()} MMK <small>per package</small></span>}</div>}
        <fieldset disabled={busy}>
          {quote ? <>
            {staff && <div className="badminton-cart-account"><UserRound size={18} aria-hidden="true"/><div><span>Purchasing account</span><strong>{purchaserName}</strong></div></div>}
            <section className="badminton-cart-order" aria-label="Order details"><div className="badminton-cart-section-heading"><Users size={16} aria-hidden="true"/><h3>Your packages</h3><span>{quote.items.length} {quote.items.length === 1 ? 'package' : 'packages'}</span></div>
              <ol className="badminton-cart-review">{[...groups].map(([key, item]) => <li key={key}><span className="badminton-cart-avatar" aria-hidden="true">{item.studentName.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase()}</span><div><strong>{item.studentName}</strong>{!initialPackageId && <p className="badminton-cart-review-package">{item.packageName}</p>}<p>{item.quantity} {item.quantity === 1 ? 'package' : 'packages'} · {item.sessions * item.quantity} sessions</p><p className="badminton-cart-validity">Valid {formatBookingDate(item.startDate, { day: 'numeric', month: 'short', year: 'numeric' })} – {formatBookingDate(item.expiryDate, { day: 'numeric', month: 'short', year: 'numeric' })}</p></div><span className="badminton-cart-line-price">{item.total.toLocaleString()}<small>MMK</small></span></li>)}</ol>
            </section>
            {staff ? <section className="badminton-cart-payment" aria-label="Payment details"><div className="badminton-cart-section-heading"><CreditCard size={16} aria-hidden="true"/><h3>Payment details</h3></div><label>Payment method<select aria-label="Payment method" value={method} onChange={event => setMethod(event.target.value)}><option>Cash</option><option>Online Payment</option></select></label><PackagePaymentFields employeeName={employee} transactionId={reference} online={method === 'Online Payment'} disabled={busy} onEmployeeName={setEmployee} onTransactionId={setReference}/></section> : <p className="membership-simulation badminton-cart-notice"><Info size={16} aria-hidden="true"/>Payment is simulated. No money is charged.</p>}
          </> : <>
            {staff && (initialPurchaserId ? <div className="badminton-cart-account"><UserRound size={18} aria-hidden="true"/><div><span>Purchasing account</span><strong>{purchaserName}</strong></div></div> : <label className="badminton-cart-account-select">Purchasing account<select aria-label="Purchasing account" value={purchaserId} onChange={event => { setPurchaserId(event.target.value); setRows([attendeeRow(initialPackageId)]); changed(); }}><option value="">Choose member account</option>{accounts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>)}
            {peopleLoading && <p role="status" className="text-xs">Loading saved attendees…</p>}
            {!peopleLoading && purchaserId && <p className="text-xs">{people.length}/5 Attendees</p>}
            {rows.map((row, index) => {
              const offer = offers.find(value => value.id === row.packageId);
              return <section className="badminton-cart-attendee" key={row.key} aria-label={`Attendee ${index + 1}`}>
                <header><div className="badminton-cart-person-heading"><span aria-hidden="true">{String(index + 1).padStart(2,'0')}</span><h3>Attendee {index + 1}</h3></div>{rows.length > 1 && <button type="button" className="badminton-cart-remove" aria-label={`Remove attendee ${index + 1}`} onClick={() => { setRows(current => current.filter(value => value.key !== row.key)); changed(); }}><Trash2 size={15} aria-hidden="true"/>Remove</button>}</header>
                <div className="badminton-cart-attendee-fields"><label>Attendee<select aria-label={`Attendee ${index + 1}`} disabled={!purchaserId || peopleLoading} value={row.beneficiaryId} onChange={event => editRow(row.key, { beneficiaryId: event.target.value, name: '', relationship: '', editing: false })}>{row.beneficiaryId === 'choose' && <option value="choose" disabled>Choose attendee</option>}<option value="">{staff ? 'Account owner' : 'Myself'} — {purchaserName}</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}{person.relationship ? ` · ${person.relationship}` : ''}</option>)}{people.length + rows.filter(value => value.beneficiaryId === 'new' && value.key !== row.key).length < 5 && <option value="new">Add New Attendee</option>}</select></label><label className="badminton-cart-quantity">Packages<input aria-label={`Package quantity ${index + 1}`} type="number" min={1} max={30} step={1} inputMode="numeric" value={row.quantity || ''} onChange={event => editRow(row.key, { quantity: Number(event.target.value) })}/></label></div>
                {(row.beneficiaryId === 'new' || row.editing) && <><label>Full name<input aria-label={`Full name ${index + 1}`} required minLength={2} maxLength={120} autoComplete="off" placeholder="Enter the attendee’s full name" value={row.name} onChange={event => editRow(row.key, { name: event.target.value })}/></label><label>Relationship<select required aria-label={`Relationship ${index + 1}`} value={row.relationship} onChange={event => editRow(row.key, { relationship: event.target.value })}><option value="">Choose relationship</option>{relationships.map(value => <option key={value}>{value}</option>)}</select></label></>}
                {row.beneficiaryId && !['new', 'choose'].includes(row.beneficiaryId) && !row.editing && <button className="badminton-cart-edit-name" onClick={() => editRow(row.key, { editing: true, name: people.find(person => person.id === row.beneficiaryId)?.name || '', relationship: people.find(person => person.id === row.beneficiaryId)?.relationship || '' })}>Edit name</button>}
                {!initialPackageId && <label>Package<select aria-label={`Package ${index + 1}`} value={row.packageId} onChange={event => editRow(row.key, { packageId: event.target.value })}><option value="">Choose package</option>{offers.map(offer => <option key={offer.id} value={offer.id}>{offer.title} · {offer.price.toLocaleString()} MMK</option>)}</select></label>}
                {!initialPackageId && offer && <div className="badminton-cart-package-facts"><span>{offer.sessions} sessions per package</span><strong>{offer.price.toLocaleString()} MMK <small>each</small></strong></div>}
              </section>;
            })}
            <button className="badminton-cart-add-person" aria-label="Add another person" disabled={!purchaserId || peopleLoading || count >= 30} onClick={() => { setRows(current => [...current, attendeeRow(initialPackageId || current[0].packageId, 'choose')]); changed(); }}><span aria-hidden="true"><Plus size={17}/></span><span>Add another person<small>{initialPackageId ? 'Same package, separate session balance' : 'Choose their own package and quantity'}</small></span><ArrowRight size={16} aria-hidden="true"/></button>
            {count > 30 && <p role="alert" className="membership-error">An order can contain up to 30 packages. Reduce the quantity to continue.</p>}
          </>}
        </fieldset>
      </>}
      {error && <p role="alert" className="membership-error">{error}{!offers.length && <button className="ml-2 underline" onClick={() => setRetry(value => value + 1)}>Retry</button>}</p>}
    </div>
  </DeskDialog>;
}
