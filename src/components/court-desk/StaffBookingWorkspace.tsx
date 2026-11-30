import { courtBookingRow, StaffBookingView, staffBookingView } from "./staffBookingPresentation";
import { CourtDesk } from "./CourtDesk";
import { money } from "../operations/OperationsPrimitives";
import { useBookingRequestCount } from "../../hooks/useBookingRequestCount";
import { useOperationalActions } from "../../context/OperationalActionsContext";
import { PendingActionCounter } from "../operational-actions/OperationalActionUI";
import { StaffBookingHistoryList } from "../StaffBookingHistoryList";
import { HistoryPagination } from "../member-booking/HistoryPagination";
import { BookingStatusBadge, bookingStatusLabel } from "../BookingStatusBadge";
import { useBookingRevision } from "../../hooks/useBookingRevision";
import { DeskDialog } from "./DeskDialog";
import { RefundInbox } from "../RefundWorkflow";
import { BookingRequestInbox } from "../BookingRequestWorkflow";
import { courtReschedulePath } from "../../types/courtChanges";
import { CourtChangeDialog } from "../CourtChangeDialog";
import { shiftDateKey } from "../../utils/bookingDates";
import { bookingClock, courtBlockOccurs } from "../../utils/bookingTime";
import { SegmentedControl } from "../Interactions";
import { Select } from "../Select";
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { Button, Empty } from "../UI";
import { useOperations } from "../../context/OperationsContext";
import { useAuth } from "../../context/AuthContext";
import { get } from "../../api";

export function StaffBookingWorkspace({ notify, withAvailability=false, hideNavigation=false, onHolidayChange }: {
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
  withAvailability?: boolean; hideNavigation?: boolean; onHolidayChange?: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const { counts } = useOperationalActions();
  const requestCount=useBookingRequestCount();
  const [params, setParams] = useSearchParams();
  const requestedView = staffBookingView(params, withAvailability ? 'availability' : 'bookings');
  const active = !withAvailability && requestedView === 'availability' ? 'bookings' : requestedView;
  const selectView = (value: StaffBookingView) => {
    const next = new URLSearchParams(params);
    next.set('activity', value);
    if (value === 'availability') next.delete('history'); else next.set('history', '1');
    if (value !== 'requests') { next.delete('request'); next.delete('batch'); }
    setParams(next);
  };
  return <div className={`staff-booking-workspace ${user&&['admin','badminton_fo'].includes(user.role)?'staff-booking-workspace--admin':''}`}>
    {!hideNavigation && <div className="staff-booking-workspace__tabs"><SegmentedControl label={withAvailability ? 'Court rental view' : 'Booking activity'} value={active} onChange={selectView} options={[
      ...(withAvailability ? [{ value: 'availability' as const, label: 'Availability & times' }] : []),
      { value: 'bookings', label: <>Booking history<PendingActionCounter count={counts.total} label="Booking history"/></> }, { value: 'requests', label: <>Requests<PendingActionCounter count={requestCount} label="Requests"/></> }, { value: 'refunds', label: <>Refund requests<PendingActionCounter count={counts.refunds} label="Refund requests"/></> },
    ]}/></div>}
    {active === 'availability' && <CourtDesk notify={notify} onHolidayChange={onHolidayChange}/>}
    {active === 'bookings' && <BookingQueue notify={notify}/>}
    {active === 'requests' && <BookingRequestInbox staff adminTab={!!user&&['admin','badminton_fo'].includes(user.role)}/>}
    {active === 'refunds' && <div className="staff-booking-workspace__refunds"><RefundInbox adminTab={!!user&&['admin','badminton_fo'].includes(user.role)} emptyMessage="No refund requests yet."/></div>}
  </div>;
}

export function BookingQueue({ notify }: { notify: (s: string, type?: 'success' | 'error' | 'info') => void }) {
  const revision = useBookingRevision();
  const [routeParams,setRouteParams]=useSearchParams();const bookingId=routeParams.get('booking');
  const [historyKind, setHistoryKind] = useState(()=>routeParams.get('kind')==='private_course'?'private_course':'court');
  const [historyDetail, setHistoryDetail] = useState<any>(null);
  const showHistory = (row: any) => row.kind === 'court' ? setChangeBooking(row.id) : setHistoryDetail(row);
  const [changeBooking, setChangeBooking] = useState<string | null>(null);
  const { user } = useAuth();
  const { counts: actionCounts } = useOperationalActions();
  const o = useOperations();
  const [loading, setLoading] = useState(true), [reload, setReload] = useState(0);
  const [rows, setRows] = useState<any[]>([]),
    [page, setPage] = useState(1),
    [pageInfo, setPageInfo] = useState<any>({ total: 0, totalPages: 0 }),
    [error, setError] = useState('');
  const [filters, setFilters] = useState({
    q: '',
    from: '',
    to: '',
    status: '',
    paymentStatus: '',
    courtId: '',
    timeFrom: '',
    timeTo: ''
  });
  useEffect(() => {
    let live = true;
    setLoading(true);setError('');setRows([]);
    const timer = window.setTimeout(
      () => {
        const params = new URLSearchParams({ page: String(page), limit: '20', kind: historyKind });
        if(bookingId)params.set('booking',bookingId);
        for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
        const request = historyKind === 'weekly' ? get<any[]>('/court-blocks').then(blocks => {
          const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const filtered = blocks.map(block => ({ ...block, scheduleActive: block.active && (!block.effectiveUntil || block.effectiveUntil >= bookingClock().date) })).filter(block => block.type === 'class' && (block.dayOfWeek != null || !!block.date) && (!filters.courtId || filters.courtId === block.courtId) && (!filters.q || `${block.title} ${block.courtName}`.toLowerCase().includes(filters.q.toLowerCase())) && (!filters.status || (filters.status.toLowerCase() === 'cancelled' ? !block.scheduleActive : filters.status === 'active' && block.scheduleActive)) && !filters.paymentStatus && (!filters.timeFrom || block.start >= filters.timeFrom) && (!filters.timeTo || block.start <= filters.timeTo)).filter(block => {
            if (!filters.from && !filters.to) return true;
            if (block.date) return (!filters.from || block.date >= filters.from) && (!filters.to || block.date <= filters.to);
            const lower = [filters.from, block.effectiveFrom].filter(Boolean).sort().at(-1) || shiftDateKey(filters.to, -7);
            const upper = [filters.to, block.effectiveUntil].filter(Boolean).sort()[0] || shiftDateKey(lower, 7 * ((block.excludedDates?.length || 0) + 1));
            for (let day = lower; day <= upper; day = shiftDateKey(day, 1)) if (courtBlockOccurs(block, day)) return true;
            return false;
          }).map(block => ({ ...block, kind: 'weekly', code: block.id, customer: block.title, date: block.date || `Every ${weekdays[block.dayOfWeek]}`, time: `${block.start} — ${block.end}`, price: 0, paymentStatus: '—', status: block.scheduleActive ? 'active' : 'cancelled', court: block.courtName || o.managedCourts.find(c => c.id === block.courtId)?.name }));
          return { data: filtered.slice((page - 1) * 20, page * 20), pagination: { total: filtered.length, totalPages: Math.ceil(filtered.length / 20) } };
        }) : get<any>(`/bookings?${params}`);
        request.then(r => {
            if (!live) return;
            const lastPage = Math.max(1,r.pagination?.totalPages || 0);
            if(page>lastPage){setPage(lastPage);return;}
            setRows(
              (r.data || []).map((row: any) => historyKind === 'weekly' ? row : courtBookingRow(row))
            );
            setPageInfo(r.pagination || { total: 0, totalPages: 0 });
            setError('')
          })
          .catch((e: any) => { if (live) setError(e.message || 'Could not load court bookings.'); }).finally(() => { if(live)setLoading(false); })
      },
      filters.q ? 250 : 0
    );
    return () => { live = false; window.clearTimeout(timer); };
  }, [page, filters, historyKind, revision,bookingId,reload,o.managedCourts]);
  const setFilter = (key: string, value: string) => {
    setPage(1);
    setFilters(f => ({ ...f, [key]: value }))
  };
  const hasFilters = Object.values(filters).some(Boolean);
  const clearFilters = () => { setPage(1);setFilters({q:'',from:'',to:'',status:'',paymentStatus:'',courtId:'',timeFrom:'',timeTo:''}); };
  return <div className="desk-history desk-history-organized">
    {bookingId&&<div className="mb-4 flex flex-wrap items-center gap-3 text-sm"><span>Showing the linked booking</span><Button variant="secondary" onClick={()=>{const next=new URLSearchParams(routeParams);next.delete('booking');setRouteParams(next,{replace:true});}}>Show all bookings</Button></div>}
    {changeBooking && <CourtChangeDialog bookingId={changeBooking} onClose={() => setChangeBooking(null)} onChanged={() => { setFilters(f => ({ ...f })); notify('Booking updated.'); }} />}

    {historyDetail && <DeskDialog title="Booking history details" heading={historyDetail.title} eyebrow={historyDetail.kind!=='weekly'?historyDetail.code:undefined} size="compact" onClose={()=>setHistoryDetail(null)} cancelLabel="Close" closeLabel="Close history details" bodyClassName="space-y-4">
      <BookingStatusBadge status={historyDetail.status}/>
      {historyDetail.kind!=='weekly'&&<p className="text-sm font-medium">{historyDetail.customer}</p>}
      <section className="staff-history-detail-session" aria-label="Booked session"><CalendarDays size={20} aria-hidden="true"/><div><strong>{historyDetail.date}</strong><p>{historyDetail.time}</p><p>{historyDetail.court}</p></div></section>
      {historyDetail.coach&&<p className="text-sm text-zawana-500">Coach · {historyDetail.coach.name}</p>}
      {historyDetail.kind!=='weekly'&&<dl className="desk-history-facts"><div><dt>Payment</dt><dd>{money(historyDetail.price)} · {historyDetail.paymentStatus}</dd></div></dl>}
    </DeskDialog>}

    <div className="desk-history-toolbar"><SegmentedControl label="Booking history type" value={historyKind} onChange={value => { setRows([]); setPage(1); setFilters(f => ({ ...f, status: '', paymentStatus: '' })); setHistoryKind(value); }} options={[{ value: 'court', label: <>Court Rentals<PendingActionCounter count={actionCounts.court} label="Court rentals"/></> }, { value: 'private_course', label: <>Private Courses<PendingActionCounter count={actionCounts.private_course} label="Private courses"/></> }, { value: 'weekly', label: 'Weekly Classes' }]} /><div className="desk-history-tools"><div>{hasFilters&&<Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}<Button variant="secondary" disabled={loading} onClick={()=>setReload(value=>value+1)}>Refresh bookings</Button></div></div></div>
    <div className="desk-history-filters mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <input
        aria-label="Search bookings"
        className="rounded-xl border p-3"
        placeholder="Search member, booking, court"
        value={filters.q}
        onChange={e => setFilter('q', e.target.value)}
      />
      <Select
        aria-label="Status"
        className="rounded-xl border p-3"
        value={filters.status}
        onChange={e => setFilter('status', e.target.value)}
      >
        <option value="">All statuses</option>
        {(historyKind === 'weekly' ? ['active', 'CANCELLED'] : [
          'CONFIRMED',
          'COMPLETED',
          'CANCELLED',
          'PENDING_COACH_CONFIRMATION',
          'AWAITING_PAYMENT'
        ]).map(s =>
          <option key={s} value={s}>
            {bookingStatusLabel(s)}
          </option>
        )}
      </Select>
      {historyKind !== 'weekly' && <Select
        aria-label="Payment status"
        className="rounded-xl border p-3"
        value={filters.paymentStatus}
        onChange={e => setFilter('paymentStatus', e.target.value)}
      >
        <option value="">All payment statuses</option>
        {['paid', 'pending', 'refunded'].map(s =>
          <option key={s} value={s}>
            {s}
          </option>
        )}
      </Select>}
      <Select
        aria-label="Court"
        className="rounded-xl border p-3"
        value={filters.courtId}
        onChange={e => setFilter('courtId', e.target.value)}
      >
        <option value="">All courts</option>
        {o.managedCourts.map(c =>
          <option key={c.id} value={c.id}>
            {c.name}
          </option>)}
      </Select>
      <details className="desk-history-advanced"><summary>Date &amp; time filters{filters.from||filters.to||filters.timeFrom||filters.timeTo?' · Active':''}</summary><div className="desk-history-date-fields">
      <label>Specific date<input
        aria-label="Specific date"
        type="date"
        className="rounded-xl border p-3"
        value={filters.from && filters.from === filters.to ? filters.from : ''}
        onChange={e => {
          setPage(1);
          setFilters(f => ({ ...f, from: e.target.value, to: e.target.value }))
        }}
      /></label>
      <label>From date<input
        aria-label="From date"
        type="date"
        className="rounded-xl border p-3"
        value={filters.from}
        onChange={e => setFilter('from', e.target.value)}
      /></label>
      <label>To date<input
        aria-label="To date"
        type="date"
        className="rounded-xl border p-3"
        value={filters.to}
        onChange={e => setFilter('to', e.target.value)}
      /></label>
      <label>Time from<input
        aria-label="Time from"
        type="time"
        className="rounded-xl border p-3"
        value={filters.timeFrom}
        onChange={e => setFilter('timeFrom', e.target.value)}
      /></label>
      <label>Time to<input
        aria-label="Time to"
        type="time"
        className="rounded-xl border p-3"
        value={filters.timeTo}
        onChange={e => setFilter('timeTo', e.target.value)}
      /></label></div></details>
    </div>
    {error &&
      <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
        {error} <Button variant="secondary" onClick={()=>setReload(value=>value+1)}>Retry bookings</Button>
      </p>}
    {loading?<div role="status" className="desk-history-loading">Loading booking history…</div>:rows.length>0?<StaffBookingHistoryList rows={rows} onDetails={showHistory} onCancel={setChangeBooking} reschedulePath={id=>courtReschedulePath(id,user?.role)}/>:null}
    {!loading && !rows.length && !error &&
      <div className="mt-4">
        <Empty title={hasFilters?'No bookings match these filters':historyKind==='weekly'?'No weekly classes recorded':historyKind==='private_course'?'No private-course bookings yet':'No court rentals recorded'} body={hasFilters?'Clear filters to see all records in this category.':'Choose another booking category or refresh to check for new records.'} />
      </div>}
    <HistoryPagination page={page} totalPages={pageInfo.totalPages||0} total={pageInfo.total||0} pageSize={20} noun="records" label="Staff booking history pagination" disabled={loading} onPage={setPage}/>
  </div>
}
