import { BadmintonCart } from './BadmintonCart';
import { PackagePaymentFields } from './PackagePaymentFields';
import { useAuth } from '../../context/AuthContext';
import { money, OpsModal } from "../operations/OperationsPrimitives";
import { categoryLabel } from "../BadmintonCategoryField";
import { bookingClock } from "../../utils/bookingTime";
import { AnimatePresence } from "framer-motion";
import { Select } from "../Select";
import { useState, useEffect, useCallback, useRef } from "react";
import { Plus, Check, Search, ArrowRight, UserPlus, PackagePlus, RotateCcw } from "lucide-react";
import { Button, Card, Empty, Stat } from "../UI";
import { get, post } from "../../api";

export function findStudentEnrollment(enrollments: { studentId: string }[], id: string) {
  return enrollments.find(enrollment => enrollment.studentId === id) || null;
}

export function BadmintonCheckIn({ notify, activationOnly = false }: { notify: (s: string) => void; activationOnly?: boolean }) {
  const { user } = useAuth();
  const [cart,setCart]=useState(false);
  const [employeeName, setEmployeeName] = useState(user?.name || ''), [transactionId, setTransactionId] = useState('');
  useEffect(() => { if (user?.name) setEmployeeName(user.name); }, [user?.id, user?.name]);
  const actionLock = useRef(false), checkInKey = useRef('');
  const today = bookingClock().date;
  const [statusFilter, setStatusFilter] = useState('all');
  const [memberQuery, setMemberQuery] = useState('');
  const [discountPercent, setDiscountPercent] = useState('0');

  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [visitsError, setVisitsError] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [packages, setPackages] = useState<any[]>([]);

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [purchase, setPurchase] = useState(activationOnly);
  const [renew, setRenew] = useState(false);
  const [packageId, setPackageId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [purchaseStudentId, setPurchaseStudentId] = useState('');
  const [memberAccounts, setMemberAccounts] = useState<any[]>([]);
  const [actionError, setActionError] = useState('');
  const [customerType, setCustomerType] = useState<'member' | 'walkin'>('member');
  const [walkIn, setWalkIn] = useState({ name: '', phone: '' });

  const notifyRef = useRef(notify);
  useEffect(() => { notifyRef.current = notify; }, [notify]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [e, p] = await Promise.all([
        activationOnly ? Promise.resolve([]) : get<any[]>('/badminton/enrollments'),
        get<any[]>('/packages/badminton')
      ]);
      setEnrollments(e);
      setPackages(p);
      setSelected((previous: any) => previous ? e.find(x => x.id === previous.id) || null : null);
    } catch (e: any) {
      notifyRef.current(e.message || 'Could not load package members.')
    } finally {
      setLoading(false)
    }
  }, [activationOnly]);

  useEffect(() => {
    void load()
  }, [load]);

  useEffect(() => {
    if (purchase)
      get<any[]>('/badminton/member-accounts')
        .then(setMemberAccounts)
        .catch((e: any) => setActionError(e.message || 'Could not load member accounts.'))
  }, [purchase]);

  const isActive = (x: any) => x.status === 'active' && x.expiryDate >= today && x.sessionsRemaining > 0;
  const filtered = enrollments.filter(x =>
    (statusFilter === 'all' || (statusFilter === 'active' ? isActive(x) : !isActive(x))) &&
    [x.studentName, x.phone, x.packageName, x.categoryCode].some(v => String(v || '').toLowerCase().includes(query.trim().toLowerCase()))
  );
  const matchingMembers = memberAccounts.filter(m =>
    [m.name, m.phone, m.email].some(v => String(v || '').toLowerCase().includes(memberQuery.trim().toLowerCase()))
  );
  const salePackage = packages.find(p => p.id === packageId);
  const percent = Number(discountPercent);
  const validDiscount = discountPercent.trim() !== '' && Number.isFinite(percent) && percent >= 0 && percent <= 100;
  const discountAmount = validDiscount ? Math.round((salePackage?.price || 0) * percent / 100) : 0;
  const finalAmount = (salePackage?.price || 0) - discountAmount;

  const paymentReady = employeeName.trim().length >= 2 && (paymentMethod !== 'Online Payment' || transactionId.trim().length >= 3);
  const paymentFields = <PackagePaymentFields employeeName={employeeName} transactionId={transactionId} online={paymentMethod === 'Online Payment'} disabled={busy} onEmployeeName={setEmployeeName} onTransactionId={setTransactionId}/>;
  const selectedStudent = memberAccounts.find((m: any) => m.id === purchaseStudentId);

  const current = selected;
  useEffect(() => {
    setVisits([]); setVisitsError('');
    if (!selected?.id) return;
    let active = true;
    get<any[]>(`/badminton/enrollments/${selected.id}/check-ins`).then(rows => { if (active) setVisits(rows); }).catch(e => { if (active) setVisitsError(e.message); });
    return () => { active = false; };
  }, [selected?.id, selected?.lastCheckIn]);


  const buy = async () => {
    if (actionLock.current || !paymentReady) return;
    setActionError('');
    if (!validDiscount) { setActionError('Enter a discount from 0 to 100%.'); return }
    const member = selectedStudent;
    if (customerType === 'member' && !member) {
      setActionError('Select an existing member account.');
      return }
    if (
      customerType === 'walkin' &&
      (walkIn.name.trim().length < 2 || walkIn.phone.trim().length < 5)
    ) {
      setActionError('Enter the walk-in customer’s name and phone number.');
      return }
    if (!packageId) {
      setActionError('Please select an active badminton package.');
      return }
    actionLock.current = true; setBusy(true);
    try {
      const created = await post<any>('/badminton/enrollments', {
        ...(customerType === 'member'
          ? { userId: member.id }
          : { walkIn: { name: walkIn.name.trim(), phone: walkIn.phone.trim() } }),
        packageId,
        paymentMethod, employeeName: employeeName.trim(), transactionId: paymentMethod === 'Online Payment' ? transactionId.trim() : undefined,
        discountPercent: percent
      });
      notify(`${created.studentName} package activated.`);
      setPurchase(activationOnly);
      setDiscountPercent('0');
      setPaymentMethod('Cash'); setTransactionId('');
      setMemberQuery('');
      setPurchaseStudentId('');
      setWalkIn({ name: '', phone: '' });
      setPackageId('');
      await load();
      setSelected(created)
    } catch (e: any) {
      const message = e?.message || 'Could not activate package.';
      setActionError(message);
      notify(message)
    } finally {
      actionLock.current = false; setBusy(false)
    }
  };

  const doRenew = async () => {
    if (actionLock.current || !paymentReady) return;
    setActionError('');
    if (!validDiscount) { setActionError('Enter a discount from 0 to 100%.'); return }
    if (!current) {
      setActionError('Select a package holder first.');
      return }
    if (!packageId) {
      setActionError('Please select an active badminton package.');
      return }
    actionLock.current = true; setBusy(true);
    try {
      const updated = await post<any>(`/badminton/enrollments/${current.id}/renew`, {
        packageId,
        startDate: today,
        paymentMethod, employeeName: employeeName.trim(), transactionId: paymentMethod === 'Online Payment' ? transactionId.trim() : undefined,
        discountPercent: percent
      });
      notify(`${current.studentName} package renewed.`);
      setRenew(false);
      await load();
      setSelected(updated)
    } catch (e: any) {
      const message = e?.message || 'Could not renew package.';
      setActionError(message);
      notify(message)
    } finally {
      actionLock.current = false; setBusy(false)
    }
  };

  const checkIn = async () => {
    if (!current || actionLock.current) return;
    checkInKey.current ||= crypto.randomUUID();
    actionLock.current = true; setBusy(true);
    try {
      const r = await post<any>('/badminton/check-ins', { enrollmentId: current.id, requestKey: checkInKey.current });
      checkInKey.current = '';
      notify(
        r.warning
          ? `${current.studentName} checked in. Only ${r.enrollment.sessionsRemaining} sessions remain.`
          : `${current.studentName} · ${categoryLabel(r.categoryCode)} · ${r.enrollment.packageName}: ${r.enrollment.sessionsRemaining} sessions left.`
      );
      await load();
      setSelected(r.enrollment)
    } catch (e: any) {
      notify(e.message || 'Check-in denied.')
    } finally {
      actionLock.current = false; setBusy(false)
    }
  };

  const expired = current && (current.status === 'expired' || current.expiryDate < today);
  const low = current && !expired && Number(current.sessionsRemaining) <= 2;

  const saleForm = <>
        <div className="grid gap-4">
          {purchase &&
            <>
              <div className="grid grid-cols-2 rounded-xl bg-zawana-950/5 p-1">
                <button
                  className={`rounded-lg px-3 py-2 text-sm font-bold ${customerType === 'member' ? 'bg-white shadow' : ''}`}
                  onClick={() => setCustomerType('member')}
                >Member account</button>
                <button
                  className={`rounded-lg px-3 py-2 text-sm font-bold ${customerType === 'walkin' ? 'bg-white shadow' : ''}`}
                  onClick={() => setCustomerType('walkin')}
                >Walk-in</button>
              </div>
              {customerType === 'member' ?
                <div className="space-y-3">
                <input aria-label="Search member accounts" placeholder="Search member name, phone or email" className="w-full rounded-xl border p-3" value={memberQuery} onChange={e => setMemberQuery(e.target.value)} />
                <Select
                  aria-label="Member account"
                  className="rounded-xl border p-3"
                  value={purchaseStudentId}
                  onChange={e => {
                    setPurchaseStudentId(e.target.value);
                    setActionError('')
                  }}
                >
                  <option value="">Select member account</option>
                  {memberAccounts.filter(m => matchingMembers.includes(m) || m.id === purchaseStudentId).map((m: any) =>
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.phone || m.email}
                    </option>
                  )}
                </Select>
                {!matchingMembers.length && <p className="text-sm text-zawana-500">No members match your search.</p>}
                </div> :
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold">Customer name<input
                      className="mt-1 w-full"
                      value={walkIn.name}
                      onChange={e => setWalkIn({ ...walkIn, name: e.target.value })}
                      placeholder="Name"
                    />
                  </label>
                  <label className="text-xs font-bold">Phone<input
                      className="mt-1 w-full"
                      value={walkIn.phone}
                      onChange={e => setWalkIn({ ...walkIn, phone: e.target.value })}
                      placeholder="09…"
                      inputMode="tel"
                    />
                  </label>
                </div>}
            </>}
          <Select
            className="rounded-xl border p-3"
            aria-label="Badminton package"
            value={packageId}
            onChange={e => {
              setPackageId(e.target.value);
              setActionError('')
            }}
          >
            <option value="">Select active package</option>
            {packages
              .filter(p => p.status === 'active' && p.category?.active && p.category?.code)
              .map(p =>
                <option key={p.id} value={p.id}>
                  {p.category?.name || 'Category needs review'} · {p.title} · {p.sessions} sessions · {p.validity} {p.validityUnit==='MONTHS'?'months':'days'} · {money(p.price)}
                </option>
              )}
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-bold">Payment method
              <Select className="mt-1 w-full rounded-xl border p-3" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                <option value="Cash">Cash</option><option value="Online Payment">Online Payment</option>
              </Select>
            </label>
            <label className="text-sm font-bold">Discount (%)
              <input type="number" min="0" max="100" step="0.01" className="mt-1 w-full rounded-xl border p-3" value={discountPercent} onChange={e => setDiscountPercent(e.target.value)} aria-invalid={!validDiscount} />
            </label>
          </div>
          {paymentFields}
          {!validDiscount && <p role="alert" className="text-sm text-red-700">Enter a discount from 0 to 100%.</p>}
          <div className="space-y-2 rounded-xl border bg-zawana-950/[.02] p-3 text-sm">
            <div className="flex justify-between"><span>Package price</span><b>{money(salePackage?.price || 0)}</b></div>
            <div className="flex justify-between"><span>Discount {validDiscount ? `(${percent}%)` : ''}</span><span>−{money(discountAmount)}</span></div>
            <div className="flex justify-between border-t pt-2"><b>Total due · {paymentMethod}</b><b>{money(finalAmount)}</b></div>
            <p className="text-xs text-zawana-500">Confirm payment has been received before activating. Activation and the finance transaction are recorded immediately.</p>
          </div>
          {purchase && customerType === 'member' && !memberAccounts.length &&
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <b>No member accounts found.</b> You can still activate a walk-in package.</p>}
          {!packages.filter(p => p.status === 'active' && p.category?.active && p.category?.code).length &&
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <b>No active packages.</b> Create or activate a badminton package in Admin Package Management.</p>}
          {actionError &&
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
              <b>Activation failed:</b> {actionError}
            </div>}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          {!activationOnly && <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setPurchase(false);
              setRenew(false);
              setActionError('')
            }}
          >Cancel</Button>}
          <Button
            disabled={
              busy || !paymentReady ||
              !packageId ||
              !validDiscount ||
              (purchase && customerType === 'member' && !selectedStudent) ||
              (purchase &&
                customerType === 'walkin' &&
                (walkIn.name.trim().length < 2 || walkIn.phone.trim().length < 5)) ||
              (!purchase && !current)
            }
            onClick={purchase ? buy : doRenew}
          >
            {busy
              ?(purchase
                ? 'Activating…'
                : 'Renewing…'):(purchase
                ? 'Activate package'
                : 'Renew package')}
          </Button>
        </div>
  </>;

  if (activationOnly) return <div className="mx-auto max-w-6xl">{cart&&<BadmintonCart initialPackageId={packageId||undefined} initialPurchaserId={customerType==='member'?purchaseStudentId||undefined:undefined} onClose={()=>setCart(false)} onPurchased={()=>{setCart(false);notify('Packages activated for their beneficiaries.');void load();}}/>}
    <div className="mb-7 max-w-xl">
      <p className="text-xs font-semibold uppercase tracking-[.18em] text-zawana-500">Package activation</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zawana-950">A fresh start, in a few steps.</h2>
      <p className="mt-2 text-sm leading-relaxed text-zawana-500">Choose your customer and package. Confirm payment to activate.</p>
    </div>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <Card className="p-5 sm:p-7">
          <div className="mb-5 flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full border border-zawana-border text-xs font-semibold text-zawana-500">1</span><h3 className="text-base font-semibold">Customer</h3></div><button className="badminton-cart-entry" aria-label="Multiple people or packages" onClick={()=>setCart(true)}><span className="badminton-cart-entry-icon" aria-hidden="true"><UserPlus size={19}/></span><span><strong>Multiple people or packages</strong><small>Separate balances. One checkout.</small></span><ArrowRight size={17} aria-hidden="true"/></button>
          <div className="mb-5 inline-flex rounded-xl bg-zawana-950/[.04] p-1" role="group" aria-label="Customer type">
            {(['member', 'walkin'] as const).map(type => <button key={type} disabled={busy} aria-pressed={customerType === type} onClick={() => { setCustomerType(type); setActionError('') }} className={`min-h-10 rounded-lg px-5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zawana-gold ${customerType === type ? 'bg-white font-semibold text-zawana-950 shadow-sm' : 'text-zawana-500 hover:text-zawana-950'}`}>{type === 'member' ? 'Member account' : 'Walk-in'}</button>)}
          </div>
          {customerType === 'member' ? <div>
            {selectedStudent ? <div className="flex items-center gap-3 rounded-xl border border-zawana-gold/40 bg-zawana-gold/5 p-4">
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-zawana-950 text-sm font-semibold text-white">{selectedStudent.name?.slice(0, 1)}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{selectedStudent.name}</p><p className="truncate text-xs text-zawana-500">{selectedStudent.phone || selectedStudent.email}</p></div>
              <button disabled={busy} onClick={() => { setPurchaseStudentId(''); setMemberQuery('') }} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-zawana-500 hover:text-zawana-950 focus-visible:ring-2 focus-visible:ring-zawana-gold">Change</button>
            </div> : <>
              <div className="flex items-center gap-3 rounded-xl border border-zawana-border bg-zawana-950/[.015] px-4 focus-within:border-zawana-gold focus-within:ring-1 focus-within:ring-zawana-gold">
                <Search size={17} className="shrink-0 text-zawana-500" aria-hidden="true" />
                <input disabled={busy} aria-label="Search member accounts" placeholder="Search name, phone or email" className="min-w-0 flex-1 !border-0 !bg-transparent !px-0 !py-3.5 text-sm !shadow-none !outline-none !ring-0" value={memberQuery} onChange={e => setMemberQuery(e.target.value)} />
              </div>
              <div className="mt-2 max-h-56 overflow-y-auto" role="group" aria-label="Matching members">
                {matchingMembers.slice(0, 20).map(m => <button key={m.id} disabled={busy} aria-label={`Select ${m.name}`} onClick={() => { setPurchaseStudentId(m.id); setActionError('') }} className="flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-zawana-950/[.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zawana-gold">
                  <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-zawana-950/5 text-xs font-semibold text-zawana-500">{m.name?.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{m.name}</span><span className="block truncate text-xs text-zawana-500">{m.phone || m.email}</span></span><Plus size={15} className="text-zawana-500" aria-hidden="true" />
                </button>)}
                {!matchingMembers.length && <p className="px-3 py-6 text-center text-sm text-zawana-500">No members found. Try another name or choose Walk-in.</p>}
                {matchingMembers.length > 20 && <p className="px-3 py-2 text-xs text-zawana-500">Search to narrow down {matchingMembers.length} members.</p>}
              </div>
            </>}
          </div> : <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-zawana-500">Customer name<input disabled={busy} autoComplete="name" className="mt-2 w-full rounded-xl border p-3 text-sm text-zawana-950" value={walkIn.name} onChange={e => setWalkIn({ ...walkIn, name: e.target.value })} placeholder="Full name" /></label>
            <label className="text-xs font-medium text-zawana-500">Phone<input disabled={busy} autoComplete="tel" inputMode="tel" className="mt-2 w-full rounded-xl border p-3 text-sm text-zawana-950" value={walkIn.phone} onChange={e => setWalkIn({ ...walkIn, phone: e.target.value })} placeholder="09…" /></label>
          </div>}
        </Card>
        <Card className="p-5 sm:p-7">
          <div className="mb-5 flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full border border-zawana-border text-xs font-semibold text-zawana-500">2</span><h3 className="text-base font-semibold">Choose a package</h3></div>
          <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Badminton package">
            {packages.filter(p => p.status === 'active' && p.category?.active && p.category?.code).map(p => <button key={p.id} disabled={busy} aria-pressed={packageId === p.id} aria-label={`Select ${p.title}`} onClick={() => { setPackageId(p.id); setActionError('') }} className={`relative min-w-0 rounded-2xl border p-5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zawana-gold ${packageId === p.id ? 'border-zawana-950 bg-zawana-950/[.025] ring-1 ring-zawana-950' : 'border-zawana-border hover:border-zawana-500/50'}`}>
              <span className="flex items-start justify-between gap-3"><span className="text-sm font-semibold">{p.title}</span><span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${packageId === p.id ? 'border-zawana-950 bg-zawana-950 text-white' : 'border-zawana-border'}`}>{packageId === p.id && <Check size={12} />}</span></span>
              <span className="mt-2 block text-xs text-zawana-500">{p.category?.name || 'Category needs review'} · {p.sessions} sessions <span className="mx-1">·</span> {p.validity} {p.validityUnit==='MONTHS'?'months':'days'}</span>
              <span className="mt-5 block text-lg font-semibold tracking-tight">{money(p.price)}</span>
            </button>)}
          </div>
          {!packages.some(p => p.status === 'active' && p.category?.active && p.category?.code) && <p className="py-6 text-center text-sm text-zawana-500">{loading ? 'Loading packages…' : 'No active packages available.'}</p>}
        </Card>
      </div>
      <Card className="overflow-hidden lg:sticky lg:top-6">
        <div className="border-b border-zawana-border p-5 sm:p-6"><p className="text-xs font-medium uppercase tracking-[.14em] text-zawana-500">Payment summary</p><h3 className="mt-3 text-lg font-semibold">{salePackage?.title || 'Select a package'}</h3><p className="mt-1 truncate text-xs text-zawana-500">{customerType === 'member' ? selectedStudent?.name || 'Select a customer to continue' : walkIn.name || 'Walk-in customer'}</p></div>
        <div className="space-y-6 p-5 sm:p-6">
          <fieldset disabled={busy}><legend className="mb-2 text-xs font-medium text-zawana-500">Payment method</legend><div className="grid grid-cols-2 gap-2">{['Cash', 'Online Payment'].map(method => <button key={method} type="button" aria-pressed={paymentMethod === method} onClick={() => setPaymentMethod(method)} className={`min-h-11 rounded-xl border text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-zawana-gold ${paymentMethod === method ? 'border-zawana-950 bg-zawana-950 text-white' : 'border-zawana-border text-zawana-500 hover:border-zawana-500'}`}>{method === 'Cash' ? 'Cash' : 'Online Payment'}</button>)}</div></fieldset>
          <label className="block text-xs font-medium text-zawana-500">Discount (%)<div className="relative mt-2"><input disabled={busy} type="number" min="0" max="100" step="0.01" className="w-full rounded-xl border !pr-10 text-sm text-zawana-950" value={discountPercent} onChange={e => setDiscountPercent(e.target.value)} aria-invalid={!validDiscount} aria-describedby={!validDiscount ? 'activation-discount-error' : undefined} /><span aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-zawana-500">%</span></div></label>
          {paymentFields}
          {!validDiscount && <p id="activation-discount-error" role="alert" className="text-xs text-red-700">Enter a discount from 0 to 100%.</p>}
          <dl className="space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-zawana-500">Package price</dt><dd>{money(salePackage?.price || 0)}</dd></div><div className="flex justify-between gap-3"><dt className="text-zawana-500">Discount{validDiscount && percent > 0 ? ` (${percent}%)` : ''}</dt><dd className={discountAmount > 0 ? 'text-zawana-blue-muted' : ''}>−{money(discountAmount)}</dd></div></dl>
          <div className="border-t border-zawana-border pt-5"><p className="text-xs text-zawana-500">Total due · {paymentMethod}</p><p aria-live="polite" className="mt-1 text-3xl font-semibold tracking-tight">{money(finalAmount)}</p></div>
          {actionError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{actionError}</p>}
          <div><Button className="w-full" loading={busy} disabled={busy || !paymentReady || !packageId || !validDiscount || (customerType === 'member' ? !selectedStudent : walkIn.name.trim().length < 2 || walkIn.phone.trim().length < 5)} onClick={buy}>{busy ? 'Activating…' : 'Activate package'}{!busy && <ArrowRight size={16} aria-hidden="true" />}</Button><p className="mt-3 text-center text-xs leading-relaxed text-zawana-500">Activate after receiving payment.<br />Package access starts immediately.</p></div>
        </div>
      </Card>
    </div>
  </div>;

  return <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-3">
      <Stat
        label="Active package holders"
        value={
          enrollments.filter(
            x => x.status === 'active' && x.expiryDate >= today && x.sessionsRemaining > 0
          ).length
        }
      />
      <Stat
        label="Low sessions"
        value={
          enrollments.filter(
            x => x.status === 'active' && x.expiryDate >= today && x.sessionsRemaining <= 2
          ).length
        }
        sub="2 or fewer remaining"
      />
      <Stat
        label="Expired / exhausted"
        value={
          enrollments.filter(
            x => x.status !== 'active' || x.expiryDate < today || x.sessionsRemaining <= 0
          ).length
        }
      />
    </div>

    <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Package members</p>
            <h2 className="mt-1 text-xl font-black">Check-in desk</h2>
          </div>
          <Button
            className="px-3 py-2"
            onClick={() => {
              setActionError('');
              setPurchase(true);
              setPurchaseStudentId('');
              setWalkIn({ name: '', phone: '' });
              setCustomerType('member');
              setPackageId(packages.find((p: any) => p.status === 'active' && p.category?.active && p.category?.code)?.id || '');
              setPaymentMethod('Cash'); setTransactionId('');
              setDiscountPercent('0');
              setMemberQuery('')
            }}
          >
            <PackagePlus size={15} /> Activate package</Button>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border px-3 py-2">
          <Search size={16} className="text-zawana-500" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="Search package holders"
            placeholder="Search name, phone or package"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        <Select aria-label="Package status" className="mt-3 w-full rounded-xl border p-3" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">All packages</option>
          <option value="active">Active packages</option>
          <option value="blocked">Expired / exhausted / inactive</option>
        </Select>
        <div className="mt-4 space-y-2">
          {loading ?
            <p className="p-5 text-sm text-zawana-500">Loading...</p> :
            filtered.map(x =>
              <button
                key={x.id}
                onClick={() => setSelected(x)}
                className={`w-full rounded-2xl border p-4 text-left ${current?.id === x.id ? 'border-zawana-gold bg-zawana-gold/10' : 'border-zawana-950/8'}`}
              >
                <div className="flex items-center justify-between">
                  <b>{x.studentName}</b>
                  <span
                    className={`rounded-full px-2 py-1 text-[9px] font-black uppercase ${x.status === 'active' && x.expiryDate >= today && x.sessionsRemaining > 0 ? 'bg-zawana-blue-tint text-zawana-blue-muted' : 'bg-red-100 text-red-700'}`}
                  >
                    {!x.categoryCode ? 'REVIEW' : x.expiryDate < today ? 'EXPIRED' : x.sessionsRemaining <= 0 ? 'EXHAUSTED' : x.startDate > today ? 'PENDING' : x.status.toUpperCase()}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zawana-500">
                  {x.phone} · {x.packageName} · {categoryLabel(x.categoryCode)}
                </p>
                <div className="mt-3 flex justify-between text-xs">
                  <span>
                    {x.sessionsRemaining}/{x.sessionsTotal} sessions</span>
                  <span>{x.startDate} – {x.expiryDate}</span>
                </div>
              </button>
          )}
          {!filtered.length &&
            <Empty
              title="No package holder"
              body="Sell a package to a student or search another name."
            />}
        </div>
      </Card>

      <div className="space-y-6">
        {!current ?
          <Card className="grid min-h-[360px] place-items-center p-8 text-center">
            <div>
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-zawana-gold/15">
                <UserPlus size={26} />
              </div>
              <h2 className="mt-4 text-2xl font-black">Select a package holder</h2>
              <p className="mt-2 max-w-md text-sm text-zawana-500">Check eligibility before allowing the student onto the court or into a package session.</p>
            </div>
          </Card> :
          <>
            <Card
              className={`overflow-hidden p-0 ${expired || Number(current.sessionsRemaining) <= 0 ? 'border-2 border-red-500' : ''}`}
            >
              <div
                className={`p-6 text-white ${expired || Number(current.sessionsRemaining) <= 0 ? 'bg-red-600' : 'bg-zawana-950'}`}
              >
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-widest text-white/60">Selected student</p>
                    <h2 className="mt-1 text-3xl font-black">{current.studentName}</h2>
                    <p className="mt-1 text-sm text-white/60">
                      {current.phone} · {current.packageName} · {categoryLabel(current.categoryCode)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setActionError('');
                        setRenew(true);
                        setDiscountPercent('0');
                        setPaymentMethod('Cash'); setTransactionId('');
                        setPackageId(current.packageId)
                      }}
                    >
                      <RotateCcw size={15} /> Renew</Button>
                    <Button
                      disabled={busy || !current.categoryCode}
                      onClick={checkIn}
                    >
                      <Check size={16} /> Check in</Button>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 p-6 md:grid-cols-4">
                <div className="rounded-2xl bg-zawana-950/4 p-4">
                  <p className="text-xs text-zawana-500">Sessions remaining</p>
                  <b className="mt-1 block text-2xl">
                    {current.sessionsRemaining}
                    <span className="text-sm font-normal"> / {current.sessionsTotal}</span>
                  </b>
                </div>
                <div className="rounded-2xl bg-zawana-950/4 p-4">
                  <p className="text-xs text-zawana-500">Valid until</p>
                  <b className="mt-1 block">{current.expiryDate}</b>
                </div>
                <div className="rounded-2xl bg-zawana-950/4 p-4">
                  <p className="text-xs text-zawana-500">Started</p>
                  <b className="mt-1 block">{current.startDate}</b>
                </div>
                <div
                  className={`rounded-2xl p-4 ${expired || Number(current.sessionsRemaining) <= 0 ? 'bg-red-50 text-red-700' : low ? 'bg-amber-50 text-amber-700' : 'bg-zawana-blue-soft text-zawana-blue-muted'}`}
                >
                  <p className="text-xs opacity-70">Access status</p>
                  <b className="mt-1 block">
                    {expired
                      ? 'EXPIRED'
                      : Number(current.sessionsRemaining) <= 0
                        ? 'NO SESSIONS'
                        : low
                          ? 'LOW SESSIONS'
                          : 'READY TO CHECK IN'}
                  </b>
                </div>
              </div>

              {(expired || Number(current.sessionsRemaining) <= 0) &&
                <div className="mx-6 mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <b>Selected package unavailable.</b> {expired
                    ? 'This package has expired.'
                    : 'This package has no sessions remaining.'} Check-in will use another eligible package in the same category if available.</div>}

              {low && !expired && Number(current.sessionsRemaining) > 0 &&
                <div className="mx-6 mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  <b>Low-session warning.</b> Only {current.sessionsRemaining} session{Number(current.sessionsRemaining) === 1 ? '' : 's'} remain. Consider renewing after this visit.</div>}
              <section className="border-t border-zawana-border p-5 sm:p-6" aria-label="Package attendance history"><h3 className="text-sm font-semibold">Session history</h3><p className="mt-1 text-xs text-zawana-500">{categoryLabel(current.categoryCode)} · {current.packageName}</p>{visitsError ? <p role="alert" className="mt-3 text-xs text-red-700">{visitsError}</p> : !visits.length ? <p className="mt-4 text-xs text-zawana-500">No recorded visits for this package.</p> : <ol className="mt-3 divide-y divide-zawana-border">{visits.map(v => <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"><span>{v.date} · {v.time}<span className="mt-1 block text-zawana-500">{v.source || 'Legacy'} · {categoryLabel(v.categoryCode)}</span></span><span>{v.sessionsUsed} session{v.sessionsUsed === 1 ? '' : 's'} · {v.status}</span></li>)}</ol>}</section>
            </Card>
          </>}
      </div>
    </div>

    <AnimatePresence>{(purchase || renew) &&
      <OpsModal
        title={purchase ? 'Activate badminton package' : 'Renew badminton package'}
        subtitle={
          purchase
            ? 'Start package access for an online or walk-in member.'
            : 'Add a new package term. Existing packages keep their balances and expiry dates.'
        }
        onClose={() => {
          if (!busy) {
            setPurchase(false);
            setRenew(false);
            setActionError('')
          }
        }}
      >
        {saleForm}
      </OpsModal>}</AnimatePresence>
  </div>;
}
