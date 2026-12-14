import {useEffect,useState} from 'react';
import {Wallet,CalendarDays,RotateCcw} from 'lucide-react';
import {get} from '../api';
import {useBookingRevision} from '../hooks/useBookingRevision';
import {usePaymentRevision} from '../hooks/usePaymentRevision';
import {Button,Card,Empty,Page} from '../components/UI';
import './coach-finance.css';
type Package={id:string;title:string;historical:boolean;sessions:number;paidSessions:number;grossPaid:number;refunds:number;revenue:number;unpaid:number};
const money=(value:number)=>`${value.toLocaleString()} MMK`;
export default function CoachFinance(){
 const revision=useBookingRevision(),paymentRevision=usePaymentRevision();
 const [dates,setDates]=useState({from:'',to:''}),[packages,setPackages]=useState<Package[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);setError('');
  const query=new URLSearchParams(Object.entries(dates).filter(([,value])=>value));
  void get<{packages:Package[]}>(`/staff/private-courses/package-revenue?${query}`).then(result=>{if(live)setPackages(result.packages)}).catch(()=>{if(live)setError('Private-course revenue could not be loaded. Please retry.');}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[dates,revision,paymentRevision,retry]);
 const totals=packages.reduce((sum,item)=>({revenue:sum.revenue+item.revenue,grossPaid:sum.grossPaid+item.grossPaid,refunds:sum.refunds+item.refunds,unpaid:sum.unpaid+item.unpaid}),{revenue:0,grossPaid:0,refunds:0,unpaid:0});
 return <Page title="Private-course finance" eyebrow="Coach Portal"><section className="coach-finance" aria-label="Private-course package revenue" aria-busy={loading}>
  <p className="coach-finance-intro">Paid revenue from your assigned private-course sessions, grouped by package. These amounts represent package sales, not your personal pay.</p>
  <Card className="coach-finance-filters"><CalendarDays size={19} aria-hidden="true"/><label>Session date from<input type="date" aria-label="Revenue from date" max={dates.to||undefined} value={dates.from} onChange={event=>setDates(value=>({...value,from:event.target.value}))}/></label><label>Session date to<input type="date" aria-label="Revenue to date" min={dates.from||undefined} value={dates.to} onChange={event=>setDates(value=>({...value,to:event.target.value}))}/></label><Button variant="secondary" onClick={()=>setDates({from:'',to:''})}>All dates</Button></Card>
  {error?<p role="alert">{error} <Button variant="secondary" onClick={()=>setRetry(value=>value+1)}>Retry revenue</Button></p>:loading?<p role="status">Loading package revenue…</p>:<>
   <div className="coach-finance-totals">{[['Paid revenue',totals.revenue],['Paid sales before refunds',totals.grossPaid],['Refunds',totals.refunds],['Awaiting payment',totals.unpaid]].map(([label,value])=><Card key={label} className="coach-finance-total"><span>{label}</span><strong>{money(Number(value))}</strong></Card>)}</div>
   <p className="coach-finance-note">Refunds are deducted from paid revenue. Unpaid sessions, simulated payments and cash handovers do not increase earnings. Dates refer to session dates.</p>
   {packages.length?<div className="coach-finance-packages">{packages.map(item=><Card key={item.id} className="coach-finance-package"><header><div><h2>{item.title}</h2><p>{item.paidSessions} paid session{item.paidSessions===1?'':'s'} · {item.sessions} total{item.historical?' · Historical package':''}</p></div><Wallet size={20} aria-hidden="true"/></header><p className="coach-finance-amount"><span>Paid revenue</span><strong>{money(item.revenue)}</strong></p><dl><div><dt>Paid sales</dt><dd>{money(item.grossPaid)}</dd></div><div><dt><RotateCcw size={12} aria-hidden="true"/>Refunds</dt><dd>{money(item.refunds)}</dd></div><div><dt>Awaiting payment</dt><dd>{money(item.unpaid)}</dd></div></dl></Card>)}</div>:<Empty title="No private-course revenue yet" body="Packages appear here when private-course sessions are assigned to you. Try a wider date range."/>}
  </>}
 </section></Page>;
}
