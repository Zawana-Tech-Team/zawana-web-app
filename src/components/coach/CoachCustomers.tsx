import {useEffect,useState} from 'react';
import {Mail,Phone,Search,Users} from 'lucide-react';
import {get} from '../../api';
import {useBookingRevision} from '../../hooks/useBookingRevision';
import {customerEmailLink,customerPhoneLink} from '../../utils/customerContact';
import {formatBookingDate} from '../../utils/bookingDates';
import {BookingStatusBadge} from '../BookingStatusBadge';
import {Button,Card,Empty} from '../UI';
import {HistoryPagination} from '../member-booking/HistoryPagination';
import './coach-customers.css';
type Customer={id:string;name:string;phone:string|null;email:string|null;sessionCount:number;lastSession:{title:string;date:string;time:string;status:string}|null};
type Result={data:Customer[];pagination:{total:number;totalPages:number}};
export function CoachCustomers(){
 const revision=useBookingRevision();
 const [query,setQuery]=useState(''),[page,setPage]=useState(1),[data,setData]=useState<Result|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);const timer=setTimeout(()=>{
  const params=new URLSearchParams({q:query,page:String(page),limit:'20'});
  void get<Result>(`/coach/customers?${params}`).then(result=>{if(live){setData(result);setError('')}}).catch(()=>{if(live)setError('Your customers could not be loaded. Please retry.');}).finally(()=>{if(live)setLoading(false)});
 },query?250:0);return()=>{live=false;clearTimeout(timer)};},[query,page,revision,retry]);
 return <section className="coach-customers" aria-label="Your customers" aria-busy={loading}>
  <div className="coach-customers-toolbar"><p>Contact customers who have sessions assigned to you.</p><label><Search size={17} aria-hidden="true"/><input aria-label="Search customers" placeholder="Name, phone or email" value={query} onChange={event=>{setQuery(event.target.value);setPage(1)}}/></label></div>
  {error?<p role="alert">{error} <Button variant="secondary" onClick={()=>setRetry(value=>value+1)}>Retry customers</Button></p>:loading?<p role="status">Loading customers…</p>:data?.data.length?<div className="coach-customers-grid">{data.data.map(customer=>{
   const phone=customerPhoneLink(customer.phone),email=customerEmailLink(customer.email);
   return <Card key={customer.id} className="coach-customer" ><header><div><h2>{customer.name}</h2><p>{customer.sessionCount} assigned session{customer.sessionCount===1?'':'s'}</p></div><Users size={20} aria-hidden="true"/></header>
    <dl><div><dt>Phone</dt><dd>{customer.phone||'Not provided'}</dd></div><div><dt>Email</dt><dd>{email?customer.email:'Not provided'}</dd></div></dl>
    {customer.lastSession&&<div className="coach-customer-session"><p>Latest session</p><strong>{customer.lastSession.title}</strong><span>{formatBookingDate(customer.lastSession.date)} · {customer.lastSession.time}</span><BookingStatusBadge status={customer.lastSession.status}/></div>}
    <footer>{phone?<a href={phone} aria-label={`Call ${customer.name}`}><Phone size={16} aria-hidden="true"/>Call customer</a>:<span>No phone available</span>}{email&&<a href={email} aria-label={`Email ${customer.name}`}><Mail size={16} aria-hidden="true"/>Email</a>}</footer>
   </Card>;
  })}</div>:<Empty title="No customers found" body={query?'Try another name, phone number or email.':'Customers appear after a session is assigned to you.'}/>}
  {!error&&!loading&&data&&<HistoryPagination page={page} totalPages={data.pagination.totalPages} total={data.pagination.total} pageSize={20} noun="customers" label="Customer pages" onPage={setPage}/>}
 </section>;
}
