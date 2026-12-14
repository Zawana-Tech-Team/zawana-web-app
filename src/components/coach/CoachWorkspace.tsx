import { useOperationalActions } from '../../context/OperationalActionsContext';
import { ActionRequiredIndicator } from '../operational-actions/OperationalActionUI';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock3, CheckCircle2, Users, Wallet } from 'lucide-react';
import { get } from '../../api';
import { useBookingRevision } from '../../hooks/useBookingRevision';
import { useBookingClock } from '../../hooks/useBookingClock';
import { bookingStart } from '../../utils/bookingTime';
import { shiftDateKey } from '../../utils/bookingDates';
import { Button, Card } from '../UI';
import { PortalSummaryCards } from '../portal/PortalSummaryCards';
import { BookingStatusBadge } from '../BookingStatusBadge';
import { calendarEvents, key, at, monday, clock, type CalendarData, type Booking } from './calendarModel';
import './coach-workspace.css';

export function CoachWorkspace() {
  const { counts, loading: actionsLoading, error: actionsError } = useOperationalActions();
  const revision = useBookingRevision(), now = useBookingClock(), date = now.date;
  const weekStart = key(monday(at(date))), weekEnd = shiftDateKey(weekStart, 6);
  const [data, setData] = useState<CalendarData | null>(null);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    void get<CalendarData>(`/coach/calendar?start=${weekStart}&end=${shiftDateKey(date, 7)}`)
      .then(calendar => { if (live) { setData(calendar); setError(''); } })
      .catch(() => { if (live) setError('Your schedule could not refresh. Check your connection and retry.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [revision, date, weekStart, retry]);
  const events = useMemo(() => data ? calendarEvents(data) : [], [data]);
  const todayEvents = events.filter(row => row.date === date && !['cancelled', 'blocked', 'off-duty'].includes(row.tone));
  const scheduled = todayEvents.filter(row => row.tone !== 'pending');
  const next = todayEvents.find(row => row.end > now.minute);
  const sessions = [...(data?.bookings || [])].sort((a,b) => a.date.localeCompare(b.date) || bookingStart(a.time) - bookingStart(b.time));
  const upcoming = sessions.filter(row => row.date > date && row.status === 'CONFIRMED').slice(0,5);
  const available = !!data && !error && !loading;
  const list = (items: Booking[]) => items.map(row => <li key={row.id} className="coach-session">
    <div><strong>{row.time}</strong><p>{row.user?.name || 'Member'} · {row.title}</p><small>{row.date} · {row.court?.name || row.location}</small></div>
    <span><BookingStatusBadge status={row.status}/><ActionRequiredIndicator bookingId={row.id}/></span>
  </li>);
  return <div className="coach-workspace">
    {error && <p role="alert" className="coach-workspace-error">{error}<Button variant="secondary" onClick={() => setRetry(value => value+1)}>Retry</Button></p>}
    {!data && !error && <p role="status">Loading your schedule and requests…</p>}
    <section className="coach-dashboard-summary" aria-label="Coaching summary" aria-busy={loading}>
      <PortalSummaryCards label="Your coaching overview" metrics={[
        {label:"Today's sessions",value:available ? `${todayEvents.length} sessions` : '—',icon:Clock3,tone:'primary',note:available ? `${(scheduled.reduce((sum,row) => sum+row.end-row.start,0)/60).toLocaleString()} scheduled hours` : 'Your coaching schedule',action:{href:'/coach/schedule?view=day&date=today',label:"View today's schedule"}},
        {label:'Confirmed this week',value:available ? `${events.filter(row => row.date >= weekStart && row.date <= weekEnd && row.tone === 'booked').length} sessions` : '—',icon:CheckCircle2,note:'This calendar week · Yangon time'},
        {label:'Pending requests',value:actionsLoading || actionsError ? '—' : `${counts.coachRequests} awaiting action`,icon:CalendarDays,tone:'warning',note:<Link to="/coach/bookings">Review requests</Link>},
        {label:'Next up',value:<span className="coach-summary-next">{available ? next ? `${clock(next.start)} · ${next.title}` : 'Room for your next session' : '—'}</span>,icon:CalendarDays,note:available ? next?.subtitle || 'Your upcoming activities appear here.' : 'Your next activity today'},
      ]}/>
    </section>
    <Card className="coach-workspace-upcoming"><header><h2>Next seven days</h2><CalendarDays size={21} strokeWidth={1.5} aria-hidden="true"/></header>{data && (upcoming.length ? <ul>{list(upcoming)}</ul> : <p className="coach-workspace-empty">No upcoming confirmed sessions. Approved bookings will appear here.</p>)}</Card>
    <nav className="coach-workspace-links" aria-label="Coach shortcuts"><Link to="/coach/clients"><Users size={18} aria-hidden="true"/>Your customers</Link><Link to="/coach/finance"><Wallet size={18} aria-hidden="true"/>Private-course finance</Link></nav>
  </div>;
}
