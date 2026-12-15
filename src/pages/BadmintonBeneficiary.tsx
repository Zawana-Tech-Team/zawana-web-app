import type { PackagePurchaser } from '../types/badminton';
import { BadmintonPackageRenewal } from '../components/badminton/BadmintonPackageRenewal';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get } from '../api';
import { useAuth } from '../context/AuthContext';
import { Page } from '../components/UI';
import { bookingClock } from '../utils/bookingTime';
import '../components/badminton/badminton-cart.css';

type Data = { purchasers:PackagePurchaser[];name: string; purchaser: { name: string; phone: string } | null; packages: { purchasedBy:PackagePurchaser|null;categoryCode:string|null;renewal:{id:string}|null;id: string; packageName: string; sessionsRemaining: number; sessionsTotal: number; startDate: string; expiryDate: string; status: string; renewalOfId: string | null }[]; attendance: { id: string; enrollmentId: string; date: string; time: string; status: string; sessionsUsed: number }[]; payments: { resourceType:string|null;id: string; date: string; item: string; finalAmount: number; paymentMethod: string }[] };
export function BadmintonBeneficiary() {
  const { id } = useParams(), { user } = useAuth();
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const personId = id === 'self' ? user?.id : id;
  useEffect(() => { let live = true; setData(null); setError(''); if (personId) void get<Data>(`/badminton/beneficiaries/people/${encodeURIComponent(personId)}`).then(value => { if (live) setData(value); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [personId, retry]);
  const [renewing,setRenewing]=useState<Data['packages'][number]|null>(null);
  const today = bookingClock().date;
  const active = data?.packages.filter(row => row.status === 'active' && row.startDate <= today && row.expiryDate >= today && row.sessionsRemaining > 0) || [];
  const visits = data?.attendance.filter(row => ['present', 'late'].includes(row.status)) || [];
  const back = user?.role === 'member' ? '/membership' : user?.role === 'admin' ? '/admin/attendance' : '/badminton-fo/check-in?tab=manual';
  return <Page title={data?.name || 'Customer attendance'} eyebrow="Badminton beneficiary"><Link to={back} className="text-sm underline">← Back</Link>{error ? <p role="alert">{error} <button onClick={() => setRetry(value => value + 1)}>Retry</button></p> : !data ? <p role="status">Loading customer history…</p> : <div className="beneficiary-page mt-6 space-y-7">
    <section><h2 className="font-semibold">{active.length ? 'Active' : 'Inactive'}</h2><dl className="beneficiary-purchaser"><dt>Purchased By</dt><dd>{data.purchasers?.length===1&&data.packages.every(row=>row.purchasedBy?.id===data.purchasers[0].id)?data.purchasers[0].name:data.purchasers?.length?'Varies by package — see below':'Not recorded'}</dd></dl><p className="text-sm">{visits.length} {visits.length===1?'session':'sessions'} attended · {active.reduce((sum, row) => sum + row.sessionsRemaining, 0)} sessions remaining · Last attendance: {visits[0] ? `${visits[0].date} ${visits[0].time}` : 'None'}</p>{user?.role === 'member' && <Link to={`/check-in?beneficiary=${encodeURIComponent(personId === user.id ? '' : personId || '')}`} className="text-sm underline">Check in this beneficiary</Link>}</section>
    {renewing&&<BadmintonPackageRenewal enrollmentId={renewing.id} categoryCode={renewing.categoryCode} customer={data.name} onClose={()=>setRenewing(null)} onRenewed={()=>{setRenewing(null);setRetry(value=>value+1);}}/>}
    <section><h2 className="font-semibold">Packages &amp; renewal history</h2>{data.packages.map(row => <article className="beneficiary-record" key={row.id}><h3>{row.packageName} · {active.some(item => item.id === row.id) ? 'Active' : row.expiryDate<today?'Expired':row.renewal?'Renewed':row.sessionsRemaining<=0?'Exhausted':'Inactive'}</h3><dl className="beneficiary-purchaser"><dt>Purchased By</dt><dd>{row.purchasedBy?.name||'Not recorded'}</dd></dl><p className="text-sm">{row.sessionsRemaining} / {row.sessionsTotal} sessions · {row.startDate} – {row.expiryDate}{row.renewalOfId && ' · Renewed package'}</p>{!row.renewal&&user?.role!=='member'&&<button className="mt-2 text-sm underline" onClick={()=>setRenewing(row)}>Renew package</button>}</article>)}</section>
    <section><h2 className="font-semibold">Attendance history</h2>{data.attendance.length ? data.attendance.map(row => <article className="beneficiary-record text-sm" key={row.id}><h3>{data.name}</h3><p>{row.date} · {row.time} · {row.status}</p><p>{data.packages.find(pkg => pkg.id === row.enrollmentId)?.packageName} · {row.sessionsUsed} {row.sessionsUsed===1?'session':'sessions'} used</p></article>) : <p>No attendance recorded.</p>}</section>
    <section><h2 className="font-semibold">Payment history</h2>{data.payments.map(row => <article className="beneficiary-record text-sm" key={row.id}><p>{row.date} · {row.paymentMethod} · {row.resourceType==='badminton_order'?'Order total: ':''}{row.finalAmount.toLocaleString()} MMK</p><p>{row.item}</p><p>Reference: {row.id}</p></article>)}</section>
  </div>}</Page>;
}
