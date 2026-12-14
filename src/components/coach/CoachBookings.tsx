import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { get } from '../../api';
import { useOperationalActions } from '../../context/OperationalActionsContext';
import { useBookingRevision } from '../../hooks/useBookingRevision';
import { formatBookingDate } from '../../utils/bookingDates';
import { ActionRequiredIndicator, PendingActionCounter } from '../operational-actions/OperationalActionUI';
import { PrivateRescheduleInbox } from '../PrivateRescheduling';
import { SegmentedControl } from '../Interactions';
import { Select } from '../Select';
import { Button, Card, Pagination } from '../UI';
import { BookingStatusBadge, bookingStatusLabel } from '../BookingStatusBadge';
import { CoachBookingDecision } from './CoachBookingDecision';

export function CoachBookings(_props: { notify: (s: string) => void }) {
  const [params,setParams]=useSearchParams();const bookingId=params.get('booking');
  const replacementView=params.get('activity')==='replacements'||(params.get('activity')!=='bookings'&&!!params.get('proposal'));
  const { items: pendingActions }=useOperationalActions();
  const bookingCount=pendingActions.filter(item=>item.required&&item.action==='coach-booking').length;
  const replacementCount=pendingActions.filter(item=>item.required&&item.action==='coach-proposal').length;
  const changeTab=(value:string)=>{const next=new URLSearchParams(params);next.set('activity',value);if(value==='bookings')next.delete('proposal');setParams(next);};
  const bookingRevision = useBookingRevision();
  const loadVersion = useRef(0);
  useEffect(()=>{if(bookingId){setPage(1);setFilters({q:'',status:'',from:'',to:''});}},[bookingId]);
  const [loading,setLoading]=useState(true);
  const [rows, setRows] = useState<any[]>([]),
    [error, setError] = useState(''),
    [page, setPage] = useState(1),
    [pageInfo, setPageInfo] = useState<any>({ total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({ q: '', status: params.get('status')==='PENDING_COACH_CONFIRMATION'?'PENDING_COACH_CONFIRMATION':'', from: '', to: '' });

  const load = useCallback(() => {
    const version = ++loadVersion.current;setLoading(true);
    const p = new URLSearchParams({ page: String(page), limit: '20', kind: 'private_course' });
    if(bookingId)p.set('booking',bookingId);
    for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v);
    return get<any>(`/bookings?${p}`)
      .then(r => {
        if (version !== loadVersion.current) return;
        setRows(r.data || []);
        setPageInfo(r.pagination || { total: 0, totalPages: 0 });
        setError('')
      })
      .catch((e: any) => { if (version === loadVersion.current) setError(e.message || 'Could not load assigned bookings.'); }).finally(()=>{if(version===loadVersion.current)setLoading(false);})
  }, [bookingId, filters, page]);

  useEffect(() => {
    const generationRef = loadVersion;
    const timer = window.setTimeout(() => void load(), filters.q ? 250 : 0);
    return () => { window.clearTimeout(timer); ++generationRef.current; };
  }, [load, filters.q, bookingRevision]);

  const setFilter = (key: string, value: string) => {
    setPage(1);
    setFilters(f => ({ ...f, [key]: value }))
  };

  return <div className="coach-bookings-workspace" aria-busy={loading}>
    <SegmentedControl label="Coach booking sections" value={replacementView?'replacements':'bookings'} onChange={changeTab} options={[
      {value:'bookings',label:<>Bookings &amp; requests<PendingActionCounter count={bookingCount} label="Booking requests"/></>},
      {value:'replacements',label:<>Replacement requests<PendingActionCounter count={replacementCount} label="Replacement requests"/></>}
    ]}/>
    {replacementView?<div className="coach-replacement-panel"><PrivateRescheduleInbox coach embedded onChanged={()=>{void load();}}/></div>:<section aria-label="Coach bookings">
    {bookingId&&<div className="mb-4 flex flex-wrap items-center gap-3 text-sm"><span>Showing the linked booking</span><Button variant="secondary" onClick={()=>{const next=new URLSearchParams(params);next.delete('booking');setParams(next,{replace:true});}}>Show all bookings</Button></div>}
    {error && <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{error}</p><Button variant="secondary" onClick={()=>void load()}>Retry</Button></div>}

    <div className="mb-4 grid gap-2 sm:grid-cols-2">
      <input
        className="rounded-xl border p-3"
        placeholder="Search member, request or course"
        aria-label="Search assigned sessions"
        value={filters.q}
        onChange={e => setFilter('q', e.target.value)}
      />
      <Select
        className="w-full"
        aria-label="Filter status"
        value={filters.status}
        onChange={e => setFilter('status', e.target.value)}
      >
        <option value="">All statuses</option>
        {[
          'PENDING_COACH_CONFIRMATION',
          'AWAITING_PAYMENT',
          'CONFIRMED',
          'COACH_DECLINED',
          'EXPIRED',
          'CANCELLED',
          'COMPLETED'
        ].map(x =>
          <option key={x} value={x}>{bookingStatusLabel(x)}</option>
        )}
      </Select>
    </div>
    <details className="coach-booking-date-filters"><summary>Date range</summary><div className="grid gap-3 sm:grid-cols-2">      <input
        className="rounded-xl border p-3"
        type="date"
        aria-label="From date"
        value={filters.from}
        onChange={e => setFilter('from', e.target.value)}
      />
      <input
        className="rounded-xl border p-3"
        type="date"
        aria-label="To date"
        value={filters.to}
        onChange={e => setFilter('to', e.target.value)}
      />
</div></details>
    {loading&&!rows.length&&<p role="status" className="coach-workspace-empty">Loading assigned bookings…</p>}

    <div className="coach-booking-list" aria-label="Assigned bookings">{rows.map(b=><article key={b.id} className="coach-booking-row" data-linked={b.id===bookingId||undefined}>
      <div className="coach-booking-person"><h2>{b.user?.name||'Member'}</h2><p>{b.title}</p></div>
      <div className="coach-booking-schedule"><strong>{formatBookingDate(b.date,{day:'numeric',month:'short',year:'numeric'},'en-GB')}</strong><p>{b.time}</p><small>{b.court?.name||b.location}</small></div>
      <div className="coach-booking-state">{b.status==='PENDING_COACH_CONFIRMATION'?<ActionRequiredIndicator bookingId={b.id}/>:<BookingStatusBadge status={b.status}/>}{b.paymentExpiresAt&&b.status==='AWAITING_PAYMENT'&&<p>Payment due {new Date(b.paymentExpiresAt).toLocaleString('en-GB',{timeZone:'Asia/Yangon',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</p>}</div>
      {b.status==='PENDING_COACH_CONFIRMATION'&&<div className="coach-booking-actions"><CoachBookingDecision bookingId={b.id} onChanged={load}/></div>}
    </article>)}</div>

    {!loading && !rows.length && !error &&
      <Card className="mt-4 p-8 text-center text-sm text-zawana-500">{bookingId?'This booking is unavailable or is no longer assigned to you. Use Show all bookings to continue.':'No private course sessions assigned to this coach account.'}</Card>}
    <Pagination
      page={page}
      totalPages={pageInfo.totalPages || 0}
      total={pageInfo.total || 0}
      onPage={setPage}
    />
    </section>}
  </div>
}

