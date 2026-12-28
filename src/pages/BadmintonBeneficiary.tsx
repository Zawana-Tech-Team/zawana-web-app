import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronDown, CreditCard, History, Layers3, Package as PackageIcon, QrCode, Ticket } from 'lucide-react';
import { formatBookingDate } from '../utils/bookingDates';
import '../components/badminton/saved-attendees.css';
import type { PackagePurchaser } from '../types/badminton';
import { BadmintonPackageRenewal } from '../components/badminton/BadmintonPackageRenewal';
import { BadmintonCart } from '../components/badminton/BadmintonCart';
import { HistoryPagination } from '../components/member-booking/HistoryPagination';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Page } from '../components/UI';
import { bookingClock } from '../utils/bookingTime';
import { categoryLabel } from '../components/BadmintonCategoryField';
import '../components/badminton/badminton-cart.css';
import './membership.css';

type Package = { purchasedBy: PackagePurchaser | null; categoryCode: string | null; renewal: { id: string } | null; id: string; packageName: string; sessionsRemaining: number; sessionsTotal: number; startDate: string; expiryDate: string; status: string; renewalOfId: string | null };
type Data = { relationship: string | null; removedAt: string | null; purchasers: PackagePurchaser[]; name: string; packages: Package[]; attendance: { id: string; enrollmentId: string; date: string; time: string; status: string; sessionsUsed: number }[]; payments: { resourceType: string | null; id: string; date: string; item: string; finalAmount: number; paymentMethod: string }[] };
export function BadmintonBeneficiary() {
 const { id } = useParams(), { user } = useAuth();
 const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0), [buying, setBuying] = useState(false), [notice, setNotice] = useState('');
 const [renewing, setRenewing] = useState<Package | null>(null), [categories, setCategories] = useState<{ code: string; name: string }[]>([]);
 const [packagePage, setPackagePage] = useState(1), [visitPage, setVisitPage] = useState(1), [paymentPage, setPaymentPage] = useState(1);
 const personId = id === 'self' ? user?.id : id;
 useEffect(() => {
  let live = true; setData(null); setError(''); setPackagePage(1); setVisitPage(1); setPaymentPage(1);
  if (personId) void Promise.all([get<Data>(`/badminton/beneficiaries/people/${encodeURIComponent(personId)}`), get<{ code: string; name: string }[]>('/packages/badminton/categories')]).then(([value, list]) => { if (live) { setData(value); setCategories(list); } }).catch(e => { if (live) setError(e.message); });
  return () => { live = false; };
 }, [personId, retry]);
 const today = bookingClock().date;
 const active = data?.packages.filter(row => row.status === 'active' && row.startDate <= today && row.expiryDate >= today && row.sessionsRemaining > 0) || [];
 const previous = data?.packages.filter(row => !active.some(current => current.id === row.id)) || [];
 const visits = data?.attendance.filter(row => ['present', 'late'].includes(row.status)) || [];
 const back = user?.role === 'member' ? '/membership' : user?.role === 'admin' ? '/admin/attendance' : '/badminton-fo/check-in?tab=manual';
 const category = (code: string | null) => categories.find(row => row.code === code)?.name || categoryLabel(code);
 const pager = (page: number, total: number, noun: string, onPage: (page: number) => void) => <HistoryPagination page={page} totalPages={Math.ceil(total / 10)} total={total} pageSize={10} noun={noun} label={`${noun} pagination`} onPage={onPage}/>;
 const day=(value:string)=>formatBookingDate(value,{day:'numeric',month:'short',year:'numeric'});
 const packageCard = (row: Package, current: boolean) => <article className="membership-active-card attendee-package-card" key={row.id}><header><div><p><Layers3 size={13} aria-hidden="true"/>{category(row.categoryCode)}</p><h3>{row.packageName}</h3></div><span className="membership-status" data-active={current}>{current&&<Check size={11} aria-hidden="true"/>}{current ? 'Active' : row.expiryDate < today ? 'Expired' : row.renewal ? 'Renewed' : row.sessionsRemaining <= 0 ? 'Exhausted' : row.startDate > today ? 'Scheduled' : row.status}</span></header>
  <div className="attendee-session-balance"><strong>{row.sessionsRemaining}<small> / {row.sessionsTotal}</small></strong><span>{current?'sessions remaining':'sessions recorded'}</span></div><div className="attendee-session-track" role="img" aria-label={`${row.sessionsRemaining} of ${row.sessionsTotal} sessions remaining`}><span style={{width:`${Math.max(0,Math.min(100,row.sessionsRemaining/Math.max(1,row.sessionsTotal)*100))}%`}}/></div>
  <dl className="attendee-package-dates"><div><dt>Activated</dt><dd>{day(row.startDate)}</dd></div><div><dt>Expires</dt><dd>{day(row.expiryDate)}</dd></div></dl><p className="attendee-package-payer">Purchased by <strong>{row.purchasedBy?.name || 'Not recorded'}</strong></p>
  {current && user?.role === 'member' && <Link className="attendee-qr-button" to={`/check-in?beneficiary=${encodeURIComponent(personId === user.id ? '' : personId || '')}`}><QrCode size={17} aria-hidden="true"/><span>Scan QR to check in · {category(row.categoryCode)}</span><ArrowUpRight size={15} aria-hidden="true"/></Link>}
  {!row.renewal && user?.role !== 'member' && <button className="attendee-renew-button" onClick={() => setRenewing(row)}>Renew package<ArrowUpRight size={15} aria-hidden="true"/></button>}
 </article>;
 return <Page title={data?.name || 'Attendee details'} eyebrow={data?.relationship || 'Badminton attendee'}><Link to={back} className="attendee-back-link"><ArrowLeft size={15} aria-hidden="true"/>Back</Link>
  {error ? <p role="alert">{error} <Button onClick={() => setRetry(value => value + 1)}>Retry</Button></p> : !data ? <p role="status">Loading attendee packages…</p> : <div className="beneficiary-page attendee-overview mt-6">
   {notice && <p role="status" className="membership-success">{notice}</p>}
   <div className="attendee-overview-summary"><div className="attendee-overview-person"><span className="attendee-avatar" aria-hidden="true">{data.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('')}</span><div><span className="attendee-eyebrow">PACKAGE OVERVIEW</span><strong>{data.relationship || 'Attendee'}</strong></div></div><div className="attendee-overview-stats"><div><PackageIcon size={18} aria-hidden="true"/><strong>{active.length}</strong><span>Active packages</span></div><div><Ticket size={18} aria-hidden="true"/><strong>{active.reduce((sum,row)=>sum+row.sessionsRemaining,0)}</strong><span>Sessions left</span></div><div><CalendarDays size={18} aria-hidden="true"/><strong>{visits.length}</strong><span>{visits.length === 1 ? 'session' : 'sessions'} attended</span></div></div></div>
   <section className="attendee-active-section"><div className="attendee-subheading"><h2>Active packages</h2>{!!active.length && user?.role === 'member' && !data.removedAt && <Button variant="secondary" onClick={() => setBuying(true)}>Purchase another package<ArrowUpRight size={14} aria-hidden="true"/></Button>}</div>
    {active.length ? <div className="membership-grid">{active.map(row => packageCard(row, true))}</div> : <div className="membership-empty"><span className="attendee-empty-illustration" aria-hidden="true"><PackageIcon size={30}/></span><h3>No active packages</h3><p>Choose a package for {data.name} to get started.</p>{user?.role === 'member' && !data.removedAt && <Button onClick={() => setBuying(true)}>Purchase a package</Button>}</div>}
   </section>
   {renewing && <BadmintonPackageRenewal enrollmentId={renewing.id} categoryCode={renewing.categoryCode} customer={data.name} onClose={() => setRenewing(null)} onRenewed={() => { setRenewing(null); setRetry(value => value + 1); }}/>}
   <details className="attendee-history-section"><summary><History size={18} aria-hidden="true"/><h2>Previous packages &amp; renewal history</h2><span>{previous.length}</span><ChevronDown size={16} aria-hidden="true"/></summary><div className="attendee-history-body">{previous.length ? <><div className="membership-grid">{previous.slice((packagePage - 1) * 10, packagePage * 10).map(row => packageCard(row, false))}</div>{pager(packagePage, previous.length, 'packages', setPackagePage)}</> : <p className="text-sm">No previous packages.</p>}</div></details>
   <details open className="attendee-history-section"><summary><CalendarDays size={18} aria-hidden="true"/><h2>Attendance history</h2><span>{data.attendance.length}</span><ChevronDown size={16} aria-hidden="true"/></summary><div className="attendee-history-body">{data.attendance.length ? <>{data.attendance.slice((visitPage - 1) * 10, visitPage * 10).map(row => <article className="beneficiary-record text-sm" key={row.id}><h3>{data.name}</h3><p>{row.date} · {row.time} · {row.status}</p><p>{data.packages.find(pkg => pkg.id === row.enrollmentId)?.packageName} · {row.sessionsUsed} sessions used</p></article>)}{pager(visitPage, data.attendance.length, 'visits', setVisitPage)}</> : <p>No attendance recorded.</p>}</div></details>
   <details className="attendee-history-section"><summary><CreditCard size={18} aria-hidden="true"/><h2>Payment history</h2><span>{data.payments.length}</span><ChevronDown size={16} aria-hidden="true"/></summary><div className="attendee-history-body">{data.payments.length ? <>{data.payments.slice((paymentPage - 1) * 10, paymentPage * 10).map(row => <article className="beneficiary-record text-sm" key={row.id}><p>{row.date} · {row.paymentMethod} · {row.resourceType === 'badminton_order' ? 'Order total: ' : ''}{row.finalAmount.toLocaleString()} MMK</p><p>{row.item}</p><p>Reference: {row.id}</p></article>)}{pager(paymentPage, data.payments.length, 'payments', setPaymentPage)}</> : <p>No payments recorded.</p>}</div></details>
   {buying && <BadmintonCart initialBeneficiaryId={personId === user?.id ? '' : personId} onClose={() => setBuying(false)} onPurchased={() => { setBuying(false); setNotice('Packages activated.'); setRetry(value => value + 1); }}/>}
  </div>}
 </Page>;
}
