import {useEffect,useState} from 'react';
import {Search} from 'lucide-react';
import {get} from '../../api';
import {Link} from 'react-router-dom';
import {useBookingRevision} from '../../hooks/useBookingRevision';
import {customerEmailLink,customerPhoneLink} from '../../utils/customerContact';
import {formatBookingDate} from '../../utils/bookingDates';
import {Button,Empty} from '../UI';
import {HistoryPagination} from '../member-booking/HistoryPagination';
import './coach-customers.css';
type Customer={id:string;name:string;phone:string|null;email:string|null;sessionCount:number;remainingSessions:number;completedSessions:number;lastTrainingDate:string|null;packages:string[];customerStatus:string;lastSession:{title:string;date:string;time:string;status:string}|null};
type Result={data:Customer[];pagination:{page:number;total:number;totalPages:number}};
export function CoachCustomers(){
 const revision=useBookingRevision();
 const [query,setQuery]=useState(''),[page,setPage]=useState(1),[data,setData]=useState<Result|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);const timer=setTimeout(()=>{
  const params=new URLSearchParams({q:query,page:String(page),limit:'20'});
  void get<Result>(`/coach/customers?${params}`).then(result=>{if(live){setData(result);setError('')}}).catch(()=>{if(live)setError('Your customers could not be loaded. Please retry.');}).finally(()=>{if(live)setLoading(false)});
 },query?250:0);return()=>{live=false;clearTimeout(timer)};},[query,page,revision,retry]);
 return <section className="coach-customers" aria-label="Your customers" aria-busy={loading}>
  <div className="coach-customers-toolbar"><p>Customer records for sessions assigned to you.</p><label><Search size={17} aria-hidden="true"/><input aria-label="Search customers" placeholder="Name, phone or email" value={query} onInput={event=>{const value=event.currentTarget.value;if(value!==query||page!==1){setLoading(true);setQuery(value);setPage(1)}}}/></label></div>
  {error?<p role="alert">{error} <Button variant="secondary" onClick={()=>setRetry(value=>value+1)}>Retry customers</Button></p>:loading?<p role="status">Loading customers…</p>:data?.data.length?<div className="coach-records" role="table" aria-label="Customer records">
   <div className="coach-record-heading" role="row">{['Customer','Active courses','Sessions','Last trained','Status','Actions'].map(label=><span role="columnheader" key={label}>{label}</span>)}</div>
   {data.data.map(customer=>{
    const phone=customerPhoneLink(customer.phone),email=customerEmailLink(customer.email);
    return <div key={customer.id} className="coach-record" role="row">
     <div role="cell"><Link className="coach-record-name" to={`/coach/clients/${encodeURIComponent(customer.id)}`}>{customer.name}</Link><small>{customer.sessionCount} assigned sessions</small></div>
     <div role="cell" className="coach-record-courses"><span>{customer.packages.join(', ')||'No active course'}</span></div>
     <div role="cell"><strong>{customer.remainingSessions} remaining</strong><small>{customer.completedSessions} completed</small></div>
     <div role="cell" className="coach-record-date">{customer.lastTrainingDate?formatBookingDate(customer.lastTrainingDate):'No completed session'}</div>
     <div role="cell"><span className="coach-record-status">{customer.customerStatus}</span></div>
     <div role="cell"><details className="coach-record-actions"><summary aria-label={`Actions for ${customer.name}`}>Actions</summary><div><Link to={`/coach/clients/${encodeURIComponent(customer.id)}`}>View record</Link>{phone?<a href={phone} aria-label={`Call ${customer.name}`}>Call customer</a>:<span>No phone available</span>}{email&&<a href={email} aria-label={`Email ${customer.name}`}>Email</a>}</div></details></div>
    </div>;
   })}</div>:<Empty title="No customers found" body={query?'Try another name, phone number or email.':'Customers appear after a session is assigned to you.'}/>}
  {!error&&!loading&&data&&<HistoryPagination page={data.pagination.page} totalPages={data.pagination.totalPages} total={data.pagination.total} pageSize={20} noun="customers" label="Customer pages" onPage={next=>{setLoading(true);setPage(next)}}/>}
 </section>;
}
