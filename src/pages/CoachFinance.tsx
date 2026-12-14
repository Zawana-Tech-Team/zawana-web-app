import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {Wallet,ArrowDownLeft,RotateCcw,Clock3,MoreHorizontal} from 'lucide-react';
import {PortalSummaryCards} from '../components/portal/PortalSummaryCards';
import {get} from '../api';
import {useBookingRevision} from '../hooks/useBookingRevision';
import {usePaymentRevision} from '../hooks/usePaymentRevision';
import {Button,Empty,Page,Pagination} from '../components/UI';
import {formatBookingDate} from '../utils/bookingDates';
import './coach-finance.css';
type Package={id:string;title:string;historical:boolean;sessions:number;paidSessions:number;grossPaid:number;refunds:number;revenue:number;unpaid:number};
type Transaction={id:string;title:string;date:string;createdAt:string;user:{name:string};price:number;paymentStatus:string;status:string;method:string|null;source:string;cashHeld:number;received:number;availableForHandover:number;payment:{amount:number;receivedAt:string|null}|null};
const isClosed=(row:Transaction)=>['CANCELLED','EXPIRED','COACH_DECLINED'].includes(row.status.toUpperCase());
const money=(value:number)=>`${value.toLocaleString()} MMK`;
export default function CoachFinance(){
 const revision=useBookingRevision(),paymentRevision=usePaymentRevision();
 const [dates,setDates]=useState({from:'',to:''}),[packages,setPackages]=useState<Package[]>([]),[transactions,setTransactions]=useState<Transaction[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [page,setPage]=useState(1);
 const [search,setSearch]=useState(''),[status,setStatus]=useState(''),[method,setMethod]=useState('');
 useEffect(()=>{let live=true;setLoading(true);setError('');setPage(1);
  const query=new URLSearchParams(Object.entries(dates).filter(([,value])=>value));
  void Promise.all([get<{packages:Package[]}>(`/staff/private-courses/package-revenue?${query}`),get<{rows:Transaction[]}>(`/staff/private-courses/finance?${query}`)]).then(([revenue,records])=>{if(live){setPackages(revenue.packages);setTransactions(records.rows)}}).catch(()=>{if(live)setError('Private-course revenue could not be loaded. Please retry.');}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[dates,revision,paymentRevision,retry]);
 const totals=packages.reduce((sum,item)=>({revenue:sum.revenue+item.revenue,grossPaid:sum.grossPaid+item.grossPaid,refunds:sum.refunds+item.refunds,unpaid:sum.unpaid+item.unpaid}),{revenue:0,grossPaid:0,refunds:0,unpaid:0});
 const rows=transactions.filter(row=>(!status||row.paymentStatus===status)&&(!method||row.method===method)&&`${row.user.name} ${row.title}`.toLowerCase().includes(search.toLowerCase().trim()));
 const totalPages=Math.ceil(rows.length/10),currentPage=Math.min(page,Math.max(1,totalPages));
 const visibleRows=rows.slice((currentPage-1)*10,currentPage*10);
 const methods=[...new Set(transactions.flatMap(row=>row.method?[row.method]:[]))].sort();
 return <Page title="Private-course finance" eyebrow="Coach Portal"><section className="coach-finance" aria-label="Private-course package revenue" aria-busy={loading}>
  <p className="coach-finance-intro">Revenue and payment records for your assigned private courses. Amounts represent package sales, rather than your personal pay.</p>
  <div className="coach-finance-filters"><label>Session date from<input type="date" aria-label="Revenue from date" max={dates.to||undefined} value={dates.from} onChange={event=>setDates(value=>({...value,from:event.target.value}))}/></label><label>Session date to<input type="date" aria-label="Revenue to date" min={dates.from||undefined} value={dates.to} onChange={event=>setDates(value=>({...value,to:event.target.value}))}/></label><Button variant="secondary" onClick={()=>setDates({from:'',to:''})}>All dates</Button></div>
  {error?<p role="alert">{error} <Button variant="secondary" onClick={()=>setRetry(value=>value+1)}>Retry revenue</Button></p>:loading?<p role="status">Loading package revenue…</p>:<>
   <PortalSummaryCards label="Private-course financial overview" itemClassName="coach-finance-total" metrics={[
    {label:'Paid revenue',value:money(totals.revenue),icon:Wallet,tone:'primary',note:'Recorded sales after refunds'},
    {label:'Paid sales before refunds',value:money(totals.grossPaid),icon:ArrowDownLeft,tone:'success',note:'Recorded paid course sales'},
    {label:'Refunds',value:money(totals.refunds),icon:RotateCcw,note:'Deducted from paid revenue'},
    {label:'Awaiting payment',value:money(totals.unpaid),icon:Clock3,tone:'warning',note:'Outstanding active bookings'},
   ]}/>
   <p className="coach-finance-note">Refunds reduce paid revenue. Simulated payments and cash handovers do not increase revenue. The overview follows session dates; record filters apply to the list below.</p>
   {packages.length?<details className="coach-finance-breakdown"><summary>Revenue by package · {packages.length}</summary><div className="coach-finance-packages" role="table" aria-label="Package revenue"><div role="row" className="coach-finance-package-heading">{['Package','Paid revenue','Paid sales','Refunds','Awaiting payment'].map(label=><span role="columnheader" key={label}>{label}</span>)}</div>{packages.map(item=><div role="row" key={item.id} className="coach-finance-package"><div role="cell"><strong>{item.title}</strong><small>{item.paidSessions} paid · {item.sessions} total{item.historical?' · Historical package':''}</small></div>{[['Paid revenue',item.revenue],['Paid sales',item.grossPaid],['Refunds',item.refunds],['Awaiting payment',item.unpaid]].map(([label,value])=><div role="cell" data-label={label} key={label}>{money(Number(value))}</div>)}</div>)}</div></details>:<Empty title="No private-course revenue yet" body="Packages appear here when private-course sessions are assigned to you. Try a wider date range."/>}
   <section className="coach-finance-records"><h2>Payment records</h2><div className="coach-finance-record-filters"><label>Customer or course<input type="search" aria-label="Search payment records" value={search} onChange={event=>{setSearch(event.target.value);setPage(1)}} placeholder="Search customer or course"/></label><label>Payment status<select aria-label="Payment status" value={status} onChange={event=>{setStatus(event.target.value);setPage(1)}}><option value="">All statuses</option><option value="paid">Paid</option><option value="pending">Awaiting payment</option><option value="refunded">Refunded</option></select></label><label>Payment method<select aria-label="Payment method" value={method} onChange={event=>{setMethod(event.target.value);setPage(1)}}><option value="">All methods</option>{methods.map(value=><option key={value}>{value}</option>)}</select></label></div>
    {rows.length?<div className="coach-finance-ledger" role="table" aria-label="Private-course payment records"><div role="row" className="coach-finance-ledger-heading">{['Recorded date','Customer / course','Amount','Method / status','Settlement','Action'].map(label=><span role="columnheader" key={label}>{label}</span>)}</div>{visibleRows.map(row=><div role="row" className="coach-finance-transaction" key={row.id} data-outstanding={row.paymentStatus==='pending' && !isClosed(row)||undefined}><div role="cell" data-label="Recorded">{new Date(row.payment?.receivedAt||row.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Yangon',day:'numeric',month:'short',year:'numeric'})}</div><div role="cell"><strong>{row.user.name}</strong><small>{row.title} · Session {formatBookingDate(row.date)}</small></div><div role="cell" data-label={row.payment?'Receipt amount':'Booked amount'}>{money(row.payment?.amount??row.price)}{!row.payment&&<small>Booked amount</small>}</div><div role="cell"><span>{row.method||'Unclassified'}</span><small className="finance-payment-status" data-status={row.paymentStatus==='pending' && isClosed(row)?'closed':row.paymentStatus}>{row.paymentStatus==='pending'?(isClosed(row)?'Unpaid':'Awaiting payment'):row.paymentStatus}{row.source==='SIMULATED'?' · Simulated':''}{['CANCELLED','EXPIRED','COACH_DECLINED'].includes(row.status.toUpperCase())?` · ${row.status.toLowerCase().replaceAll('_',' ')}`:''}</small></div><div role="cell" className="finance-settlement"><span>{row.source==='COACH'?(row.cashHeld>0?(row.availableForHandover>0?'To hand over':'Awaiting receipt'):row.received>0?'Received by office':'No settlement record'):row.source==='ONLINE'?'Online payment':row.source==='BADMINTON_FO'?'Front office collection':row.source==='SIMULATED'?'Simulated':'No settlement record'}</span></div><div role="cell" className="finance-row-action"><details><summary aria-label={`Payment actions for ${row.user.name}`}><MoreHorizontal size={19} aria-hidden="true"/><span className="sr-only">Actions</span></summary><div><Link to={`/coach/bookings?booking=${encodeURIComponent(row.id)}`}>View booking</Link></div></details></div></div>)}</div>:<Empty title="No matching payment records" body="Try another search or payment filter."/>}
   <Pagination page={currentPage} totalPages={totalPages} total={rows.length} onPage={setPage}/>
   </section>
  </>}
 </section></Page>;
}
