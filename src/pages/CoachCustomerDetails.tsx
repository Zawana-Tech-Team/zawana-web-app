import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Layers, Mail, Phone, Timer } from 'lucide-react';
import { get } from '../api';
import { Page, Button, Empty } from '../components/UI';
import { SegmentedControl } from '../components/Interactions';
import { PortalSummaryCards } from '../components/portal/PortalSummaryCards';
import { BookingStatusBadge } from '../components/BookingStatusBadge';
import { HistoryPagination } from '../components/member-booking/HistoryPagination';
import { useBookingRevision } from '../hooks/useBookingRevision';
import { formatBookingDate } from '../utils/bookingDates';
import { customerEmailLink, customerPhoneLink } from '../utils/customerContact';
import './coach-customer-details.css';

type Session = {id:string;kind:string;title:string;date:string;time:string;status:string;location:string;court:{name:string}|null;attendance:{status:string}|null};
type CourseRecord = {id:string;title:string;category:string|null;totalSessions:number;completedSessions:number;remainingSessions:number;status:string};
type RecordData = {
  customer:{id:string;name:string;phone:string|null;email:string|null;avatar:string|null;createdAt:string;sessionCount:number;remainingSessions:number;completedSessions:number;customerStatus:string};
  sessions:Session[]; upcoming:Session[]; upcomingCount:number; courseRecords:CourseRecord[];
  attendance:{id:string;status:string;checkedInAt:string;booking:{id:string;title:string;date:string;time:string}}[];
  training:{id:string;date:string;startTime:string;endTime:string;status:string;notes:string|null}[];
  pagination:{total:number;totalPages:number};
};
type Tab = 'overview' | 'sessions' | 'attendance' | 'notes';
const sessionLink = (session:Session) => session.kind === 'private_course' ? `/coach/bookings?booking=${encodeURIComponent(session.id)}` : '/coach/training';

function SessionRecords({sessions}:{sessions:Session[]}) {
  return <ul className="customer-session-list">{sessions.map(session => <li key={session.id}>
    <div className="customer-session-date"><CalendarDays size={17} aria-hidden="true"/><span>{formatBookingDate(session.date)}</span></div>
    <div className="customer-session-main"><Link to={sessionLink(session)}>{session.title}</Link><p>{session.time}</p><small>{session.court?.name || session.location}</small></div>
    <BookingStatusBadge status={session.status}/>
  </li>)}</ul>;
}

function CourseRecords({courses}:{courses:CourseRecord[]}) {
  return <div className="customer-course-grid">{courses.map(course => <article className="customer-course-card" key={course.id}>
    <header><div><p className="customer-overline">{course.category || 'Category not recorded'}</p><h3>{course.title}</h3></div><span className="customer-status" data-status={course.status}>{course.status}</span></header>
    <dl className="customer-course-counts"><div><dt>Booked</dt><dd>{course.totalSessions}</dd></div><div><dt>Completed</dt><dd>{course.completedSessions}</dd></div><div><dt>Remaining</dt><dd>{course.remainingSessions}</dd></div></dl>
    {course.totalSessions > 0 && <><progress aria-label={`Completed booked sessions for ${course.title}`} value={course.completedSessions} max={course.totalSessions}/><p className="customer-progress-note">{course.completedSessions} of {course.totalSessions} booked sessions completed</p></>}
    <dl className="customer-course-dates"><div><dt>Activation date</dt><dd>Not tracked</dd></div><div><dt>Expiration date</dt><dd>Not tracked</dd></div></dl>
  </article>)}</div>;
}

export default function CoachCustomerDetails() {
  const {customerId} = useParams(), revision = useBookingRevision();
  const [data,setData] = useState<RecordData|null>(null), [page,setPage] = useState(1);
  const [loading,setLoading] = useState(true), [error,setError] = useState(''), [retry,setRetry] = useState(0);
  const [tab,setTab] = useState<Tab>('overview');
  useEffect(() => {setPage(1);setTab('overview');},[customerId]);
  useEffect(() => {
    let live = true; setLoading(true); setError('');
    void get<RecordData>(`/coach/customers/${encodeURIComponent(customerId || '')}?page=${page}`)
      .then(value => {if(live)setData(value);})
      .catch((e:unknown) => {if(live)setError(e instanceof Error ? e.message : 'Could not load customer.');})
      .finally(() => {if(live)setLoading(false);});
    return () => {live = false;};
  },[customerId,page,revision,retry]);
  const phone = customerPhoneLink(data?.customer.phone), email = customerEmailLink(data?.customer.email);
  const activeCourses = data?.courseRecords.filter(course => course.status === 'Active') || [];
  const pastCourses = data?.courseRecords.filter(course => course.status !== 'Active') || [];
  return <Page title="Customer details" eyebrow="Coach Portal"><div className="customer-detail" aria-busy={loading}>
    <Link className="customer-back" to="/coach/clients">← Customers</Link>
    {error ? <div role="alert" className="customer-detail-error"><p>{error}</p><Button variant="secondary" onClick={() => setRetry(value=>value+1)}>Retry customer</Button></div> : loading ? <p role="status">Loading customer record…</p> : data && <>
      <section className="customer-profile-header" aria-label="Customer profile">
        <div className="customer-avatar">{data.customer.avatar ? <img src={data.customer.avatar} alt=""/> : data.customer.name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()}</div>
        <div className="customer-profile-identity"><p className="customer-overline">Customer record</p><div className="customer-name-line"><h2>{data.customer.name}</h2><span className="customer-status" data-status={data.customer.customerStatus}>{data.customer.customerStatus}</span></div>
          <p className="customer-since">Customer since {new Date(data.customer.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Yangon',month:'long',year:'numeric'})}</p>
          <div className="customer-contact">{phone && <a href={phone}><Phone size={14} aria-hidden="true"/>{data.customer.phone}</a>}{email && <a href={email}><Mail size={14} aria-hidden="true"/>{data.customer.email}</a>}{!phone && !email && <span>No contact details recorded</span>}</div>
        </div>
        <div className="customer-profile-actions">{phone && <a className="customer-primary-action" href={phone}>Call customer</a>}<button type="button" onClick={()=>setTab('sessions')}>View sessions</button></div>
      </section>
      <PortalSummaryCards label="Customer session overview" metrics={[
        {label:'Remaining sessions',value:data.customer.remainingSessions,icon:Timer,tone:'primary',note:'Confirmed booked sessions'},
        {label:'Completed sessions',value:data.customer.completedSessions,icon:CheckCircle2,tone:'success',note:'Recorded as completed'},
        {label:'Active packages',value:activeCourses.length,icon:Layers,note:'Courses with confirmed sessions'},
        {label:'Upcoming sessions',value:data.upcomingCount,icon:CalendarDays,note:data.upcoming[0]?`Next · ${formatBookingDate(data.upcoming[0].date)}`:'No confirmed sessions ahead'},
      ]}/>
      <SegmentedControl label="Customer record sections" value={tab} onChange={setTab} options={[{value:'overview',label:'Packages'},{value:'sessions',label:'Sessions'},{value:'attendance',label:'Attendance'},{value:'notes',label:'Training notes'}]}/>
      <section className="customer-detail-panel" aria-label={`${tab} records`}>
        {tab === 'overview' && <>
          <header className="customer-section-heading"><div><p className="customer-overline">Course overview</p><h2>Active private courses</h2></div><span>{activeCourses.length} active</span></header>
          <p className="customer-section-note">Counts reflect assigned bookings. Private courses do not track package activation, expiry dates or unused credits.</p>
          {activeCourses.length ? <CourseRecords courses={activeCourses}/> : <Empty title="No active private courses" body="Confirmed course bookings will appear here."/>}
          {pastCourses.length > 0 && <details className="customer-package-history"><summary>Package history · {pastCourses.length}</summary><CourseRecords courses={pastCourses}/></details>}
          <div className="customer-section-heading customer-next-heading"><h2>Upcoming training sessions</h2><button type="button" onClick={()=>setTab('sessions')}>View all sessions →</button></div>
          {data.upcoming.length ? <SessionRecords sessions={data.upcoming.slice(0,3)}/> : <p className="customer-empty">No upcoming confirmed sessions.</p>}
        </>}
        {tab === 'sessions' && <>
          <header className="customer-section-heading"><h2>Session history & upcoming sessions</h2><span>{data.customer.sessionCount} assigned</span></header>
          <SessionRecords sessions={data.sessions}/>
          <HistoryPagination page={page} totalPages={data.pagination.totalPages} total={data.pagination.total} pageSize={20} noun="sessions" label="Customer session pages" onPage={setPage}/>
        </>}
        {tab === 'attendance' && <>
          <header className="customer-section-heading"><h2>Attendance records</h2><span>Latest 50 records</span></header>
          {data.attendance.length ? <ul className="customer-attendance-list">{data.attendance.map(row=><li key={row.id}><div><strong>{row.booking.title}</strong><p>{formatBookingDate(row.booking.date)} · {row.booking.time}</p></div><span className="customer-status" data-status={row.status}>{row.status.replaceAll('_',' ')}</span></li>)}</ul> : <Empty title="No attendance recorded" body="Recorded attendance for your assigned bookings will appear here."/>}
        </>}
        {tab === 'notes' && <>
          <header className="customer-section-heading"><h2>Recent training records</h2><Link to="/coach/training">Open training records →</Link></header>
          <p className="customer-section-note">Latest 20 training records assigned to you.</p>
          {data.training.length ? <ul className="customer-note-list">{data.training.map(session=><li key={session.id}><div className="customer-note-heading"><strong>{formatBookingDate(session.date)}</strong><span>{session.startTime}–{session.endTime} · {session.status.replaceAll('_',' ')}</span></div><p>{session.notes || 'No training notes recorded for this session.'}</p></li>)}</ul> : <Empty title="No training records yet" body="Notes from your assigned training sessions will appear here."/>}
        </>}
      </section>
    </>}
  </div></Page>;
}
