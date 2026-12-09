import './coach-calendar.css';
import { useBookingClock } from '../hooks/useBookingClock';
import { Link } from 'react-router-dom';
import { ActionRequiredIndicator } from '../components/operational-actions/OperationalActionUI';
import { bookingClock, normalizeBookingTime } from '../utils/bookingTime';
import { bookingStatusLabel } from '../components/BookingStatusBadge';
import { useBookingRevision } from '../hooks/useBookingRevision';
import { SegmentedControl, SelectionContent } from '../components/Interactions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock3, } from 'lucide-react';
import { Button, Card, Page } from '../components/UI';
import { get } from '../api';

const businessDate=()=>new Date(`${bookingClock().date}T12:00:00`);
const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const add = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x
};
const startWeek = (d: Date) => add(d, -d.getDay());
const rangeOf = (date: Date, view: string) =>
  view === 'day'
    ? [key(date), key(date)]
    : view === 'week'
      ? [key(startWeek(date)), key(add(startWeek(date), 6))]
      : [
          key(new Date(date.getFullYear(), date.getMonth(), 1)),
          key(new Date(date.getFullYear(), date.getMonth() + 1, 0))
        ];
const mins = (s: string) => {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return NaN;
  let h = +m[1];
  if (m[3]) {
    if (h === 12) h = 0;
    if (m[3].toUpperCase() === 'PM') h += 12
  }
  return h * 60 + +m[2]
};
const eventRange = (s: string) => {
  const p = normalizeBookingTime(String(s || '')).split(/\s*(?:—|–|-)\s*/);
  return p.length === 2 ? [mins(p[0]), mins(p[1])] : [NaN, NaN]
};
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h >= 12 ? 'PM' : 'AM'}`;

export function CoachCalendar() {
  const now=useBookingClock();
  const timeline=useRef<HTMLDivElement>(null),scrolled=useRef('');
  const [loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
  const [date, setDate] = useState(businessDate),
    [view, setView] = useState<'day' | 'week' | 'month'>(()=>window.matchMedia('(max-width:600px)').matches?'day':'week'),
    [data, setData] = useState<any>({ bookings: [] }),
    [error, setError] = useState('');
  const bookingRevision = useBookingRevision();
  const [from, to] = rangeOf(date, view);
  useEffect(() => {
    let live = true;setLoading(true);
    void get(`/coach/calendar?start=${from}&end=${to}`).then(data => { if (live) { setData(data); setError(''); } }).catch(e => { if (live) setError(e.message || 'Could not load coach calendar.'); }).finally(()=>{if(live)setLoading(false);});
    return () => { live = false; };
  }, [from, to, bookingRevision,retry]);
  const days = useMemo(() => {
    if (view === 'day') return [new Date(date)];
    if (view === 'week') return Array.from({ length: 7 }, (_, i) => add(startWeek(date), i));
    return Array.from(
      { length: new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() },
      (_, i) => new Date(date.getFullYear(), date.getMonth(), i + 1)
    )
  }, [date, view]);
  const navigate = (step: number) =>
    setDate(d =>
      view === 'day'
        ? add(d, step)
        : view === 'week'
          ? add(d, step * 7)
          : new Date(d.getFullYear(), d.getMonth() + step, 1)
    );
  const events = (data.bookings || [])
    .map((b: any) => ({
      ...b,
      kindLabel:
        b.kind === 'private_course'
          ? 'Private course'
          : b.kind === 'court'
            ? 'Court booking'
            : 'Training',
      start: Math.max(360, eventRange(b.time)[0]),
      end: Math.min(1320, eventRange(b.time)[1]),
      color:
        String(b.status).toUpperCase() === 'COMPLETED'
          ? 'bg-zawana-900 border-zawana-950/20'
          : String(b.status).toUpperCase() === 'PENDING_COACH_CONFIRMATION'
            ? 'bg-amber-100 border-amber-400'
            : String(b.status).toUpperCase() === 'AWAITING_PAYMENT'
              ? 'bg-sky-100 border-sky-400'
              : String(b.status).toUpperCase() === 'CONFIRMED'
                ? 'bg-zawana-blue-soft border-zawana-blue-border'
                : 'bg-zawana-blue-tint border-zawana-blue-light'
    }))
    .filter((b: any) => b.start < b.end);
  useEffect(()=>{
    if(view==='month'||loading||!timeline.current)return;
    const range=`${from}:${to}:${view}`;if(scrolled.current===range)return;scrolled.current=range;
    const starts=(data.bookings||[]).map((row:any)=>eventRange(row.time)[0]).filter(Number.isFinite);
    const start=starts.length?Math.min(...starts):from<=now.date&&now.date<=to?now.minute:360;
    timeline.current.scrollTop=Math.max(0,(Math.max(360,start)-360)/60*88-30);
  },[from,to,view,loading,data,now.date,now.minute]);
  const label = view==='week'
    ? `${days[0].toLocaleDateString('en-GB',{day:'numeric',month:'short'})} – ${days[6].toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}`
    : date.toLocaleDateString('en-US', view==='month'
      ? {month:'long',year:'numeric'}
      : {weekday:'long',month:'long',day:'numeric',year:'numeric'});
  const act = (event: any) => [
    <div
      className={`coach-calendar-event absolute inset-x-1 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-[11px] leading-4 ${event.color}`}
      style={{
        top: `${(event.start - 360) / 60 * 88}px`,
        height: `${Math.max(76, (event.end - event.start) / 60 * 88 - 4)}px`
      }}
      key={event.id}
    >
      <Link className="coach-calendar-session-link" to={`/coach/bookings?booking=${encodeURIComponent(event.id)}`} aria-label={`${event.user?.name||'Member'}, ${event.date}, ${event.time}, ${bookingStatusLabel(event.status)}`}>
      <b className="block truncate">{event.time}</b>
      <span className="coach-calendar-event-member">{event.user?.name||'Member'}</span>
      <span className="block truncate">
        {event.court?.name || event.location} · {event.title}
      </span>
      <span className="block truncate">
        {bookingStatusLabel(event.status)}
      </span></Link><div className="coach-calendar-event-action"><ActionRequiredIndicator bookingId={event.id} compact/></div>
    </div>
  ];
  const calendarDay = (day: Date) => {
    const ds = key(day),
      e = events.filter((x: any) => x.date === ds);
    return <div key={ds} className="coach-calendar-month-day min-h-24 min-w-0 border-b border-r p-1"><button
      aria-label={day.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
      onClick={() => {
        setDate(day);
        if (view === 'month') setView('day')
      }}
      className="w-full min-w-0 p-1 text-left hover:bg-zawana-accent/5"
    >
      <span
        className={`text-sm font-bold ${ds === now.date ? 'rounded-full bg-zawana-950 px-2 py-1 text-white' : ''}`}
      >
        {day.getDate()}
      </span>
      {e.slice(0, 3).map((x: any) =>
        <span
          key={x.id}
          className="mt-1 block truncate rounded bg-zawana-accent/15 px-1.5 py-1 text-[10px] font-bold"
        >
          {x.time.split('—')[0]} {x.title}
        </span>
      )}
    </button><div className="coach-month-actions">{e.map((event:any)=><ActionRequiredIndicator key={event.id} bookingId={event.id} compact/>)}</div></div>
  };
  return <Page title="My calendar" eyebrow="Your coaching"><div className="coach-calendar">
    {error &&
      <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
        {error}<Button variant="secondary" onClick={()=>setRetry(value=>value+1)}>Retry</Button>
      </p>}
    <Card className="overflow-hidden coach-calendar-card">
      {loading&&<p role="status" className="coach-calendar-loading">Refreshing schedule…</p>}
      <div className="coach-calendar-toolbar flex flex-col justify-between gap-4 border-b p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <Button variant="secondary" className="px-3 py-2" onClick={() => setDate(businessDate())}>Today</Button>
          <button
            aria-label="Previous"
            className="min-h-11 min-w-11 rounded-lg border p-2"
            onClick={() => navigate(-1)}
          >
            <ChevronLeft size={17} />
          </button>
          <button aria-label="Next" className="min-h-11 min-w-11 rounded-lg border p-2" onClick={() => navigate(1)}>
            <ChevronRight size={17} />
          </button>
          <h2 className="ml-2 font-semibold coach-calendar-period">{label}</h2><input className="coach-calendar-date" aria-label="Calendar date" type="date" value={key(date)} onChange={event=>{if(event.target.value)setDate(new Date(`${event.target.value}T12:00:00`));}}/>
        </div>
        <SegmentedControl label="Calendar view" value={view} onChange={setView}
          options={(['day', 'week', 'month'] as const).map(value => ({ value, label: value.replace(/^./, c => c.toUpperCase()) }))} />
      </div>
      <div className="coach-calendar-summary" aria-live="polite"><strong>{loading?'Loading schedule…':`${events.length} ${events.length===1?'session':'sessions'}`}</strong><span><Clock3 size={13} aria-hidden="true"/>Yangon time</span></div>
      {!loading&&!error&&!events.length&&<p className="coach-calendar-empty">No sessions scheduled for this {view}. Choose another date to view your bookings.</p>}
      <SelectionContent value={view}>{view === 'month' ?
        <div className="grid grid-cols-7">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x =>
            <div key={x} className="border-b border-r p-2 text-xs font-black text-zawana-500">
              {x}
            </div>)}
          {Array.from(
            { length: new Date(date.getFullYear(), date.getMonth(), 1).getDay() },
            (_, i) =>
              <div
                key={`empty-${i}`}
                className="min-h-20 border-b border-r bg-zawana-950/[.02]"
              />
            )}
          {days.map(calendarDay)}
        </div> :
        <div ref={timeline} className="coach-calendar-timeline overflow-x-auto" role="region" aria-label="Session timetable" tabIndex={0}>
          <div style={{minWidth:view==='week'?760:0}}>
            <div
              className="grid border-b"
              style={{ gridTemplateColumns: `64px repeat(${days.length},minmax(0,1fr))` }}
            >
              <div className="p-2" />
              {days.map(d =>
                <button
                  type="button" data-today={key(d)===now.date||undefined} aria-label={`View ${d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}`} onClick={()=>{setDate(d);setView('day');}}
                  key={key(d)}
                  className={`coach-calendar-day-heading border-l p-3 text-center ${key(d) === now.date ? 'bg-zawana-accent/10' : ''}`}
                >
                  <span className="block text-[10px] font-bold uppercase text-zawana-500">
                    {d.toLocaleDateString('en-US', { weekday: 'short' })}
                  </span>
                  <b>{d.getDate()}</b>
                </button>
              )}
            </div>
            <div
              className="grid"
              style={{ gridTemplateColumns: `64px repeat(${days.length},minmax(0,1fr))` }}
            >
              <div>
                {Array.from({ length: 16 }, (_, i) =>
                  <div key={i} className="h-[88px] border-b px-2 pt-1 text-[10px] text-zawana-500">
                    {hourLabel(i + 6)}
                  </div>
                )}
              </div>
              {days.map(d =>
                <div key={key(d)} className="relative border-l">
                  {Array.from({ length: 16 }, (_, i) =>
                    <div key={i} className="h-[88px] border-b" />)}
                  {events.filter((x: any) => x.date === key(d)).flatMap(act)}
                  {key(d) === now.date &&
                    Math.floor(now.minute/60) >= 6 &&
                    Math.floor(now.minute/60) < 22 &&
                      <div
                        className="pointer-events-none absolute inset-x-0 border-t-2 border-red-500"
                        style={{
                          top: `${((now.minute - 360) / 60) * 88}px`
                        }}
                      />}
                </div>)}
            </div>
          </div>
        </div>}</SelectionContent>
      <div className="flex flex-wrap gap-4 border-t p-4 text-xs font-semibold text-zawana-500">
        <span>
          <i className="mr-2 inline-block h-3 w-3 rounded bg-amber-300" />Coach review</span>
        <span>
          <i className="mr-2 inline-block h-3 w-3 rounded bg-sky-300" />Payment due</span>
        <span>
          <i className="mr-2 inline-block h-3 w-3 rounded bg-zawana-blue-light" />Confirmed</span>
        <span>
          <i className="mr-2 inline-block h-3 w-3 rounded bg-zawana-900" />Completed</span>

      </div>
    </Card></div>
  </Page>;
}
