import './saved-attendees.css';
import { Activity, ArrowRight, CalendarDays, ChevronDown, Clock3, CreditCard, GraduationCap, Package, RotateCw, TrendingUp, Users } from 'lucide-react';
import { SegmentedControl } from '../Interactions';
import { useEffect, useState } from 'react';
import { get } from '../../api';
import { Button } from '../UI';
import { HistoryPagination } from '../member-booking/HistoryPagination';
import { formatBookingDate } from '../../utils/bookingDates';
import { useLanguage } from '../../context/LanguageContext';

type PaymentItem = { enrollmentId: string; attendeeId: string; packageName: string; category: string; categoryCode: string | null; purchasedFor: string; relationship: string | null; amount: number | null };
type Payment = { amount: number; isOrderTotal: boolean; purchasedBy: string; paymentMethod: string; items: PaymentItem[] };
type Row = { id: string; title: string; kind: string; status: string; date: string; detail: string; payment?: Payment; package?: {
 category: string; purchasedBy: string; purchasedFor: string; relationship: string | null; purchasedAt: string; startDate: string; expiryDate: string;
 remaining: number; total: number; currentStatus: string; amount: number | null;
} };
type Result = { data: Row[]; categories: { code: string; name: string; activeCount: number; inactiveCount: number }[]; pagination: { page: number; totalPages: number; total: number; limit: number } };
const categoryIcons:Record<string,typeof Package>={FOUNDATION:GraduationCap,PATHWAY:TrendingUp,SOCIAL:Users};
const kinds = [{value:'all',label:'All Activities',icon:Activity},{value:'court',label:'Court Rental',icon:CalendarDays},{value:'private_course',label:'Private Course',icon:GraduationCap},{value:'packages',label:'Packages',icon:Package},{value:'purchased_for',label:'Purchased For',icon:Users}];
export function UserActivity({ userId }: { userId: string }) {
 const { locale } = useLanguage();
 const [kind, setKind] = useState('all'), [category, setCategory] = useState(''), [status, setStatus] = useState('all'), [page, setPage] = useState(1);
 const [data, setData] = useState<Result | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [retry, setRetry] = useState(0);
 const packages = kind === 'packages' || kind === 'purchased_for';
 useEffect(() => {
  let live = true; setLoading(true); setError('');
  const params = new URLSearchParams({ kind, category: packages ? category : '', status: packages ? status : 'all', page: String(page), limit: '10' });
  void get<Result>(`/users/${encodeURIComponent(userId)}/activity/history?${params}`).then(result => { if (live) setData(result); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
  return () => { live = false; };
 }, [userId, kind, category, status, page, packages, retry]);
 const eventDate = (value: string) => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Yangon', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
 const date = (value: string) => formatBookingDate(value, { day: 'numeric', month: 'short', year: 'numeric' }, locale);
 return <section className="users-activity users-activity--filtered" aria-label="Recent account activity">
  <header className="activity-section-heading"><div><span className="attendee-eyebrow">ACCOUNT TIMELINE</span><h3>Recent activity</h3></div>{data&&!loading&&<span className="activity-result-count">{data.pagination.total} {data.pagination.total===1?'activity':'activities'}</span>}</header>
  <SegmentedControl className="activity-kind-tabs" label="Activity" value={kind} onChange={value=>{setKind(value);setPage(1);}} options={kinds.map(({value,label,icon:Icon})=>({value,label:<><Icon size={15} aria-hidden="true"/><span>{label}</span></>}))}/>
  {packages&&<>
   <div className="admin-package-categories-heading"><span>Package categories</span><button type="button" aria-pressed={!category} onClick={()=>{setCategory('');setPage(1);}}>All Categories</button></div>
   {!!data?.categories.length&&<SegmentedControl className="admin-package-category-tabs" label="Package categories" value={category} onChange={value=>{setCategory(value);setPage(1);}} options={data.categories.map(row=>{const Icon=categoryIcons[row.code]||Package;return{value:row.code,label:<><span className="admin-category-icon" data-active={row.activeCount>0}><Icon size={19} aria-hidden="true"/></span><span className="admin-category-copy"><strong>{row.name}</strong><small aria-hidden="true">{row.activeCount>0?<><i data-active="true"/>{row.activeCount} active</>:<><i/>{row.inactiveCount>0?`${row.inactiveCount} inactive`:'No packages'}</>}</small></span>{row.activeCount>0&&row.inactiveCount>0&&<span className="admin-category-inactive-count" aria-hidden="true">{row.inactiveCount} inactive</span>}</>};})}/>}
   <div className="attendee-filters admin-package-filters"><label>Package activity<select aria-label="Package activity" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="all">All Statuses</option><option value="purchased">Purchased</option><option value="renewed">Renewed</option><option value="expired">Expired</option></select></label><span className="admin-package-color-key"><i data-active="true"/>Active<i/>Inactive</span></div>
  </>}

  {error ? <p role="alert" className="activity-feedback">{error} <Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Retry activity</Button></p> : loading ? <div role="status" className="activity-loading"><span/><span/><span/><p>Loading account activity…</p></div> : data && <>
   {!data.data.length ? <div className="activity-empty"><span aria-hidden="true"><Activity size={25}/></span><p>No activities match these filters.</p></div> : <ol className={`activity-timeline${packages?' admin-package-card-grid':''}`}>{data.data.map(row => {
    const Icon=row.status==='renewed'?RotateCw:row.status==='expired'?Clock3:row.package?Package:row.kind==='Payment'?CreditCard:row.kind==='Private Course'?GraduationCap:CalendarDays;
    return <li className={`user-activity-row${packages&&(row.package||row.payment)?` admin-package-card${row.payment?' admin-payment-card':''}`:''}`} data-active={row.package?row.package.currentStatus==='Active':undefined} key={row.id}><div className="activity-row-layout">
     <span className="activity-event-icon" data-status={row.status} aria-hidden="true"><Icon size={18}/></span>
     <div className="activity-row-content"><header><div><p className="users-activity-type">{row.kind} · {eventDate(row.date)}</p><h4>{row.title}</h4></div>{packages&&row.package&&<span className="admin-package-current-state" data-active={row.package.currentStatus==='Active'}>{row.package.currentStatus==='Active'?'Active':'Inactive'}</span>}<span className="activity-status" data-status={row.status}>{row.status.toLowerCase().replaceAll('_',' ')}</span></header>
     {row.package ? <>
      <div className="activity-person"><span>{row.package.purchasedBy}</span><ArrowRight size={13} aria-label="Purchased for"/><strong>{row.package.purchasedFor}{row.package.relationship&&` · ${row.package.relationship}`}</strong></div>
      <div className="activity-package-summary"><span className="activity-category">{row.package.category}</span><span>{row.package.remaining} / {row.package.total} sessions left</span><strong>{row.package.amount===null?'Payment not recorded':`${row.package.amount.toLocaleString(locale)} MMK`}</strong></div>
      <details className="activity-details"><summary>View details<ChevronDown size={13} aria-hidden="true"/></summary><dl className="attendee-activity-facts">
       <div><dt>Category</dt><dd>{row.package.category}</dd></div><div><dt>Purchased by</dt><dd>{row.package.purchasedBy}</dd></div><div><dt>Purchased for</dt><dd>{row.package.purchasedFor}{row.package.relationship && ` · ${row.package.relationship}`}</dd></div>
       <div><dt>Purchase / renewal</dt><dd>{eventDate(row.package.purchasedAt)}</dd></div><div><dt>Activation</dt><dd>{date(row.package.startDate)}</dd></div><div><dt>Expires</dt><dd>{date(row.package.expiryDate)}</dd></div><div><dt>Sessions left</dt><dd>{row.package.remaining} / {row.package.total}</dd></div><div><dt>Current status</dt><dd>{row.package.currentStatus}</dd></div><div><dt>Payment</dt><dd>{row.package.amount === null ? 'Not recorded' : `${row.package.amount.toLocaleString(locale)} MMK`}</dd></div>
      </dl></details>
     </> : row.payment ? <>
      <p className="activity-payment-purchaser">Purchased by <strong>{row.payment.purchasedBy}</strong></p>
      <div className="activity-payment-recipients" role="list" aria-label="Purchased for">{row.payment.items.map(item=><div role="listitem" key={item.enrollmentId}><span className="activity-payment-person-icon" aria-hidden="true"><Users size={14}/></span><div><strong>{item.purchasedFor}{item.relationship&&` · ${item.relationship}`}</strong><span>{item.packageName}</span><small>{item.category}</small></div></div>)}</div>
      <div className="activity-payment-total"><span>{row.payment.isOrderTotal?'Order total':'Payment'}</span><strong>{row.payment.amount.toLocaleString(locale)} <small>MMK</small></strong></div>
      <details className="activity-details"><summary>View payment details<ChevronDown size={13} aria-hidden="true"/></summary><dl className="attendee-activity-facts"><div><dt>Payment method</dt><dd>{row.payment.paymentMethod}</dd></div><div><dt>Purchased by</dt><dd>{row.payment.purchasedBy}</dd></div>{row.payment.items.map(item=><div key={item.enrollmentId}><dt>{item.purchasedFor} · Package amount</dt><dd>{item.amount===null?'Not recorded':`${item.amount.toLocaleString(locale)} MMK`}</dd></div>)}</dl></details>
     </> : <p className="activity-basic-detail">{row.detail}</p>}
     </div></div></li>;
   })}</ol>}
   <HistoryPagination page={data.pagination.page} totalPages={data.pagination.totalPages} total={data.pagination.total} pageSize={10} noun="activities" label="User activity pagination" onPage={setPage}/>
  </>}
 </section>;
}
