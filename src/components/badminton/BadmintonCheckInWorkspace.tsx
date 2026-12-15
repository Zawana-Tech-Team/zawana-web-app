import { useAuth } from '../../context/AuthContext';
import { BadmintonPurchaseActivation } from './BadmintonPurchaseActivation';
import { observeBadmintonRoster } from '../../services/badmintonRosterSync';
import type { BadmintonInactiveReason } from '../../../backend/src/domain/badmintonCustomerStatus';
import { PackagePaymentHistory } from './PackagePaymentHistory';
import { Select } from '../Select';
import { BadmintonPackageRenewal } from './BadmintonPackageRenewal';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, ChevronRight, CircleAlert, Search, UsersRound, RefreshCw } from 'lucide-react';
import { get, post } from '../../api';
import { useBookingClock } from '../../hooks/useBookingClock';
import { formatBookingDate } from '../../utils/bookingDates';
import { SegmentedControl } from '../Interactions';
import { QrDesk } from '../QrDesk';
import { Button } from '../UI';
import { DeskDialog } from '../court-desk/DeskDialog';
import { HistoryPagination } from '../member-booking/HistoryPagination';
import './badminton-check-in.css';

type PackageEntry = { id: string; packageName: string; categoryCode: string | null; categoryName: string; sessionsRemaining: number; expiryDate: string | null; kind: 'enrollment' | 'purchase'; purchaseId: string | null; canActivate: boolean; canRenew: boolean; activationAmount: number | null; inactiveReason: BadmintonInactiveReason | null; eligible: boolean; checkedInToday: boolean };
type Student = { id: string; name: string; purchaserName?: string|null; phone: string; packages: PackageEntry[]; lastActiveDate: string | null; neverActivated: boolean; lastAttendanceDate: string | null; daysSinceExpiration: number | null };
type Roster = { date: string; totalActiveStudents: number; totalInactiveStudents: number; categories: { code: string; name: string }[]; total: number; page: number; pageSize: number; totalPages: number; rows: Student[] };
const dateLabel = (date: string) => formatBookingDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, 'en-GB');

function ManualCheckIn() {
  const {user}=useAuth();
  const now = useBookingClock();
  const [search, setSearch] = useState(''), [category, setCategory] = useState(''), [page, setPage] = useState(1), [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; countKey: string; data: Roster } | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [selected, setSelected] = useState<{ student: Student; entry: PackageEntry } | null>(null), [busy, setBusy] = useState(false), [actionError, setActionError] = useState(''), [notice, setNotice] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active'), [sort, setSort] = useState('recent'), [expiredDays, setExpiredDays] = useState('0');
  const [activation, setActivation] = useState<{ student: Student; entry: PackageEntry } | null>(null);
  const [renewal, setRenewal] = useState<{ student: Student; entry: PackageEntry } | null>(null);
  const requestKey = useRef('');
  const lock = useRef(false);
  useEffect(() => observeBadmintonRoster(() => setReload(value => value + 1)), []);
  const key = JSON.stringify([now.date, search, category, page, status, sort, expiredDays]);
  const countKey = JSON.stringify([now.date, search.trim(), category, expiredDays]);
  useEffect(() => {
    let live = true; setLoading(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: search.trim(), category, status, sort, expiredDays, page: String(page), pageSize: '20' });
      void get<Roster>(`/badminton/check-in-students?${params}`).then(data => { if (live) { setResult({ key, countKey, data }); setError(''); } })
        .catch((cause: Error) => { if (live) setError(cause.message || 'Could not load customers.'); })
        .finally(() => { if (live) setLoading(false); });
    }, search ? 250 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key, now.date, search, category, page, reload, status, sort, expiredDays, countKey]);
  const data = result?.key === key && result.data.date === now.date ? result.data : null;
  const summary = result?.countKey === countKey && result.data.date === now.date ? result.data : null;
  const choose = (student: Student, entry: PackageEntry) => { requestKey.current = crypto.randomUUID(); setActionError(''); setSelected({ student, entry }); };
  const checkIn = async () => {
    if (!selected || lock.current) return;
    lock.current = true; setBusy(true); setActionError('');
    try {
      const saved = await post<{ categoryCode: string; enrollment: { sessionsRemaining: number } }>('/badminton/check-ins', { enrollmentId: selected.entry.id, requestKey: requestKey.current });
      setNotice(`${selected.student.name} checked in · ${selected.entry.categoryName} · ${saved.enrollment.sessionsRemaining} sessions left.`);
      setSelected(null); setLoading(true); setReload(value => value + 1);
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Check-in failed.'); setReload(value => value + 1); }
    finally { lock.current = false; setBusy(false); }
  };
  return <section className="manual-check-in" aria-label="Manual package check-in" aria-busy={loading}>
    <div className="check-in-categories" role="group" aria-label="Customer package validity">
      {(['active', 'inactive'] as const).map(value => <button key={value} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); setExpiredDays('0'); setRenewal(null); setActivation(null); }}><UsersRound size={19} aria-hidden="true"/><span>{value === 'active' ? 'Active' : 'Inactive'}</span><strong>{summary ? value === 'active' ? summary.totalActiveStudents : summary.totalInactiveStudents : '—'}</strong></button>)}
    </div>
    <div className="mb-4 flex flex-wrap gap-3"><label>Package category<Select aria-label="Package category" value={category} onChange={event => { setCategory(event.target.value); setPage(1); }}><option value="">All Categories</option>{result?.data.categories.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</Select></label>{status === 'inactive' && <><label>Last active order<Select value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="recent">Most recent first</option><option value="oldest">Longest inactive first</option></Select></label><label>Expired for<Select value={expiredDays} onChange={event => { setExpiredDays(event.target.value); setPage(1); }}><option value="0">Any duration</option><option value="30">30+ days</option><option value="90">90+ days</option></Select></label></>}</div>
    {activation && activation.entry.purchaseId && activation.entry.activationAmount !== null && <BadmintonPurchaseActivation purchaseId={activation.entry.purchaseId} customer={activation.student.name} packageName={activation.entry.packageName} amount={activation.entry.activationAmount} onClose={() => setActivation(null)} onActivated={() => { setActivation(null); setReload(value => value + 1); setNotice('Purchase activated. Customer status and counts refreshed.'); }}/>}
    {renewal && <BadmintonPackageRenewal enrollmentId={renewal.entry.id} categoryCode={renewal.entry.categoryCode} customer={renewal.student.name} onClose={() => setRenewal(null)} onRenewed={() => { setRenewal(null); setReload(value => value + 1); setNotice('Package renewed. Customer activity and balances refreshed.'); }}/>}
    <div className="manual-check-in-tools"><label><Search size={17} aria-hidden="true"/><input aria-label="Search customers" placeholder="Find a customer by name or phone" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/></label><Button variant="secondary" disabled={loading} onClick={() => setReload(value => value + 1)}><RefreshCw size={15} aria-hidden="true"/>Refresh students</Button>{(search || category) && <Button variant="ghost" onClick={() => { setSearch(''); setCategory(''); setPage(1); }}>Clear filters</Button>}</div>
    {notice && <div role="status" className="manual-check-in-success"><CheckCircle2 size={18} aria-hidden="true"/><p>{notice}</p><Button variant="ghost" onClick={() => setNotice('')}>Dismiss</Button></div>}
    {error && <div role="alert" className="manual-check-in-error"><CircleAlert size={18} aria-hidden="true"/><p>{error}</p><Button variant="secondary" onClick={() => setReload(value => value + 1)}>Retry students</Button></div>}
    {!data && loading ? <p role="status" className="manual-check-in-empty">Loading customers…</p> : data?.rows.length ? <div className="manual-check-in-list">{data.rows.map(student => <article key={student.id} aria-label={`Student ${student.name}`}>
      <header><span className="manual-check-in-avatar" aria-hidden="true">{student.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}</span><div><h2><Link className="underline" to={`${user?.role==='admin'?'/admin':'/badminton-fo'}/customers/${encodeURIComponent(student.id)}`}>{student.name}</Link></h2>{student.purchaserName&&student.purchaserName!==student.name&&<p>Purchased by {student.purchaserName}</p>}{student.phone && <p><a href={`tel:${student.phone.replace(/[^+0-9]/g, '')}`} aria-label={`Contact customer ${student.name} at ${student.phone}`} className="font-semibold underline underline-offset-4">{student.phone}</a></p>}<p>Last attendance: {student.lastAttendanceDate ? dateLabel(student.lastAttendanceDate) : 'No attendance recorded'}</p>{status === 'inactive' && <p className="font-semibold">Last active: {student.neverActivated ? 'Never Activated' : student.lastActiveDate ? dateLabel(student.lastActiveDate) : 'Not recorded in historical data'}{student.daysSinceExpiration !== null && ` · ${student.daysSinceExpiration} days since expiration`}</p>}</div></header>
      <ul>{student.packages.map(entry => <li key={entry.id}><div className="manual-check-in-package"><span>{entry.categoryName}</span><h3>{entry.packageName}</h3><p><CalendarDays size={13} aria-hidden="true"/>{entry.expiryDate ? `Package expires ${dateLabel(entry.expiryDate)}` : 'Validity begins on activation'}</p>{entry.inactiveReason && <p className="manual-check-in-reason">{entry.inactiveReason}</p>}{entry.kind === 'enrollment' && <PackagePaymentHistory enrollmentId={entry.id}/>}</div><div className="manual-check-in-balance"><strong>{entry.sessionsRemaining}</strong><span>{entry.kind === 'purchase' ? 'sessions on activation' : 'sessions left'}</span></div><div className="flex flex-wrap items-center gap-2">{status === 'active' && entry.checkedInToday && <span className="text-xs text-zawana-500">Attended today · another visit allowed</span>}{status === 'active' && <Button disabled={loading || busy || !entry.eligible} aria-label={`Check in ${student.name} · ${entry.categoryName}`} onClick={() => choose(student, entry)}>Check in<ChevronRight size={14} aria-hidden="true"/></Button>}{entry.canActivate && <Button variant="secondary" onClick={() => { setRenewal(null); setActivation({ student, entry }); }}>Activate package</Button>}{status === 'inactive' && entry.canRenew && <Button variant="secondary" onClick={() => { setActivation(null); setRenewal({ student, entry }); }}>Renew package</Button>}{status === 'inactive' && !entry.canActivate && !entry.canRenew && <span className="text-xs text-zawana-500">Activation needs staff review</span>}</div></li>)}</ul>
    </article>)}</div> : !loading && !error && <div className="manual-check-in-empty"><UsersRound size={30} strokeWidth={1.4} aria-hidden="true"/><h2>{search || category ? 'No matching students' : `No ${status} customers`}</h2><p>{search || category ? 'Choose another category or search again.' : status === 'active' ? 'Customers with an activated, unexpired package and sessions remaining will appear here.' : 'Customers with previous packages but no usable active package will appear here.'}</p></div>}
    {data && <HistoryPagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} noun="students" label="Manual check-in pagination" disabled={loading} onPage={setPage}/>}
    {selected && <DeskDialog title="Confirm check-in" heading={selected.student.name} size="compact" onClose={() => { if (!busy) setSelected(null); }} busy={busy} cancelLabel="Cancel" actions={<Button disabled={busy} loading={busy} onClick={() => void checkIn()}>Confirm check-in</Button>}>
      <div className="manual-check-in-confirm"><span>{selected.entry.categoryName}</span><h3>{selected.entry.packageName}</h3><p>One session will be used for today’s check-in.</p><div><strong>{selected.entry.sessionsRemaining}</strong><ChevronRight size={20} aria-hidden="true"/><strong>{Math.max(0, selected.entry.sessionsRemaining - 1)}</strong><span>sessions remaining</span></div></div>
      {actionError && <p role="alert" className="manual-check-in-error">{actionError}</p>}
    </DeskDialog>}
  </section>;
}

export function BadmintonCheckInWorkspace() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'manual' ? 'manual' : 'qr';
  return <div className="badminton-check-in-workspace"><SegmentedControl label="Check-in method" value={tab} onChange={value => { const next = new URLSearchParams(params); next.set('tab', value); setParams(next); }} options={[{ value: 'qr', label: 'QR Generation' }, { value: 'manual', label: 'Manual Check-in' }]}/>{tab === 'qr' ? <QrDesk compact/> : <ManualCheckIn/>}</div>;
}
