import { categoryLabel } from '../components/BadmintonCategoryField';
import { MemberAttendanceHistory } from '../components/member-booking/MemberAttendanceHistory';
import { HistoryPagination } from '../components/member-booking/HistoryPagination';
import { AttendanceRecordFilters } from '../components/AttendanceRecordFilters';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Download, RefreshCw, Search } from 'lucide-react';
import { SegmentedControl } from '../components/Interactions';
import { AttendanceStatus } from '../components/AttendanceStatus';
import { get, API_BASE_URL, getToken } from '../api';
import { AttendanceList } from '../components/AttendanceList';
import { AttendanceDetail, type AttendanceRow } from '../components/AttendanceDetail';
import { useAuth } from '../context/AuthContext';
import { bookingClock, bookingStart } from '../utils/bookingTime';
import './attendance.css';

type Record = AttendanceRow;
const dateLabel = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'Asia/Yangon' }).format(new Date(`${date}T12:00:00Z`));
const clock = (value: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Yangon', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const endOfMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5,7)), 0)).toISOString().slice(0,10);
const pageSize = 20;

export default function Attendance() {
  const {user}=useAuth();
  return user?.role==='member'?<MemberAttendanceHistory key={user.id}/>:<StaffAttendance/>;
}

function StaffAttendance() {
  const { user } = useAuth();
  const today = bookingClock().date;
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [records, setRecords] = useState<Record[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [detail, setDetail] = useState<Record | null>(null);
  const [version, setVersion] = useState(0);
  const [view,setView]=useState<'calendar'|'records'>('calendar');
  const [recordFrom, setRecordFrom] = useState(`${today.slice(0,7)}-01`);
  const [recordTo, setRecordTo] = useState(endOfMonth(today.slice(0,7)));
  const [pageNumber, setPageNumber] = useState(1);
  const [exporting,setExporting]=useState(false);
  const attendanceQuery = new URLSearchParams({ month,
    from: view === 'records' ? recordFrom : `${month}-01`,
    to: view === 'records' ? recordTo : endOfMonth(month),
  }).toString();
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setRecords([]);
    get<{ records: Record[] }>(`/attendance?${attendanceQuery}`).then(data => {
      if (active) { setRecords(data.records); setPageNumber(current => Math.min(current, Math.max(1, Math.ceil(data.records.length / pageSize)))); }
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attendanceQuery, version]);
  useEffect(() => {
    const refresh = () => setVersion(v => v + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const filtered = useMemo(() => records.filter(record =>
    (!categoryFilter || record.categoryCode === categoryFilter) &&
    `${record.name} ${record.memberId} ${record.title} ${record.package?.name || ''} ${record.categoryCode || ''}`.toLowerCase().includes(query.toLowerCase().trim()),
  ), [records, query, categoryFilter]);
  const sortedRecords = useMemo(() => [...filtered].sort((a,b) => b.date.localeCompare(a.date) || (bookingStart(b.time) || 0) - (bookingStart(a.time) || 0) || b.id.localeCompare(a.id)), [filtered]);
  const totalPages = Math.max(1, Math.ceil(sortedRecords.length / pageSize));
  const page = Math.min(pageNumber, totalPages);
  const pageRecords = sortedRecords.slice((page - 1) * pageSize, page * pageSize);
  const counts = useMemo(() => {
    const result = new Map<string, { present: number; other: number }>();
    for (const record of filtered) {
      const entry = result.get(record.date) || { present: 0, other: 0 };
      if (record.status === 'present' || record.status === 'late') entry.present++; else entry.other++; result.set(record.date, entry);
    }
    return result;
  }, [filtered]);
  const dayRecords = filtered.filter(record => record.date === selected);
  const present = filtered.filter(record => record.status === 'present' || record.status === 'late');
  const first = new Date(`${month}-01T12:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const changeMonth = (amount: number) => {
    const next = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + amount, 1)).toISOString().slice(0, 7);
    setPageNumber(1); setMonth(next); setSelected(`${next}-01`);
  };
  const exportCsv = async () => {
    if(exporting)return;setExporting(true);setError('');
    const params = new URLSearchParams({ month, export: 'csv', q: query, categoryCode: categoryFilter });
    if (view === 'records') { params.set('from', recordFrom); params.set('to', recordTo); }
    try {
      const response = await fetch(`${API_BASE_URL}/attendance?${params}`, { headers: { Authorization: `Bearer ${getToken()}` }, credentials: 'include' });
      if (!response.ok) throw new Error('Attendance export failed. Refresh and try again.');
      const url = URL.createObjectURL(await response.blob()); const a = document.createElement('a'); a.href = url; a.download = `attendance-${view === 'records' ? `${recordFrom}-to-${recordTo}` : month}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Export failed.'); }
    finally{setExporting(false);}
  };
  const hasDateFilter = view === 'records' && (recordFrom !== `${month}-01` || recordTo !== endOfMonth(month));
  const hasFilters = !!categoryFilter || !!query.trim() || hasDateFilter;
  const clearFilters = () => { setPageNumber(1); setQuery(''); setCategoryFilter(''); setRecordFrom(`${month}-01`); setRecordTo(endOfMonth(month)); };
  const period = dateLabel(`${month}-01`, { month: 'long', year: 'numeric' });
  return <main className="attendance-page">
    <header className="attendance-header">
      <div><p className="attendance-eyebrow">Daily records</p><h1>Attendance</h1></div>
      <div className="attendance-header-actions">{user?.role==='admin'&&<button type="button" className="attendance-button" aria-label="Export filtered CSV" disabled={loading||exporting||filtered.length===0} onClick={()=>void exportCsv()}>{exporting?<RefreshCw size={15} className="animate-spin" aria-hidden="true"/>:<Download size={15} aria-hidden="true"/>}<span>{exporting?'Exporting…':'Export CSV'}</span></button>}<button className="attendance-button" onClick={() => setVersion(v => v + 1)} disabled={loading} aria-label="Refresh attendance"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true"/><span>Refresh</span></button></div>
    </header>
    <section className="attendance-stats" aria-label={view === 'records' ? 'Filtered attendance summary' : 'Monthly attendance summary'}>
      <div><span><Check size={16} aria-hidden="true"/> Check-ins</span><strong>{loading ? '—' : present.length}</strong></div>
      <div><span><CalendarDays size={16} aria-hidden="true"/> Sessions used</span><strong>{loading ? '—' : filtered.reduce((total, record) => total + (record.sessionsDeducted || 0), 0)}</strong></div>
    </section>
    <SegmentedControl label="Attendance view" className="attendance-view" value={view} onChange={next => { if (next === view) return; setPageNumber(1); if (next === 'records') { setRecordFrom(`${month}-01`); setRecordTo(endOfMonth(month)); } setView(next); }} options={[{value:'calendar',label:'Calendar'},{value:'records',label:'Records'}]}/>
    <div className="attendance-toolbar">
      <label className="attendance-search"><Search size={16} strokeWidth={1.5} /><input aria-label="Search attendance" placeholder="Search a student or package…" value={query} onChange={e => { setPageNumber(1); setQuery(e.target.value); }} /></label>
      <div className="attendance-toolbar-actions">
        {view === 'records' ? <AttendanceRecordFilters from={recordFrom} to={recordTo} category={categoryFilter} onDates={(from,to) => { setPageNumber(1); setRecordFrom(from); setRecordTo(to); }} onCategory={category => { setPageNumber(1); setCategoryFilter(category); }}/> : <label className="attendance-filter"><span className="sr-only">Category</span><select aria-label="Category filter" value={categoryFilter} onChange={e => { setPageNumber(1); setCategoryFilter(e.target.value); }}><option value="">All categories</option>{['FOUNDATION', 'SOCIAL', 'PATHWAY'].map(code => <option key={code} value={code}>{categoryLabel(code)}</option>)}</select></label>}
        {hasFilters && <button type="button" className="attendance-clear-filters" onClick={clearFilters}>Clear</button>}
      </div>
    </div>
    {detail && <AttendanceDetail record={detail} onClose={() => setDetail(null)} onChanged={() => setVersion(v => v + 1)} />}
    {error && <div className="attendance-error" role="alert">{error}<button onClick={() => setVersion(v => v + 1)}>Retry</button></div>}
    {view === 'calendar' ? <div className="attendance-period-bar"><h2>{period}</h2><div className="attendance-month-actions"><button aria-label="Previous month" onClick={() => changeMonth(-1)}><ChevronLeft size={19} aria-hidden="true"/></button><button onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>Today</button><button aria-label="Next month" onClick={() => changeMonth(1)}><ChevronRight size={19} aria-hidden="true"/></button></div></div> : <div className="attendance-period-bar"><h2>{recordFrom === recordTo ? dateLabel(recordFrom, {weekday:'short',day:'numeric',month:'short',year:'numeric'}) : `${dateLabel(recordFrom, {day:'numeric',month:'short',year:'numeric'})} – ${dateLabel(recordTo, {day:'numeric',month:'short',year:'numeric'})}`}</h2></div>}
    {view==='calendar'&&<div className="attendance-workspace" aria-busy={loading}>
      <section className="attendance-calendar" aria-label="Attendance calendar">
        <div className="attendance-weekdays" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day}>{day}</span>)}</div>
        <div className="attendance-days">{Array.from({ length: offset }, (_, i) => <div className="attendance-day attendance-day--blank" key={`blank-${i}`} />)}{Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`;
          const count = counts.get(date);
          return <button key={date} className={`attendance-day ${count?'has-records':''} ${selected === date ? 'is-selected' : ''} ${date === today ? 'is-today' : ''}`} onClick={() => setSelected(date)} aria-pressed={date === selected} aria-current={date===today?'date':undefined} aria-label={`${dateLabel(date, { day: 'numeric', month: 'long' })}, ${count?.present || 0} check-ins, ${count?.other || 0} other records`}><span>{i + 1}</span><div>{!loading && count && <><b>{count.present > 0 && <><i aria-hidden="true"/>{count.present}<span className="attendance-day-caption"> check-ins</span></>}</b>{count.other > 0 && <small>{count.other}<span className="attendance-day-caption"> other</span></small>}</>}</div></button>;
        })}</div>
        <footer><span><i aria-hidden="true"/> Checked in</span><span><i aria-hidden="true"/> Other records</span></footer>
      </section>
      <section className="attendance-agenda" aria-labelledby="attendance-day-title">
        <div className="attendance-agenda-heading"><h2 id="attendance-day-title">{dateLabel(selected, { weekday:'short',day: 'numeric', month: 'short',year:'numeric' })}</h2><span>{dayRecords.length} {dayRecords.length === 1 ? 'record' : 'records'}</span></div>
        {loading ? <div className="attendance-empty" role="status"><RefreshCw className="animate-spin" size={24} /><p>Loading attendance…</p></div> : error ? <div className="attendance-empty"><p>Attendance could not be loaded.</p></div> : dayRecords.length === 0 ? <div className="attendance-empty"><CalendarDays size={30} strokeWidth={1} /><h3>A clear day</h3><p>No attendance records{query ? ' match your search' : ' for this date'}.</p></div> : <div className="attendance-records">{dayRecords.map(record => <article key={`${record.kind}-${record.id}`} className="attendance-record">
          <div className="attendance-record-top"><AttendanceStatus status={record.status}/><span>{categoryLabel(record.categoryCode)}</span></div>
          <h3><button className="underline decoration-dotted underline-offset-4" onClick={() => setDetail(record)}>{record.name}</button></h3><p>{record.package?.name || record.title}</p>{record.coach && <p className="attendance-coach">Coach · {record.coach}</p>}
          <div className="attendance-record-time"><Clock3 size={14} /><span>{record.checkedInAt ? `Arrived ${clock(record.checkedInAt)}` : record.time}</span></div>
        </article>)}</div>}
      </section>
    </div>}
    {view==='records'&&<><AttendanceList records={pageRecords} total={filtered.length} loading={loading} error={records.length === 0 ? error : ''} filtered={hasFilters} onView={setDetail}/><HistoryPagination page={page} totalPages={totalPages} total={filtered.length} pageSize={pageSize} noun="records" label="Attendance records pagination" disabled={loading || !!error} onPage={setPageNumber}/></>}
    <p className="attendance-footnote">Attendance comes from package check-ins. Empty dates do not indicate absence. Times are shown in Yangon.</p>
  </main>;
}
