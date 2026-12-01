import { StaffBookingWorkspace } from '../components/court-desk/StaffBookingWorkspace';
import { StaffBookingView, staffBookingView } from '../components/court-desk/staffBookingPresentation';
import { POS } from '../components/store/StorePOS';
import { CafePOS } from '../components/cafe/CafePOS';
import { BadmintonCheckIn } from '../components/badminton/BadmintonPackageActivation';

import { money, today, Table, Cell, OpsModal, ConfirmDelete } from '../components/operations/OperationsPrimitives';
import { CoachBookings } from '../components/coach/CoachBookings';

import { usePersistentNotificationFeed } from '../hooks/usePersistentNotificationFeed';
import { markNotificationsRead } from '../services/notificationInbox';

import { BadmintonCheckInWorkspace } from '../components/badminton/BadmintonCheckInWorkspace';
import { BadmintonDashboard } from '../components/badminton/BadmintonDashboard';

import { AdminFinance } from '../components/AdminFinance';
import { ContentManagement } from '../components/ContentManagement';
import { BadmintonPackageDialog } from '../components/BadmintonPackageDialog';
import '../components/badminton-package-management.css';
import { HistoryPagination } from '../components/member-booking/HistoryPagination';
import { CoachWorkspace } from '../components/coach/CoachWorkspace';

import { PackageMembers } from '../components/PackageMembers';

import { useBookingRevision } from '../hooks/useBookingRevision';

import BadmintonTransactions from '../components/badminton/BadmintonTransactions';
import { NotificationInbox } from '../components/NotificationInbox';
import { usePaymentRevision } from '../hooks/usePaymentRevision';
import { startPayment } from '../services/paymentFlow';
import { BadmintonCategorySettings } from '../components/BadmintonCategoryField';

import { courtFloor } from '../components/court-desk/timetable';

import { SegmentedControl } from '../components/Interactions';
import { AnimatePresence } from 'framer-motion';

import { Select } from '../components/Select';
import { useState, useEffect } from 'react';

import { Link, useLocation } from 'react-router-dom';

import { Plus, Check, X, Search, Minus, ArrowRight, CalendarDays, UserPlus, PackagePlus, Pencil, MapPin, UsersRound, Wrench, Trash2, Edit3, RotateCcw, ClipboardList } from 'lucide-react';

import { Badge, Button, Card, Empty, Page, Pagination, Stat, Toast } from '../components/UI';

import { useOperations } from '../context/OperationsContext';

import { useAuth } from '../context/AuthContext';

import type { UserRole, Appointment, Transaction } from '../types';

import { get, post, patch } from '../api';

import { ImageUpload, mediaImageSrc } from '../components/ImageUpload';

import GymPrivateTraining from './GymPrivateTraining';
import GymPackageManager from './GymPackageManager';
import GymEnrollments from './GymEnrollments';
import { gymToday } from '../types/gym';

import CoachTraining from './CoachTraining';

export default function OperationsPage({ role }: { role: UserRole }) {
  const { pathname,search } = useLocation();
  const o = useOperations();

  const { user } = useAuth();

  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState('');
  const [rentalHolidayView, setRentalHolidayView] = useState(false);
  useEffect(() => { setRentalHolidayView(false); }, [pathname, search]);
  const rentalTab = staffBookingView(new URLSearchParams(search), 'availability');
  const bookingTab = rentalTab === 'availability' ? 'bookings' : rentalTab;
  const [noticeType, setNoticeType] = useState<'success' | 'error' | 'info'>('success');

  const [cart, setCart] = useState<{ id: string; name: string; price: number; qty: number }[]>([]);

  const [discount, setDiscount] = useState(0);


  const notify = (m: string, type: 'success' | 'error' | 'info' = 'success') => {
    setNotice(m);
    setNoticeType(type)
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer)
  }, [notice, noticeType]);

  useEffect(() => {
    const h = (e: Event) => notify((e as CustomEvent).detail || 'Done');
    window.addEventListener('zawana-toast', h);
    return () => window.removeEventListener('zawana-toast', h)
  }, []);

  const isAdmin = role === 'admin',
    isBad = role === 'badminton_fo',
    isGym = role === 'gym_fo',
    isClinic = role === 'clinic_fo',
    isStore = role === 'store_fo',
    isCafe = role === 'cafe_fo',
    isDoctor = role === 'doctor',
    isCoach = role === 'coach';

  const pathSegments = pathname.split('/').filter(Boolean);

  const view =
    pathSegments.length === 1 &&
    [
      'admin',
      'owner',
      'badminton-fo',
      'gym-fo',
      'clinic-fo',
      'store-fo',
      'cafe',
      'coach',
      'doctor'
    ].includes(pathSegments[0])
      ? 'dashboard'
      : pathSegments.at(-1) || 'dashboard';

  if (notice) {
    /* visible toast below */
  }

  const titleMap: Record<string, string> = {
    dashboard: 'Dashboard',
    'badminton-packages': 'Badminton packages',
    'gym-packages': 'Gym Package Management',
    coaches: 'Coach Management',
    courts: 'Court Rental Management',
    students: 'Students',
    finance: 'Finance',
    cms: 'Content Management',
    bookings: 'Court Bookings',
    packages: 'Badminton Packages',
    pos: 'Point of Sale',
    transactions: 'Transactions',
    'check-in': 'Membership Check-In',
    members: 'Members',
    memberships: 'Memberships',
    'private-training': 'Private Training','training': 'Gym Training',
    appointments: 'Appointments',
    patients: 'Patients',
    doctors: 'Doctors',
    schedule: 'Weekly Schedule',
    records: 'Customer Records',
    payments: 'Payments',
    products: 'Products',
    categories: 'Categories',
    inventory: 'Inventory','orders': 'Orders & Pay Later',
    menu: 'Menu','profile': 'Profile','availability': 'Availability',
    clients: 'Customers',
    notifications: 'Notifications'
  };

  let title = titleMap[view] || 'Operations';

  if (isDoctor || isCoach) title = titleMap[view] || 'Professional Dashboard';

  const commonTop = () => <AnimatePresence>{notice && <Toast message={notice} type={noticeType} onClose={() => setNotice('')} />}</AnimatePresence>;

  if (view === 'notifications')
    return <Page title={title} eyebrow={role.replace('_', ' ')} showTrail={!['admin','badminton_fo'].includes(role)}>
      {['admin','badminton_fo','coach'].includes(role) ? <NotificationInbox /> : <NotificationCenter role={role} />}
    </Page>;

  if ((isAdmin || role === 'owner') && view === 'dashboard')
    return <Page
      title="Zawana Business Overview"
      eyebrow={role === 'owner' ? 'Owner · All businesses' : 'Admin'}
    >
      <>
        {commonTop()}
        <DashboardStats />
        <AdminCommandCenter owner={role === 'owner'} />
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <RecentTransactions owner={role === 'owner'} />
          <OperationalAlerts />
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(role === 'owner'
            ? [['Finance overview', '/owner/finance']]
            : [
                ['Private course management', '/admin/private-courses'],
                ['Users & roles', '/admin/users'],
                ['Finance overview', '/admin/finance'],
                ['Court operations', '/admin/courts']
              ]
          ).map(([label, to]) =>
            <Link
              key={to}
              to={to}
              className="rounded-2xl border bg-white p-4 text-sm font-bold shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              {label}
              <ArrowRight size={15} className="ml-2 inline" />
            </Link>
          )}
        </div>
      </>
    </Page>;

  if ((isAdmin || role === 'owner') && view === 'finance')
    return <Page title={title} eyebrow="All Businesses">
      <AdminFinance />
    </Page>;

  if (isAdmin && view === 'cms') return <ContentManagement />;

  if (isAdmin && view === 'badminton-categories')
    return <Page title="Package categories" eyebrow="Badminton"><BadmintonCategorySettings onChanged={o.refresh}/></Page>;

  if (isAdmin && view === 'badminton-packages')
    return <Page title={title} eyebrow="Badminton" actions={<Button onClick={()=>setShowForm(true)}><Plus size={16} aria-hidden="true"/>New package</Button>}>
      <>
        {commonTop()}
        <PackageManager
          kind="badminton"
          showForm={showForm}
          setShowForm={setShowForm}
          notify={notify}
        />
      </>
    </Page>;

  if (isAdmin && view === 'gym-packages')
    return <Page title={title} eyebrow="HPC Gym"><GymPackageManager /></Page>;

  if (isAdmin && view === 'coaches')
    return <Page title={title} eyebrow="People & Scheduling">
      <CoachManager />
    </Page>;

  if ((isAdmin && view === 'court-rentals') || (isBad && view === 'courts'))
    return <Page title={rentalHolidayView?'Holiday Management':staffBookingTitles[rentalTab]} eyebrow={isBad ? "Badminton FO" : "Badminton"} actions={isAdmin&&!rentalHolidayView&&['availability','bookings'].includes(rentalTab)&&<Link to="/admin/courts"><Button variant="secondary"><Wrench size={15} /> Manage courts</Button></Link>}>
      {commonTop()}
      <StaffBookingWorkspace notify={notify} withAvailability hideNavigation={rentalHolidayView} onHolidayChange={setRentalHolidayView}/>
    </Page>;

  if (isAdmin && view === 'courts')
    return <Page title={title} eyebrow="Badminton">
      <CourtManager />
    </Page>;

  if (isAdmin && view === 'students')
    return <Page title={title} eyebrow="Academy">
      <>
        {commonTop()}
        <StudentManager showForm={showForm} setShowForm={setShowForm} notify={notify} />
      </>
    </Page>;

  if (isBad && view === 'dashboard')
    return <Page title="Badminton desk" eyebrow="Front Office" showTrail={false}>
      {commonTop()}
      <BadmintonDashboard/>
    </Page>;

  if (isBad && view === 'bookings')
    return <Page title={staffBookingTitles[bookingTab]} eyebrow="Badminton FO">
      {commonTop()}
      <StaffBookingWorkspace notify={notify} />
    </Page>;

  if (isBad && view === 'packages')
    return <Page title="Packages" eyebrow="Badminton FO">{commonTop()}<BadmintonCheckIn notify={notify} activationOnly/></Page>;

  if (isBad && view === 'check-in')
    return <Page title="Check-in" eyebrow="Badminton FO" showTrail={false}><BadmintonCheckInWorkspace/></Page>;

  if (isBad && view === 'transactions')
    return <Page title="Finance" eyebrow="Badminton FO">
      <BadmintonTransactions />
    </Page>;

  if (isGym && view === 'dashboard')
    return <Page title="HPC Gym Operations" eyebrow="Front Office">
      <FOStats business="gym" />
      <MembershipTable query={query} setQuery={setQuery} notify={notify} />
    </Page>;

  if (isGym && view === 'check-in')
    return <Page title={title} eyebrow="Fast Desk Workflow">
      <GymCheckInWorkflow query={query} setQuery={setQuery} notify={notify} />
    </Page>;

  if (isGym && view === 'members')
    return <Page title={title} eyebrow="Gym FO">
      <MembershipTable query={query} setQuery={setQuery} notify={notify} />
    </Page>;

  if (isGym && view === 'memberships')
    return <Page title={title} eyebrow="Gym FO">
      <GymEnrollments />
    </Page>;

  if (isGym && view === 'private-training')
    return <Page title={title} eyebrow="Gym FO">
      <GymPrivateTraining />
    </Page>;

  if (isGym && view === 'appointments')
    return <Page title={title} eyebrow="Gym FO">
      <AppointmentTable notify={notify} />
    </Page>;

  if (isGym && view === 'coaches')
    return <Page title={title} eyebrow="Gym FO">
      <CoachManager />
    </Page>;

  if (isGym && view === 'payments')
    return <Page title={title} eyebrow="Gym FO">
      <Transactions business="Gym" />
    </Page>;

  if (isClinic && view === 'dashboard')
    return <Page title="Revive Clinic Operations" eyebrow="Front Office">
      <ClinicStats />
      <AppointmentTable notify={notify} />
    </Page>;

  if (isClinic && view === 'appointments')
    return <Page title={title} eyebrow="Revive Clinic">
      <AppointmentTable notify={notify} />
    </Page>;

  if (isClinic && view === 'patients')
    return <Page title={title} eyebrow="Revive Clinic">
      <PatientList query={query} setQuery={setQuery} />
    </Page>;

  if (isClinic && view === 'doctors')
    return <Page title={title} eyebrow="Revive Clinic">
      <DoctorList />
    </Page>;

  if (isClinic && view === 'schedule')
    return <Page title={title} eyebrow="Revive Clinic">
      <ScheduleTable />
    </Page>;

  if (isClinic && view === 'records')
    return <Page title={title} eyebrow="Restricted Medical Records">
      <MedicalRecords />
    </Page>;

  if (isClinic && view === 'payments')
    return <Page title={title} eyebrow="Revive Clinic">
      <Transactions business="Clinic" />
    </Page>;

  if (isStore && view === 'dashboard')
    return <Page title="Lining Store" eyebrow="Retail">
      <StoreStats />
      <StoreOrders notify={notify} />
    </Page>;

  if (isStore && view === 'products')
    return <Page title={title} eyebrow="Retail">
      <ProductManager notify={notify} />
    </Page>;

  if (isStore && view === 'categories')
    return <Page title="Product Categories" eyebrow="Retail">
      <CategoryManager notify={notify} />
    </Page>;

  if (isStore && view === 'inventory')
    return <Page title={title} eyebrow="Retail">
      <Inventory notify={notify} />
    </Page>;

  if (isStore && view === 'orders')
    return <Page title={title} eyebrow="Retail">
      <StoreOrders notify={notify} />
    </Page>;

  if (isStore && view === 'transactions')
    return <Page title={title} eyebrow="Retail">
      <Transactions business="Store" />
    </Page>;

  if (isStore && view === 'pos')
    return <Page title={title} eyebrow="Barcode-ready POS">
      <>
        {commonTop()}
        <POS
          mode="store"
          cart={cart}
          setCart={setCart}
          discount={discount}
          setDiscount={setDiscount}
          notify={notify}
        />
      </>
    </Page>;

  if (isCafe && view === 'dashboard')
    return <Page title="Zawana Cafe" eyebrow="Front Office">
      <CafeStats />
      <CafeOrders notify={notify} />
    </Page>;

  if (isCafe && view === 'orders')
    return <Page title={title} eyebrow="Cafe">
      <CafeOrders notify={notify} />
    </Page>;

  if (isCafe && view === 'menu')
    return <Page title={title} eyebrow="Cafe">
      <CafeMenu />
    </Page>;

  if (isCafe && view === 'pos')
    return <Page title={title} eyebrow="Cafe">
      <>
        {commonTop()}
        <CafePOS notify={notify} />
      </>
    </Page>;

  if (isCafe && view === 'transactions')
    return <Page title={title} eyebrow="Cafe">
      <Transactions business="Cafe" />
    </Page>;

  if ((isDoctor || isCoach) && view === 'dashboard')
    return <Page title={isDoctor ? 'Doctor Dashboard' : 'Coach Dashboard'} eyebrow="Professional Portal">
      <>
        {commonTop()}
        {isCoach?<CoachWorkspace/>:<Professional role={role}/>}
      </>
    </Page>;

  if (isCoach && view === 'training')
    return <Page title={title} eyebrow="Gym Coach">
      <CoachTraining />
    </Page>;

  if ((isDoctor || isCoach) && view === 'schedule')
    return <Page title={title} eyebrow="Professional Portal">
      <ScheduleTable />
    </Page>;

  if (isDoctor && view === 'appointments')
    return <Page title={title} eyebrow="Doctor Portal">
      <AppointmentTable notify={notify} professional="own" />
    </Page>;

  if (isDoctor && view === 'patients')
    return <Page title={title} eyebrow="Restricted Medical Records">
      <PatientList query={query} setQuery={setQuery} />
    </Page>;

  if (isCoach && view === 'bookings')
    return <Page title="Bookings & requests" eyebrow="Coach Portal">
      <CoachBookings notify={notify} />
    </Page>;

  if (isCoach && view === 'clients')
    return <Page title={title} eyebrow="Coach Portal">
      <CoachClients />
    </Page>;

  if (isCoach && view === 'availability')
    return <Page title={title} eyebrow="Coach Portal">
      <ScheduleTable />
    </Page>;

  if (isDoctor && view === 'profile')
    return <Page title={title} eyebrow="Doctor Portal">
      <ProfileCard name={user?.name || "Doctor"} role="Doctor" />
    </Page>;

  return <Page title={title} eyebrow="Zawana Life">
    <Card className="p-8">
      <p className="text-zawana-500">This workspace is ready for the next workflow.</p>
    </Card>
  </Page>;
}

function DashboardStats() {
  const o = useOperations();
  const [data, setData] = useState<any>(null),
    [error, setError] = useState('');
  useEffect(() => {
    get<any>('/dashboard')
      .then(setData)
      .catch((e: any) => setError(e.message || 'Could not load business overview.'))
  }, []);
  return <>
    {error &&
      <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
        {error}
      </p>}
    {o.loading && !data ?
      <div className="grid animate-pulse gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map(x =>
          <Card key={x} className="h-28 bg-zawana-950/5" />
        )}
      </div> :
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Today's revenue" value={money(data?.revenue || 0)} />
        <Stat label="Members" value={data?.members ?? '—'} />
        <Stat label="Bookings today" value={data?.bookingsToday ?? '—'} />
        <Stat label="Courts available" value={data?.activeCourts ?? '—'} />
        <Stat label="Active coaches" value={data?.coaches ?? '—'} />
      </div>}
  </>
}

function AdminCommandCenter({ owner = false }: { owner?: boolean }) {
  const o = useOperations();
  const booked = o.courtBookings.filter(b => b.date === today && b.status !== 'cancelled');
  const capacity = Math.max(1, o.managedCourts.filter(c => c.status === 'available').length * 15);
  const utilization = Math.min(100, Math.round((booked.length / capacity) * 100));
  const hours = [8, 12, 16, 18, 20];
  const startHour = (v: string) => {
    const m = String(v || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!m) return -1;
    let h = +m[1];
    if (h === 12) h = 0;
    if (m[3].toUpperCase() === 'PM') h += 12;
    return h
  };
  const counts = hours.map(
    hour => booked.filter(b => startHour(b.time) <= hour && startHour(b.time) + 1 > hour).length
  );
  const max = Math.max(1, o.managedCourts.length);
  return <div className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_.75fr]">
    <Card className="overflow-hidden p-0">
      <div className="relative bg-zawana-950 p-6 text-white">
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.22em] text-zawana-gold">Live facility map</p>
            <h2 className="mt-1 text-xl font-black">Court floor · today</h2>
            <p className="mt-1 text-xs text-white/50">Current bookings against each court’s daily capacity.</p>
          </div>
          <Link
            to={owner ? "/owner" : "/admin/courts"}
            className="rounded-full bg-white/10 px-3 py-2 text-xs font-black hover:bg-white/15"
          >
            {owner ? "Overview" : "Manage courts"} <ArrowRight size={13} className="inline" />
          </Link>
        </div>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2">
        {o.managedCourts.map(c => {
          const count = booked.filter(b => b.court === c.name).length;
          return <div
            key={c.id}
            className="relative overflow-hidden rounded-2xl border border-zawana-950/8 p-4"
          >
            <div
              className={`absolute inset-y-0 left-0 w-1 ${c.status === 'available' ? 'bg-zawana-gold' : c.status === 'maintenance' ? 'bg-red-400' : 'bg-zawana-700'}`}
            />
            <div className="ml-2 flex items-center justify-between">
              <div>
                <p className="text-sm font-black">{c.name}</p>
                <p className="mt-1 text-[10px] text-zawana-500">
                  {c.type} · {money(c.price)} / 60m · {count} booked</p>
              </div>
              <Badge good={c.status === 'available'}>{c.status}</Badge>
            </div>
            <div className="ml-2 mt-3 h-2 overflow-hidden rounded-full bg-zawana-900">
              <div
                className="h-full rounded-full bg-zawana-gold"
                style={{ width: `${Math.min(100, Math.round(count / 15 * 100))}%` }}
              />
            </div>
          </div>
        })}
      </div>
    </Card>

    <Card className="p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.22em] text-zawana-gold">Capacity pulse</p>
          <h2 className="mt-1 text-xl font-black">Today’s utilization</h2>
        </div>
        <div className="grid h-12 w-12 place-items-center rounded-full border-4 border-zawana-gold text-xs font-black">
          {utilization}%</div>
      </div>
      <div className="mt-8 flex h-40 items-end gap-2">
        {hours.map((hour, i) =>
          <div
            key={hour}
            className="flex h-full flex-1 flex-col justify-end rounded-t-xl bg-zawana-950/5"
          >
            <div
              title={`${counts[i]} court bookings at ${hour}:00`}
              className="rounded-t-xl bg-zawana-gold transition-all"
              style={{ height: counts[i] ? `${Math.max(8,counts[i] / max * 100)}%` : "2px" }}
            />
          </div>
        )}
      </div>
      <div className="mt-3 flex justify-between text-[10px] font-bold text-zawana-500">
        {hours.map(hour =>
          <span key={hour}>{String(hour).padStart(2, '0')}</span>)}
      </div>
      <div className="mt-6 rounded-2xl bg-zawana-900 p-4">
        <div className="flex items-center gap-3">
          <UsersRound size={17} />
          <div>
            <p className="text-sm font-black">Badminton coaches</p>
            <p className="text-xs text-zawana-500">
              {
                o.coaches.filter(
                  c => c.status === 'active' && c.specialty.toLowerCase().includes('badminton')
                ).length
              } active coach profiles linked to bookings.</p>
          </div>
        </div>
      </div>
    </Card>
  </div>
}

function RecentTransactions({ owner = false }: { owner?: boolean }) {
  const o = useOperations();
  return <Card className="p-6">
    <div className="mb-4 flex items-center justify-between">
      <div>
        <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Finance</p>
        <h2 className="text-xl font-black">Recent transactions</h2>
      </div>
      <Link className="text-sm font-bold" to={owner ? "/owner/finance" : "/admin/finance"}>View finance <ArrowRight size={14} className="inline" />
      </Link>
    </div>
    {o.transactions.slice(0, 5).map(t =>
      <div key={t.id} className="flex items-center justify-between border-t py-3">
        <div>
          <b>{t.item}</b>
          <p className="text-xs text-zawana-500">
            {t.customer} · {t.business}
          </p>
        </div>
        <b>{money(t.finalAmount)}</b>
      </div>
    )}
  </Card>
}

function OperationalAlerts() {
  const o = useOperations();
  return <Card className="p-6">
    <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Operations</p>
    <h2 className="mb-4 text-xl font-black">Alerts</h2>
    {o.products
      .filter(p => p.stock <= 5)
      .map(p =>
        <div key={p.id} className="mb-2 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">Low stock · {p.name} ({p.stock})</div>)}
    {o.courtBookings
      .filter(b => b.status === 'pending')
      .map(b =>
        <div key={b.id} className="mb-2 rounded-xl bg-zawana-gold/10 p-3 text-sm font-bold">Pending court booking · {b.customer}
        </div>)}
    {!o.products.some(p => p.stock <= 5) &&
      !o.courtBookings.some(b => b.status === 'pending') &&
        <Empty title="No operational alerts" body="Everything is up to date." />}
  </Card>
}

function FOStats({ business }: { business: string }) {
  const o = useOperations();
  const rev = o.transactions
    .filter(
      t =>
        t.date === today &&
        t.business.toLowerCase() === business.toLowerCase() &&
        t.status === 'paid'
    )
    .reduce((a, t) => a + t.finalAmount, 0);
  const active = o.memberships.filter(m => m.status === 'active').length;
  const count = o.memberships.filter(m => m.status === 'pending').length;
  return <div className="mb-6 grid gap-4 sm:grid-cols-3">
    <Stat label="Today's revenue" value={money(rev)} />
    <Stat label="Pending memberships" value={count} />
    <Stat label="Active memberships" value={active} />
  </div>
}

function ClinicStats() {
  const o = useOperations();
  return <div className="mb-6 grid gap-4 sm:grid-cols-4">
    <Stat label="Today appointments" value={o.metrics.appointmentsToday} />
    <Stat
      label="Pending confirmation"
      value={o.appointments.filter(a => a.status === 'pending').length}
    />
    <Stat
      label="Checked in"
      value={o.appointments.filter(a => a.status === 'checked_in').length}
    />
    <Stat
      label="Doctors"
      value={new Set(o.schedules.filter(s => s.role === 'doctor').map(s => s.person)).size}
    />
  </div>
}

function StoreStats() {
  const o = useOperations();
  return <div className="mb-6 grid gap-4 sm:grid-cols-4">
    <Stat label="Products" value={o.products.length} />
    <Stat label="Low stock" value={o.metrics.lowStock} />
    <Stat label="Orders" value={o.storeOrders.length} />
    <Stat
      label="Revenue"
      value={money(
        o.transactions.filter(t => t.business === 'Store').reduce((a, t) => a + t.finalAmount, 0)
      )}
    />
  </div>
}

function CafeStats() {
  const o = useOperations();
  return <div className="mb-6 grid gap-4 sm:grid-cols-4">
    <Stat
      label="Open orders"
      value={
        o.cafeOrders.filter(
          x => !['COMPLETED', 'CANCELLED', 'completed', 'cancelled'].includes(x.status)
        ).length
      }
    />
    <Stat
      label="Paid sales"
      value={money(
        o.transactions
          .filter(t => t.business === 'Cafe' && t.status === 'paid')
          .reduce((a, t) => a + t.finalAmount, 0)
      )}
    />
    <Stat
      label="Unpaid orders"
      value={o.cafeOrders.filter(x => x.paymentStatus === 'pending').length}
    />
    <Stat
      label="Completed"
      value={
        o.cafeOrders.filter(x => x.status === 'COMPLETED' || x.status === 'completed').length
      }
    />
  </div>
}

const staffBookingTitles: Record<StaffBookingView, string> = { availability: 'Court rentals', bookings: 'Booking history', requests: 'Requests', refunds: 'Refund requests' };

function BadmintonPackages() {
  const o = useOperations();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const shown = o.badmintonPackages.filter((p: any) =>
    (statusFilter === 'all' || p.status === statusFilter) && `${p.title} ${p.description || ''}`.toLowerCase().includes(query.trim().toLowerCase())
  );
  const [purchases, setPurchases] = useState<any[]>([]);

  const refreshPurchases = () =>
    get<any[]>('/badminton/package-purchases')
      .then(setPurchases)
      .catch(() => setPurchases([]));

  useEffect(() => {
    void refreshPurchases()
  }, []);

  return <div className="badminton-package-management space-y-6">
    {purchases.length > 0 &&
      <details className="package-legacy-records"><summary>Legacy purchase records</summary>
        <div className="mb-3">
          <h2 className="text-lg font-black">Legacy pending purchase records</h2>
          <p className="text-sm text-zawana-500">These requests were created before immediate package activation. They remain in history and cannot be manually approved.</p>
        </div>
        <Table headers={['Member', 'Package', 'Requested', 'Amount', 'Status']}>
          {purchases.map(p =>
            <tr key={p.id}>
              <Cell>
                <b>{p.user.name}</b>
                <p className="text-xs text-zawana-500">{p.user.email}</p>
              </Cell>
              <Cell>
                {p.packageName}
                <p className="text-xs text-zawana-500">{p.code}</p>
              </Cell>
              <Cell>{new Date(p.createdAt).toLocaleDateString()}</Cell>
              <Cell>{money(p.price)}</Cell>
              <Cell>
                <Badge>Legacy request</Badge>
              </Cell>
            </tr>
          )}
        </Table>
      </details>}

    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-3 rounded-xl border bg-white px-4 sm:w-80"><Search size={16} className="shrink-0 text-zawana-500" /><input aria-label="Search packages" placeholder="Search packages" value={query} onChange={e => setQuery(e.target.value)} className="min-w-0 w-full !border-0 !bg-transparent !px-0 !shadow-none !outline-none !ring-0" /></div><Select aria-label="Package catalog status" className="min-w-40 text-sm" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="coming_soon">Coming soon</option><option value="inactive">Inactive</option></Select></div>
    <div className="package-management-grid">{shown.map((p:any)=><Card key={p.id} className="package-management-card"><div className="category-card-heading"><span className="package-management-icon"><PackagePlus size={20}/></span><Badge good={p.status==='active'}>{p.status==='coming_soon'?'Coming soon':p.status}</Badge></div><h3>{p.title}</h3><p className="package-management-category">{p.category?.name||'Category needs review'}{p.category&&!p.category.active?' · Archived':''}</p><p className="package-management-price">{money(p.price)}</p><div className="package-management-facts"><span>{p.sessions} sessions</span><span>{p.validity} days</span></div><div className="package-management-days" aria-label={`Available days for ${p.title}`}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><span key={day} data-available={!p.availableDays?.length||p.availableDays.includes(day)}>{day}</span>)}</div>{(p.description||p.scheduleNotes||p.courtRules||p.availableFrom||p.availableUntil)&&<details className="package-management-details"><summary>Package details</summary>{p.description&&<p>{p.description}</p>}{(p.availableFrom||p.availableUntil)&&<p>{p.availableFrom||'Any time'} – {p.availableUntil||'Any time'}</p>}{p.scheduleNotes&&<p>{p.scheduleNotes}</p>}{p.courtRules&&<p>{p.courtRules}</p>}</details>}<div className="package-management-actions"><PackageMembers packageId={p.id} name={p.title}/><PackageEdit item={p} kind="badminton"/><PackageDelete id={p.id} name={p.title} kind="badminton"/></div></Card>)}</div>
    {!shown.length && <Empty title="No matching packages" body="Try another search or create a new package." />}
  </div>
}

function PackageEdit({ item, kind }: { item: any; kind: 'badminton' | 'gym' }) {
  const o = useOperations();
  const { user } = useAuth();
  const [uploadBusy, setUploadBusy] = useState(false);
  const [classifyLegacy, setClassifyLegacy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<any>({
    ...item,
    benefits: Array.isArray(item.benefits) ? item.benefits.join(', ') : item.benefits || ''
  });
  const save = async () => {
    if (saving || uploadBusy) return;
    if (kind === 'badminton' && (![+form.sessions, +form.validity].every(value => Number.isInteger(value) && value > 0))) { setSaveError('Sessions and validity must be positive whole numbers.'); return; }
    setSaving(true); setSaveError('');
    try {
      if (kind === 'badminton')
        await o.updateBadmintonPackage(item.id, {
          title: form.title,
          price: +form.price,
          sessions: +form.sessions,
          validity: +form.validity,
          description: form.description,
          status: form.status,
          categoryId: form.categoryId,
          availableDays: form.availableDays || [],
          imageUrl: form.imageUrl || null
        });
      else
        await o.updateGymPackage(item.id, {
          title: form.title,
          price: +form.price,
          duration: +form.duration,
          sessions: +form.sessions,
          description: form.description,
          benefits: String(form.benefits)
            .split(',')
            .map((x: string) => x.trim())
            .filter(Boolean),
          status: form.status
        });
      if (kind === 'badminton' && classifyLegacy) await post(`/packages/badminton/${item.id}/classify-legacy`, { reviewed: true });
      window.dispatchEvent(
        new CustomEvent('zawana-toast', {
          detail: `${kind === 'badminton' ? 'Badminton' : 'Gym'} package updated.`
        })
      );
      setOpen(false)
    } catch (e: any) {
      setSaveError(e.message || 'Update failed.');
      window.dispatchEvent(
        new CustomEvent('zawana-toast', { detail: e.message || 'Update failed.' })
      )
    } finally { setSaving(false); }
  };
  return <>
    <button
      className="rounded-xl p-2 hover:bg-zawana-900"
      onClick={() => { setForm({ ...item, benefits: Array.isArray(item.benefits) ? item.benefits.join(', ') : item.benefits || '' }); setSaveError(''); setClassifyLegacy(false); setOpen(true); }}
      title="Edit"
      aria-label={`Edit ${item.title}`}
    >
      <Edit3 size={15} />
    </button>
    <AnimatePresence>{open && (kind==='badminton'?<BadmintonPackageDialog editing value={form} onChange={changes=>setForm((current:any)=>({...current,...changes}))} busy={saving} uploadBusy={uploadBusy} onUploadBusy={setUploadBusy} onClose={()=>{if(!saving&&!uploadBusy)setOpen(false);}} onSave={()=>save()} error={saveError} legacyReview={classifyLegacy} onLegacyReview={user?.role==='admin'?setClassifyLegacy:undefined}/>:<OpsModal
        title={`Edit ${kind} package`}
        subtitle="Update pricing, sessions, validity and status."
        onClose={() => { if (!saving && !uploadBusy) setOpen(false); }}
      >
        {saveError && <p role="alert" className="mb-4 text-sm text-red-700">{saveError}</p>}<h4 className="mb-3 font-bold">Package Information</h4><div className="grid gap-4 md:grid-cols-2">
          <label>Title<input
              value={form.title || ''}
              onChange={e => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label>Price<input
              type="number"
              value={form.price ?? ''}
              onChange={e => setForm({ ...form, price: e.target.value })}
            />
          </label>

            <>
              <label>Duration days<input
                  type="number"
                  value={form.duration ?? ''}
                  onChange={e => setForm({ ...form, duration: e.target.value })}
                />
              </label>
              <label>Included sessions<input
                  type="number"
                  min={1}
                  value={form.sessions ?? ''}
                  onChange={e => setForm({ ...form, sessions: e.target.value })}
                />
              </label>
              <label className="md:col-span-2">Benefits<input
                  value={form.benefits || ''}
                  onChange={e => setForm({ ...form, benefits: e.target.value })}
                />
              </label>
            </>
          <label className="md:col-span-2">Description<textarea
              value={form.description || ''}
              onChange={e => setForm({ ...form, description: e.target.value })}
            />
          </label>
          <label>Status<Select
              value={form.status || 'active'}
              onChange={e => setForm({ ...form, status: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </label>
        </div>
        <div className="sticky -bottom-4 z-10 -mx-4 mt-6 flex justify-end gap-2 border-t bg-white px-4 py-4 sm:-bottom-6 sm:-mx-6 sm:px-6">
          <Button variant="secondary" disabled={saving || uploadBusy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={saving || uploadBusy} onClick={save}>
            <Check size={15} /> Save changes</Button>
        </div>
      </OpsModal>)}</AnimatePresence>
  </>
}

function PackageDelete({
  id,
  name,
  kind
}: {
  id: string;
  name: string;
  kind: 'badminton' | 'gym'
}) {
  const o = useOperations();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const actionLabel = kind === 'badminton' ? 'Deactivate' : 'Archive';
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (kind === 'badminton') await o.deleteBadmintonPackage(id);
      else await o.deleteGymPackage(id);
      window.dispatchEvent(new CustomEvent('zawana-toast', { detail: `${name} ${kind === 'badminton' ? 'deactivated' : 'archived'}.` }));
      setOpen(false)
    } catch (e: any) {
      window.dispatchEvent(
        new CustomEvent('zawana-toast', { detail: e.message || 'Package update failed.' })
      )
    } finally { setBusy(false); }
  };
  return <>
    {
      <button
        className="rounded-xl p-2 text-red-600 hover:bg-red-50"
        onClick={() => setOpen(true)}
        title={`${actionLabel} ${name}`}
        aria-label={`${actionLabel} ${name}`}
      >
        <Trash2 size={15} />
      </button>
    }
    <AnimatePresence>{open && <OpsModal title={`${actionLabel} package`} subtitle={name} onClose={() => { if (!busy) setOpen(false); }}><p className="text-sm text-zawana-500">This package will stop appearing in active sales. Existing purchases and attendance stay available.</p><div className="mt-6 flex justify-end gap-3"><Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy} loading={busy} onClick={remove}>{actionLabel} package</Button></div></OpsModal>}</AnimatePresence>
  </>
}

function PackageManager({
  kind,
  showForm,
  setShowForm,
  notify
}: {
  kind: 'badminton' | 'gym';
  showForm: boolean;
  setShowForm: (x: boolean) => void;
  notify: (s: string) => void
}) {
  const o = useOperations();
  const [uploadBusy, setUploadBusy] = useState(false);
  const [packageSaving, setPackageSaving] = useState(false);
  const [packageError,setPackageError] = useState('');
  useEffect(()=>{if(showForm)setPackageError('');},[showForm]);
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState(''),
    [price, setPrice] = useState(''),
    [number, setNumber] = useState('30'),
    [gymSessions, setGymSessions] = useState('12'),
    [validity, setValidity] = useState('60'),
    [description, setDescription] = useState(''),
    [benefits, setBenefits] = useState('Gym access'),
    [availableDays, setAvailableDays] = useState<string[]>([]),
    [availableFrom, setAvailableFrom] = useState(''),
    [availableUntil, setAvailableUntil] = useState(''),
    [scheduleNotes, setScheduleNotes] = useState(''),
    [courtRules, setCourtRules] = useState(''),
    [imageUrl, setImageUrl] = useState('');

  const save = async () => {
    if (packageSaving || uploadBusy) return;
    if (!name.trim() || !price || (kind === 'badminton' && (!categoryId || !Number.isInteger(+number) || +number < 1 || !Number.isInteger(+validity) || +validity < 1))) {
      notify('Please enter a package title, category and price.');
      return }
    setPackageSaving(true);setPackageError('');
    try {
      if (kind === 'badminton')
        await o.addBadmintonPackage({
          title: name,
          categoryId,
          price: +price,
          sessions: +number,
          validity: +validity,
          description: description || 'Custom package',
          status: 'active',
          availableDays,
          availableFrom: availableFrom || null,
          availableUntil: availableUntil || null,
          scheduleNotes: scheduleNotes || null,
          courtRules: courtRules || null,
          imageUrl: imageUrl || null
        });
      else
        await o.addGymPackage({
          title: name,
          price: +price,
          duration: +number,
          sessions: +gymSessions,
          description: description || 'Custom gym package',
          benefits: benefits
            .split(',')
            .map(x => x.trim())
            .filter(Boolean),
          status: 'active'
        });
      setName('');
      setPrice('');
      setNumber('30');
      setGymSessions('12');
      setValidity('60');
      setDescription('');
      setBenefits('Gym access');
      setImageUrl('');
      setAvailableDays([]);
      setShowForm(false);
      notify(`${kind === 'badminton' ? 'Badminton' : 'Gym'} package created.`)
    } catch (e: any) {
      setPackageError(e.message || 'Could not save package.');notify(e.message || 'Could not save package.')
    } finally { setPackageSaving(false); }
  };

  return <div>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <p className="max-w-xl text-sm leading-relaxed text-zawana-500">Manage packages and student access.</p>
      {kind!=='badminton'&&<Button onClick={() => {setPackageError('');setShowForm(true);}}>
        <Plus size={16} /> New package</Button>}
      {kind==='badminton'&&<Link className="package-category-link" to="/admin/badminton-categories">Manage categories</Link>}
    </div>
    <AnimatePresence>{showForm && (kind==='badminton'?<BadmintonPackageDialog value={{title:name,price,sessions:number,validity,categoryId,description,availableDays,imageUrl,availableFrom,availableUntil,scheduleNotes,courtRules}} onChange={changes=>{if(changes.title!==undefined)setName(changes.title);if(changes.price!==undefined)setPrice(String(changes.price));if(changes.sessions!==undefined)setNumber(String(changes.sessions));if(changes.validity!==undefined)setValidity(String(changes.validity));if(changes.categoryId!==undefined)setCategoryId(changes.categoryId);if(changes.description!==undefined)setDescription(changes.description);if(changes.availableDays!==undefined)setAvailableDays(changes.availableDays);if(changes.imageUrl!==undefined)setImageUrl(changes.imageUrl||'');if(changes.availableFrom!==undefined)setAvailableFrom(changes.availableFrom);if(changes.availableUntil!==undefined)setAvailableUntil(changes.availableUntil);if(changes.scheduleNotes!==undefined)setScheduleNotes(changes.scheduleNotes);if(changes.courtRules!==undefined)setCourtRules(changes.courtRules);}} busy={packageSaving} uploadBusy={uploadBusy} onUploadBusy={setUploadBusy} onClose={()=>{if(!uploadBusy&&!packageSaving)setShowForm(false);}} onSave={()=>save()} error={packageError}/>:<OpsModal
        title={`Create ${kind} package`}
        subtitle="Set session access, pricing and availability for your members."
        onClose={() => { if (!uploadBusy && !packageSaving) setShowForm(false); }}
      >
        <h4 className="mb-3 font-bold">Package Information</h4><div className="grid gap-4 md:grid-cols-2">
          <input
            placeholder="Package title"
            value={name}
            onChange={e => setName(e.target.value)}
          />
          <input
            type="number"
            placeholder="Price"
            value={price}
            onChange={e => setPrice(e.target.value)}
          />
          <textarea
            className="md:col-span-2"
            placeholder="Description"
            value={description}
            onChange={e => setDescription(e.target.value)}
          />

            <>
              <input
                type="number"
                placeholder="Duration days"
                value={number}
                onChange={e => setNumber(e.target.value)}
              />
              <input
                type="number"
                placeholder="Included sessions"
                min={1}
                value={gymSessions}
                onChange={e => setGymSessions(e.target.value)}
              />
              <input
                placeholder="Benefits, separated by comma"
                value={benefits}
                onChange={e => setBenefits(e.target.value)}
              />
            </>

        </div>
        <div className="sticky -bottom-4 z-10 -mx-4 mt-6 flex justify-end gap-2 border-t bg-white px-4 py-4 sm:-bottom-6 sm:-mx-6 sm:px-6">
          <Button variant="secondary" disabled={uploadBusy || packageSaving} loading={packageSaving} onClick={save}>
            <Plus size={15} /> Create</Button>
        </div>
      </OpsModal>)}</AnimatePresence>
    {kind === 'badminton' ? <BadmintonPackages /> : <GymEnrollments />}
  </div>
}

export function GymMemberships() {
  const o = useOperations();
  return <Table headers={['Package', 'Price', 'Duration', 'Sessions', 'Benefits', 'Status', 'Actions']}>
    {o.gymPackages.map(p =>
      <tr key={p.id}>
        <Cell>
          <b>{p.title}</b>
          <p className="text-xs text-zawana-500">{p.description}</p>
        </Cell>
        <Cell>{money(p.price)}</Cell>
        <Cell>{p.duration} days</Cell>
        <Cell>{p.benefits.join(' · ')}</Cell>
        <Cell>
          <Badge good={p.status === 'active'}>{p.status}</Badge>
        </Cell>
        <Cell>
          <div className="flex gap-2">
            <PackageEdit item={p} kind="gym" />
            <PackageDelete id={p.id} name={p.title} kind="gym" />
          </div>
        </Cell>
      </tr>
    )}
  </Table>
}

function MembershipTable({
  query,
  setQuery,
  notify
}: {
  query: string;
  setQuery: (x: string) => void;
  notify: (s: string) => void
}) {
  const o = useOperations();
  const [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [busyId, setBusyId] = useState('');
  const dateNow = gymToday();
  const rows = o.memberships.filter(
    m =>([m.customer, m.phone, m.id, m.package].some(v =>
        String(v || '')
          .toLowerCase()
          .includes(query.toLowerCase()))) &&
      (!status ||
        status ===
          (m.status === 'active' && m.startDate <= dateNow && m.expiryDate >= dateNow && (m.accessMode === 'unlimited' || m.sessionsRemaining > 0)
            ? 'ready'
            : 'blocked'))
  );
  const pageSize = 12,
    totalPages = Math.ceil(rows.length / pageSize),
    visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const checkIn = async (m: any) => {
    setBusyId(m.id);
    try {
      const result = await post<any>('/memberships/check-in', { membershipId: m.id });
      await o.refresh();
      notify(result.membership.accessMode === 'unlimited' ? `${m.customer} checked in · unlimited gym access.` : `${m.customer} checked in · ${result.membership.sessionsRemaining} visits remain.`)
    } catch (e: any) {
      notify(e.message || 'Gym check-in was denied.')
    } finally {
      setBusyId('')
    }
  };
  return <div>
    <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_200px]">
      <div className="relative">
        <Search className="absolute left-3 top-3.5 text-zawana-400" size={16} />
        <input
          className="w-full rounded-xl border p-3 pl-10"
          placeholder="Search member, package or phone"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setPage(1)
          }}
        />
      </div>
      <Select
        aria-label="Filter memberships by access"
        value={status}
        onChange={e => {
          setStatus(e.target.value);
          setPage(1)
        }}
      >
        <option value="">All memberships</option>
        <option value="ready">Ready to check in</option>
        <option value="blocked">Expired or no sessions</option>
      </Select>
    </div>
    {visible.length ?
      <Table
        paginate={false}
        headers={[
          'Member',
          'Gym package',
          'Sessions',
          'Start / expiry',
          'Last check-in',
          'Access',
          'Action'
        ]}
      >
        {visible.map(m => {
          const ready =
            m.status === 'active' && m.startDate <= dateNow && m.expiryDate >= dateNow && (m.accessMode === 'unlimited' || m.sessionsRemaining > 0);
          return <tr key={m.id}>
            <Cell>
              <b>{m.customer}</b>
              <p className="text-xs text-zawana-500">{m.phone}</p>
            </Cell>
            <Cell>{m.package}</Cell>
            <Cell>
              <b>{m.accessMode === 'unlimited' ? 'Unlimited' : `${m.sessionsRemaining || 0} / ${m.sessionsTotal || 0}`}</b>
            </Cell>
            <Cell>
              {m.startDate}
              <p className="text-xs text-zawana-500">Expires {m.expiryDate}</p>
            </Cell>
            <Cell>{m.lastCheckIn || '—'}</Cell>
            <Cell>
              <Badge good={ready}>{ready ? 'Ready' : 'Blocked'}</Badge>
            </Cell>
            <Cell>
              <Button
                disabled={!ready || busyId === m.id}
                className="px-3 py-2"
                onClick={() => void checkIn(m)}
              >
                {busyId === m.id ? 'Checking…' : 'Check in'}
              </Button>
            </Cell>
          </tr>
        })}
      </Table> :
      <Empty
        title="No Gym memberships found"
        body={
          o.memberships.length
            ? 'No records match the current filters.'
            : 'Gym memberships with package entitlements appear here.'
        }
      />}
    <Pagination page={page} totalPages={totalPages} total={rows.length} onPage={setPage} />
  </div>
}

function GymCheckInWorkflow({
  query,
  setQuery,
  notify
}: {
  query: string;
  setQuery: (x: string) => void;
  notify: (s: string) => void
}) {
  return <Card className="p-6">
    <div className="mb-5">
      <h2 className="text-xl font-black">Search â†’ Validate â†’ Check In</h2>
      <p className="text-sm text-zawana-500">Membership status and expiry are validated before attendance is recorded.</p>
    </div>
    <MembershipTable query={query} setQuery={setQuery} notify={notify} />
  </Card>
}

export function AppointmentTable({
  notify,
  professional
}: {
  notify: (s: string) => void;
  professional?: string
}) {
  const o = useOperations();
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<any[]>([]),
    [doctors, setDoctors] = useState<any[]>([]),
    [open, setOpen] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  const [appointmentPrices, setAppointmentPrices] = useState<Record<string, number>>({});
  const [form, setForm] = useState({
    userId: '',
    doctorId: '',
    date: '',
    time: '',
    type: 'Physiotherapy', price: 0
  });
  useEffect(() => {
    if (['admin', 'clinic_fo'].includes(user?.role || '')) {
      get<any[]>('/clinic/member-accounts')
        .then(setAccounts)
        .catch(() => setAccounts([]));
      get<any[]>('/doctors')
        .then(setDoctors)
        .catch(() => setDoctors([]))
    }
  }, [user?.role]);
  const rows = o.appointments.filter(
    (a: any) => professional !== 'own' || a.doctorProfile?.user?.id === user?.id
  );
  const create = async () => {
    setSaving(true);
    setError('');
    try {
      await post('/appointments', form);
      await o.refresh();
      setOpen(false);
      notify('Appointment created.')
    } catch (e: any) {
      setError(e.message || 'Could not create appointment.')
    } finally {
      setSaving(false)
    }
  };
  return <div>
    {['admin', 'clinic_fo'].includes(user?.role || '') &&
      <div className="mb-4 flex justify-end">
        <Button
          onClick={() => {
            setForm({ userId: '', doctorId: '', date: '', time: '', type: 'Physiotherapy', price: 0 });
            setOpen(true)
          }}
        >
          <Plus size={15} /> New appointment</Button>
      </div>}
    <Table
      headers={['Member', 'Doctor', 'Date', 'Time', 'Service', 'Payment', 'Status', 'Action']}
    >
      {rows.map((a: any) =>
        <tr key={a.id}>
          <Cell>
            <b>{a.user?.name || a.patient}</b>
            <p className="text-xs text-zawana-500">{a.user?.email || ''}</p>
          </Cell>
          <Cell>{a.doctorProfile?.user?.name || a.doctor}</Cell>
          <Cell>{a.date}</Cell>
          <Cell>{a.time}</Cell>
          <Cell>{a.type}</Cell>
          <Cell>
            <Badge>{a.paymentStatus}</Badge>{a.paymentStatus === 'pending' && !a.price && ['admin', 'clinic_fo'].includes(user?.role || '') && <div className="mt-2 flex flex-wrap gap-2"><input aria-label={`Service price for ${a.patient}`} type="number" min="1" className="w-28" placeholder="MMK" value={appointmentPrices[a.id] || ''} onChange={event => setAppointmentPrices(values => ({ ...values, [a.id]: Number(event.target.value) }))} /><Button variant="secondary" disabled={saving || !appointmentPrices[a.id]} onClick={async () => { setSaving(true); try { await patch(`/payments/appointments/${a.id}/price`, { price: appointmentPrices[a.id] }); await o.refresh(); } catch (error) { notify(error instanceof Error ? error.message : 'Price could not be saved.'); } finally { setSaving(false); } }}>Save price</Button></div>}

            {a.paymentStatus === 'pending' && a.status !== 'cancelled' && ['admin', 'clinic_fo'].includes(user?.role || '') && <Button variant="secondary" disabled={saving || !a.price} onClick={async () => { setSaving(true); try { await startPayment('/payments/confirm', { resourceType: 'appointment', resourceId: a.id }); await o.refresh(); } catch (error) { notify(error instanceof Error ? error.message : 'Payment failed.'); } finally { setSaving(false); } }}>Confirm manual payment</Button>}
          </Cell>
          <Cell>
            <Badge>{a.status}</Badge>
          </Cell>
          <Cell>
            <Button
              className="px-3 py-2"
              onClick={async () => {
                const next =
                  a.status === 'pending'
                    ? 'confirmed'
                    : a.status === 'confirmed'
                      ? 'checked_in'
                      : a.status === 'checked_in'
                        ? 'completed'
                        : 'completed';
                try {
                  await o.updateAppointment(a.id, next as Appointment['status']);
                  notify(`Appointment ${next}.`)
                } catch (e: any) {
                  notify(e.message || 'Could not update appointment.')
                }
              }}
            >
              {a.status === 'completed' ? 'Done' : 'Update'}
            </Button>
          </Cell>
        </tr>
      )}
    </Table>
    {!rows.length &&
      <Card className="mt-4 p-10 text-center text-sm text-zawana-500">No appointments linked to this account yet.</Card>}
    <AnimatePresence>{open &&
      <OpsModal
        title="Schedule clinic appointment"
        subtitle="Select member and doctor accounts. The doctor’s schedule will be checked before saving."
        onClose={() => setOpen(false)}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            value={form.userId}
            onChange={e => setForm({ ...form, userId: e.target.value })}
          >
            <option value="">Select member</option>
            {accounts.map(a =>
              <option key={a.id} value={a.id}>
                {a.name} · {a.email}
              </option>)}
          </Select>
          <Select
            value={form.doctorId}
            onChange={e => setForm({ ...form, doctorId: e.target.value })}
          >
            <option value="">Select doctor</option>
            {doctors
              .filter(d => d.user?.active)
              .map(d =>
                <option key={d.id} value={d.id}>
                  {d.user.name} · {d.specialty}
                </option>
              )}
          </Select>
          <input
            type="date"
            value={form.date}
            onChange={e => setForm({ ...form, date: e.target.value })}
          />
          <input
            type="time"
            value={form.time}
            onChange={e => setForm({ ...form, time: e.target.value })}
          />
          <input
            className="md:col-span-2"
            value={form.type}
            onChange={e => setForm({ ...form, type: e.target.value })}
            placeholder="Appointment type"
          /><label className="text-xs">Service price (MMK)<input type="number" min="1" value={form.price} onChange={event => setForm({ ...form, price: Number(event.target.value) })} /></label>
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={
              saving || !form.userId || !form.doctorId || !form.date || !form.time || !form.type
            }
            onClick={create}
          >
            {saving ? 'Saving…' : 'Create appointment'}
          </Button>
        </div>
      </OpsModal>}</AnimatePresence>
  </div>
}

function PatientList({ query, setQuery }: { query: string; setQuery: (x: string) => void }) {
  const [accounts, setAccounts] = useState<any[]>([]);
  const o = useOperations();
  useEffect(() => {
    get<any[]>('/clinic/member-accounts')
      .then(setAccounts)
      .catch(() => setAccounts([]))
  }, []);
  const rows = accounts.filter(u =>
    `${u.name} ${u.email} ${u.phone || ''}`.toLowerCase().includes(query.toLowerCase())
  );
  return <div>
    <div className="mb-4 relative">
      <Search className="absolute left-3 top-3.5 text-zawana-400" size={16} />
      <input
        className="w-full rounded-xl border p-3 pl-10"
        placeholder="Search member account"
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
    </div>
    <Table headers={['Member account', 'Appointments', 'Latest appointment', 'Access']}>
      {rows.map(u => {
        const visits = o.appointments.filter((a: any) => a.userId === u.id);
        const recent = [...visits].sort((a: any, b: any) =>
          `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
        )[0];
        return <tr key={u.id}>
          <Cell>
            <b>{u.name}</b>
            <p className="text-xs text-zawana-500">
              {u.email} · {u.phone || 'No phone'}
            </p>
          </Cell>
          <Cell>{visits.length}</Cell>
          <Cell>{recent ? `${recent.type} · ${recent.date}` : 'No appointment history'}</Cell>
          <Cell>
            <Badge good>Restricted</Badge>
          </Cell>
        </tr>
      })}
    </Table>
    {!rows.length &&
      <Card className="mt-4 p-8 text-center text-sm text-zawana-500">No member accounts found.</Card>}
  </div>
}

function DoctorList() {
  const [doctors, setDoctors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    get<any[]>('/doctors')
      .then(setDoctors)
      .catch(() => setDoctors([]))
      .finally(() => setLoading(false))
  }, []);
  if (loading)
    return <Card className="p-8 text-sm text-zawana-500">Loading doctor accounts…</Card>;
  return <Table headers={['Doctor account', 'Specialty', 'Working days', 'Hours', 'Status']}>
    {doctors.map(d =>
      <tr key={d.id}>
        <Cell>
          <b>{d.user?.name}</b>
          <p className="text-xs text-zawana-500">{d.user?.email}</p>
        </Cell>
        <Cell>{d.specialty}</Cell>
        <Cell>
          {d.schedules?.map((s: any) => s.day.slice(0, 3)).join(' · ') || 'Not scheduled'}
        </Cell>
        <Cell>{d.schedules?.map((s: any) => `${s.start}–${s.end}`).join(' · ') || '—'}</Cell>
        <Cell>
          <Badge good={d.status === 'active' && d.user?.active}>
            {d.status === 'active' && d.user?.active ? 'Active' : 'Inactive'}
          </Badge>
        </Cell>
      </tr>
    )}
  </Table>
}

function ScheduleTable({ person }: { person?: string }) {
  const o = useOperations();
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    {days.map(d =>
      <Card key={d} className="p-5">
        <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">{d}</p>
        {o.schedules
          .filter(s => (!person || s.person === person) && s.day === d && s.active)
          .map(s =>
            <div key={s.id} className="mt-3 rounded-xl bg-zawana-950/4 p-3">
              <b>{s.person}</b>
              <p className="text-xs text-zawana-500">
                {s.start} – {s.end}
              </p>
              <p className="mt-1 text-xs font-bold">{s.service}</p>
            </div>)}
        {!o.schedules.some(s => (!person || s.person === person) && s.day === d && s.active) &&
          <p className="mt-3 text-sm text-zawana-400">Off / unavailable</p>}
      </Card>
    )}
  </div>
}

function MedicalRecords() {
  return <Card className="p-8">
    <Empty
      title="Clinical records are not connected"
      body="This system does not store clinical treatment records yet. Use patient accounts and appointments for the data currently available."
    />
  </Card>
}

function CoachManager() {
  const o = useOperations(),
    { user } = useAuth();

  return <div className="space-y-5">
    <Card className="bg-zawana-950 p-6 text-white">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Coaching roster</p>
          <h2 className="mt-2 text-2xl font-black">Active coaches can be booked directly.</h2>
          <p className="mt-2 text-sm text-white/65">Coach availability is managed by assigned bookings. No recurring schedule setup is required.</p>
        </div>
        {user?.role === 'admin' &&
          <Link to="/admin/users">
            <Button variant="secondary">
              <UserPlus size={15} /> Create coach account</Button>
          </Link>}
      </div>
    </Card>
    <div className="grid gap-4 lg:grid-cols-3">
      {o.coaches.map(c =>
        <Card key={c.id} className="p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-zawana-950 text-sm font-black text-white">
              {c.imageUrl ?
                <img
                  src={mediaImageSrc(c.imageUrl)}
                  alt={`${c.name} profile`}
                  className="h-full w-full object-cover"
                /> :
                c.name
                  .split(' ')
                  .map(x => x[0])
                  .join('')
                  .slice(0, 2
              )}
            </div>
            <div>
              <h3 className="font-black">{c.name}</h3>
              <p className="text-xs text-zawana-500">
                {c.department} · {c.specialty}
              </p>
            </div>
          </div>
          <div className="mt-4 border-t pt-3 text-sm">
            {c.status === 'active' ? 'Active profile' : 'Inactive profile'}
          </div>
        </Card>
      )}
    </div>
    {!o.coaches.length &&
      <Card className="p-8 text-center text-sm text-zawana-500">No coach profiles are configured.</Card>}
  </div>
}

function CourtManager() {
  const o = useOperations();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');

  const [form, setForm] = useState({
    name: '',
    type: 'Premium' as 'Premium' | 'Standard',
    surface: '',
    floor: '2nd Floor',
    price: '18000',
    features: 'Air conditioned, LED lighting'
  });

  const [savingCourt, setSavingCourt] = useState(false);
  const [courtError, setCourtError] = useState('');
  const save = async () => {
    if (savingCourt) return;
    if (!form.name || !form.price) return;
    const data = {
      name: form.name,
      type: form.type,
      surface: form.surface,
      floor: form.floor as "2nd Floor" | "6th Floor",
      price: +form.price,
      status: 'available' as const,
      features: form.features
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
    };
    setSavingCourt(true); setCourtError('');
    try {
    if (editing) await o.updateCourt(editing, data);
    else await o.addCourt(data);
    setOpen(false);
    setEditing(null);
    setForm({
      name: '',
      type: 'Premium',
      surface: '',
    floor: '2nd Floor',
      price: '18000',
      features: 'Air conditioned, LED lighting'
    });
    } catch (error: any) { setCourtError(error.message || 'Could not save court.'); } finally { setSavingCourt(false); }
  };

  const edit = (id: string) => {
    const c = o.managedCourts.find(x => x.id === id);
    if (!c) return;
    setForm({
      name: c.name,
      type: c.type,
      surface: c.surface,
      floor: c.floor || (courtFloor(c) === "6th floor" ? "6th Floor" : "2nd Floor"),
      price: String(c.price),
      features: c.features.join(', ')
    });
    setEditing(id);
    setOpen(true)
  };

  const shown = o.managedCourts.filter(c => filter === 'all' || c.status === filter);
  const available = o.managedCourts.filter(c => c.status === 'available').length;

  return <div className="space-y-6">
    <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-zawana-950 via-zawana-purple to-zawana-950 p-6 text-white shadow-[0_24px_70px_rgba(29,27,71,.16)] md:p-8">
      <div className="absolute right-[-4rem] top-[-5rem] h-64 w-64 rounded-full border border-zawana-gold/30" />
      <div className="absolute right-16 top-12 h-32 w-32 rounded-full border border-white/10" />
      <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.24em] text-zawana-gold">Facility command center</p>
          <h2 className="mt-2 text-3xl font-black md:text-4xl">Court rental, capacity & control.</h2>
          <p className="mt-2 max-w-xl text-sm text-white/60">Create courts, price sessions, switch maintenance status and keep the booking inventory aligned with the front desk.</p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setOpen(true)
          }}
        >
          <Plus size={16} /> Create court</Button>
      </div>
      <div className="relative mt-7 grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-xs text-white/50">Total courts</p>
          <p className="mt-1 text-2xl font-black">{o.managedCourts.length}</p>
        </div>
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-xs text-white/50">Bookable now</p>
          <p className="mt-1 text-2xl font-black">{available}</p>
        </div>
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-xs text-white/50">Maintenance</p>
          <p className="mt-1 text-2xl font-black">
            {o.managedCourts.filter(c => c.status === 'maintenance').length}
          </p>
        </div>
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-xs text-white/50">Today bookings</p>
          <p className="mt-1 text-2xl font-black">
            {o.courtBookings.filter(b => b.date === today).length}
          </p>
        </div>
      </div>
    </div>

    {open &&
      <Card className="p-6">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">
              {editing ? 'Edit court' : 'New court'}
            </p>
            <h3 className="text-xl font-black">Court configuration</h3>
          </div>
          <button onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <input
            placeholder="Court name"
            value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })}
          />
          <Select
            value={form.type}
            onChange={e => setForm({ ...form, type: e.target.value as any })}
          >
            <option>Premium</option>
            <option>Standard</option>
          </Select>
          <label>Floor<Select required value={form.floor} onChange={e => setForm({ ...form, floor: e.target.value })}><option>2nd Floor</option><option>6th Floor</option></Select></label>
          <input
            type="number"
            placeholder="Price / 60 min"
            value={form.price}
            onChange={e => setForm({ ...form, price: e.target.value })}
          />
          <input
            className="md:col-span-2"
            placeholder="Features, separated by commas"
            value={form.features}
            onChange={e => setForm({ ...form, features: e.target.value })}
          />
        </div>
        <div className="mt-5 flex gap-2">
          {courtError && <p role="alert" className="text-red-700">{courtError}</p>}<Button disabled={savingCourt} loading={savingCourt} onClick={save}>{editing ? 'Save changes' : 'Create court'}</Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </Card>}

    <div className="flex flex-wrap items-center justify-between gap-3">
      <SegmentedControl value={filter} onChange={setFilter} label="Court status"
        options={['all', 'available', 'maintenance', 'inactive'].map(value => ({ value, label: value.replace(/^./, c => c.toUpperCase()) }))} />
      <p className="text-sm text-zawana-500">Pricing is per 60-minute session.</p>
    </div>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {shown.map(c =>
        <Card key={c.id} className="group overflow-hidden p-0">
          <div
            className={`relative h-28 ${c.type === 'Premium' ? 'bg-zawana-950' : 'bg-zawana-purple'} court-lines`}
          >
            <div className="absolute inset-0 grid place-items-center">
              <div className="h-16 w-28 rounded-lg border border-white/30" />
            </div>
            <div className="absolute left-4 top-4 rounded-full bg-white/10 px-3 py-1 text-[9px] font-black uppercase tracking-widest text-white">
              {c.type}
            </div>
            <button
              onClick={() => edit(c.id)}
              className="absolute right-3 top-3 rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <Pencil size={14} />
            </button>
          </div>
          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-black">{c.name}</h3>
                <p className="mt-1 text-xs text-zawana-500">{courtFloor(c)}</p>
              </div>
              <Badge good={c.status === 'available'}>{c.status}</Badge>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-zawana-500">60 min</p>
                <p className="font-black">{money(c.price)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-widest text-zawana-500">Features</p>
                <p className="max-w-[130px] text-xs font-bold">
                  {c.features.slice(0, 2).join(' · ')}
                </p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                className="flex-1 px-3 py-2"
                variant={c.status === 'maintenance' ? 'secondary' : 'primary'}
                onClick={() =>
                  o.updateCourt(c.id, {
                    status: c.status === 'maintenance' ? 'available' : 'maintenance'
                  })
                }
              >
                {c.status === 'maintenance' ?
                  <>
                    <Check size={14} /> Mark available</> :
                  <>
                    <Wrench size={14} /> Maintenance</>}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>

    <Card className="overflow-hidden">
      <div className="border-b p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Rental flow</p>
            <h3 className="mt-1 text-xl font-black">Today’s court schedule</h3>
          </div>
          <span className="text-xs font-bold text-zawana-500">
            {o.courtBookings.length} booking records</span>
        </div>
      </div>
      <div className="divide-y divide-zawana-950/8">
        {o.courtBookings
          .filter(b => b.date === today)
          .map(b =>
            <div key={b.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-zawana-900">
                <CalendarDays size={17} />
              </div>
              <div className="flex-1">
                <p className="font-black">
                  {b.court} · {b.time}
                </p>
                <p className="text-xs text-zawana-500">
                  {b.customer} · {b.session} min</p>
              </div>
              <Badge>{b.paymentStatus}</Badge>
              <Badge good={b.status === 'confirmed'}>{b.status}</Badge>
            </div>
          )}
      </div>
    </Card>
  </div>
}

function StudentManager({
  showForm,
  setShowForm,
  notify
}: {
  showForm: boolean;
  setShowForm: (x: boolean) => void;
  notify: (s: string) => void
}) {
  const o = useOperations();
  const { user } = useAuth();
  const canDelete = user?.role === 'admin';
  const [editing, setEditing] = useState<any>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const [form, setForm] = useState<any>({
    name: '',
    phone: '',
    className: 'Academy',
    coach: '',
    package: '',
    paymentStatus: 'pending',
    attendance: 0,
    expiryDate: '2026-10-29',
    status: 'active'
  });
  const openEdit = (s: any) => {
    setEditing(s);
    setForm({ ...s });
    setShowForm(true)
  };
  const save = async () => {
    if (!form.name) {
      notify('Student name is required.');
      return }
    try {
      if (editing) await o.updateStudent(editing.id, form);
      else await o.addStudent(form);
      notify(editing ? 'Student updated.' : 'Student registered.');
      setEditing(null);
      setShowForm(false)
    } catch (e: any) {
      notify(e.message || 'Could not save student.')
    }
  };
  const remove = async () => {
    if (!deleting) return;
    try {
      await o.deleteStudent(deleting.id);
      notify(`${deleting.name} deleted.`);
      setDeleting(null)
    } catch (e: any) {
      notify(e.message || 'Delete failed.')
    }
  };
  return <div>
    <div className="mb-4 flex justify-end">
      <Button
        onClick={() => {
          setEditing(null);
          setForm({
            name: '',
            phone: '',
            className: 'Academy',
            coach: '',
            package: '',
            paymentStatus: 'pending',
            attendance: 0,
            expiryDate: '2026-10-29',
            status: 'active'
          });
          setShowForm(true)
        }}
      >
        <Plus size={16} /> Register student</Button>
    </div>
    <AnimatePresence>{showForm &&
      <OpsModal
        title={editing ? 'Edit student' : 'Register student'}
        subtitle="Keep academy student information current."
        onClose={() => setShowForm(false)}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <input
            placeholder="Student name"
            value={form.name || ''}
            onChange={e => setForm({ ...form, name: e.target.value })}
          />
          <input
            placeholder="Phone"
            value={form.phone || ''}
            onChange={e => setForm({ ...form, phone: e.target.value })}
          />
          <input
            placeholder="Class"
            value={form.className || ''}
            onChange={e => setForm({ ...form, className: e.target.value })}
          />
          <input
            placeholder="Coach"
            value={form.coach || ''}
            onChange={e => setForm({ ...form, coach: e.target.value })}
          />
          <input
            placeholder="Package"
            value={form.package || ''}
            onChange={e => setForm({ ...form, package: e.target.value })}
          />
          <input
            type="number"
            min="0"
            max="100"
            placeholder="Attendance %"
            value={form.attendance ?? 0}
            onChange={e => setForm({ ...form, attendance: +e.target.value })}
          />
          <Select
            value={form.paymentStatus || 'pending'}
            onChange={e => setForm({ ...form, paymentStatus: e.target.value })}
          >
            <option value="pending">Payment pending</option>
            <option value="paid">Paid</option>
          </Select>
          <input
            type="date"
            value={form.expiryDate || ''}
            onChange={e => setForm({ ...form, expiryDate: e.target.value })}
          />
          <Select
            value={form.status || 'active'}
            onChange={e => setForm({ ...form, status: e.target.value })}
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
          <Button onClick={save}>
            <Check size={15} /> Save</Button>
        </div>
      </OpsModal>}</AnimatePresence>
    {
      <Table
        headers={[
          'Student',
          'Class',
          'Coach',
          'Package',
          'Payment',
          'Attendance',
          'Expiry',
          'Actions'
        ]}
      >
        {o.students.map(s =>
          <tr key={s.id}>
            <Cell>
              <b>{s.name}</b>
              <p className="text-xs text-zawana-500">{s.phone}</p>
            </Cell>
            <Cell>{s.className}</Cell>
            <Cell>{s.coach}</Cell>
            <Cell>{s.package}</Cell>
            <Cell>
              <Badge good={s.paymentStatus === 'paid'}>{s.paymentStatus}</Badge>
            </Cell>
            <Cell>{s.attendance}%</Cell>
            <Cell>{s.expiryDate}</Cell>
            <Cell>
              <div className="flex gap-2">
                <button
                  className="rounded-xl p-2 hover:bg-zawana-900"
                  onClick={() => openEdit(s)}
                >
                  <Edit3 size={15} />
                </button>
                {canDelete &&
                  <button
                    className="rounded-xl p-2 text-red-600 hover:bg-red-50"
                    onClick={() => setDeleting(s)}
                  >
                    <Trash2 size={15} />
                  </button>}
              </div>
            </Cell>
          </tr>)}
      </Table>
    }
    <AnimatePresence>{deleting &&
      <ConfirmDelete name={deleting.name} onCancel={() => setDeleting(null)} onConfirm={remove} />}</AnimatePresence>
  </div>
}

function Transactions({ business }: { business: Transaction['business'] }) {
  const paymentRevision = usePaymentRevision();
  const [rows, setRows] = useState<any[]>([]),
    [page, setPage] = useState(1),
    [pageInfo, setPageInfo] = useState<any>({ total: 0, totalPages: 0 }),
    [search, setSearch] = useState(''),
    [query, setQuery] = useState(''),
    [item, setItem] = useState(''),
    [status, setStatus] = useState(''),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '20', business });
    if (query) params.set('q', query);
    if (item) params.set('item', item);
    if (status) params.set('status', status);
    get<any>(`/transactions?${params}`)
      .then(r => {
        if (!alive) return;
        setRows(r.data || []);
        setPageInfo(r.pagination || { total: 0, totalPages: 0 });
        setError('')
      })
      .catch((e: any) => {
        if (alive) setError(e.message || 'Could not load transactions.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      });
    return () => {
      alive = false
    }
  }, [business, page, query, item, status, paymentRevision]);
  return <div>
    <form
      className="mb-4 grid gap-3 rounded-2xl border border-zawana-950/10 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={e => {
        e.preventDefault();
        setPage(1);
        setQuery(search.trim())
      }}
    >
      <input
        aria-label="Search transactions"
        placeholder="Search customer or transaction ID"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <input
        aria-label="Filter by item or product"
        placeholder="Filter item / product"
        value={item}
        onChange={e => {
          setPage(1);
          setItem(e.target.value)
        }}
      />
      <Select
        aria-label="Filter status"
        value={status}
        onChange={e => {
          setPage(1);
          setStatus(e.target.value)
        }}
      >
        <option value="">All statuses</option>
        <option value="paid">Paid</option>
        <option value="pending">Pending</option>
        <option value="refunded">Refunded</option>
      </Select>
      <Button>Search transactions</Button>
    </form>
    {error &&
      <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
        {error}
      </p>}
    {loading ?
      <Card className="h-24 animate-pulse bg-zawana-950/5" /> : rows.length ?
      <>
        <div className="hidden md:block">
          <Table
            paginate={false}
            headers={['ID', 'Customer', 'Item / product', 'Final Amount', 'Payment', 'Status']}
          >
            {rows.map(t =>
              <tr key={t.id}>
                <Cell>{t.id}</Cell>
                <Cell>{t.customer}</Cell>
                <Cell>{t.item}</Cell>
                <Cell>
                  <b>{money(t.finalAmount)}</b>
                </Cell>
                <Cell>{t.paymentMethod}{t.status === "paid" && t.confirmationMode && t.confirmationMode !== "LEGACY" && <p className="mt-1 text-[10px] text-zawana-500">{t.confirmationMode === "SIMULATED" ? "Simulated confirmation" : "Manually confirmed"}</p>}</Cell>
                <Cell>
                  <Badge good={t.status === 'paid'}>{t.status}</Badge>
                </Cell>
              </tr>
            )}
          </Table>
        </div>
        <div className="space-y-3 md:hidden">
          {rows.map(t =>
            <Card key={t.id} className="p-4">
              <div className="flex justify-between gap-3">
                <b>{t.customer}</b>
                <b>{money(t.finalAmount)}</b>
              </div>
              <p className="mt-2 text-sm">{t.item}</p>
              <p className="mt-1 text-xs text-zawana-500">
                {t.date} · {t.paymentMethod} · {t.status}
              </p>
              <p className="mt-1 text-[10px] text-zawana-400">{t.id}</p>
            </Card>)}
        </div>
        <Pagination
          page={page}
          totalPages={pageInfo.totalPages || 0}
          total={pageInfo.total || 0}
          onPage={setPage}
        />
      </> :
      <Empty
        title="No matching transactions"
        body="Try another product, item or status filter."
      />}
  </div>
}

function ProductManager({ notify }: { notify: (s: string) => void }) {
  const o = useOperations();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [catName, setCatName] = useState('');

  const [search, setSearch] = useState(''),
    [categoryFilter, setCategoryFilter] = useState(''),
    [statusFilter, setStatusFilter] = useState(''),
    [page, setPage] = useState(1);

  const filteredProducts = o.products.filter(
    p =>
      (!search || `${p.name} ${p.sku} ${p.barcode}`.toLowerCase().includes(search.toLowerCase())) &&
      (!categoryFilter || p.category === categoryFilter) &&
      (!statusFilter || p.status === statusFilter)
  );

  const pageSize = 12,
    totalPages = Math.ceil(filteredProducts.length / pageSize),
    pageRows = filteredProducts.slice((page - 1) * pageSize, page * pageSize);

  const [form, setForm] = useState<any>({
    name: '',
    price: '',
    category: 'General',
    description: '',
    sku: '',
    barcode: '',
    stock: 0,
    cost: 0,
    tax: 0,
    status: 'active',
    imageUrl: null
  });

  const reset = () => {
    setEditing(null);
    setForm({
      name: '',
      price: '',
      category: o.categories[0]?.name || 'General',
      description: '',
      sku: `SKU-${Date.now()}`,
      barcode: '',
      stock: 0,
      cost: 0,
      tax: 0,
      status: 'active',
      imageUrl: null
    });
    setOpen(true)
  };

  const edit = (p: any) => {
    setEditing(p);
    setForm({ ...p });
    setOpen(true)
  };

  const save = async () => {
    try {
      const category = o.categories.find(c => c.name === form.category);
      const data = {
        ...form,
        price: +form.price,
        stock: +form.stock,
        cost: +form.cost,
        tax: +form.tax,
        categoryId: category?.id || null
      };
      if (editing) await o.updateProduct(editing.id, data);
      else
        await o.addProduct({
          ...data,
          sku: form.sku || `SKU-${Date.now()}`,
          barcode: form.barcode || `BAR-${Date.now()}`
        });
      setOpen(false);
      notify(editing ? 'Product updated.' : 'Product created.')
    } catch (e: any) {
      notify(e.message || 'Could not save product.')
    }
  };

  const remove = async (p: any) => {
    if (!confirm(`Delete ${p.name}?`)) return;
    try {
      await o.deleteProduct(p.id);
      notify('Product deleted.')
    } catch (e: any) {
      notify(e.message || 'Delete failed.')
    }
  };

  const addCategory = async () => {
    if (!catName.trim()) return;
    try {
      await o.addCategory({ name: catName.trim(), active: true });
      setCatName('');
      notify('Category created.')
    } catch (e: any) {
      notify(e.message || 'Category already exists.')
    }
  };

  const importCsv = async (file: File) => {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) {
      notify('CSV is empty.');
      return }
    const parse = (line: string) => {
      const out: string[] = [];
      let cur = '',
        q = false;
      for (const ch of line) {
        if (ch === '"') q = !q;
        else if (ch === ',' && !q) {
          out.push(cur.trim());
          cur = ''
        } else cur += ch
      }
      out.push(cur.trim());
      return out
    };
    const headers = parse(lines[0]).map(x => x.toLowerCase());
    const rows = lines
      .slice(1)
      .map(line => {
        const v = parse(line);
        const x: any = {};
        headers.forEach((h, i) =>x[h] = v[i] ?? '');
        return {
          name: x.name,
          price: Number(x.price || 0),
          category: x.category || 'General',
          description: x.description || '',
          sku: x.sku || `SKU-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          barcode: x.barcode || `BAR-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          stock: Number(x.stock || 0),
          cost: Number(x.cost || 0),
          tax: Number(x.tax || 0),
          status:(x.status === 'inactive' ? 'inactive' : 'active')}
      })
      .filter(x => x.name && x.price >= 0);
    try {
      const r = await post<any>('/store/products/import', { rows });
      await o.refresh();
      notify(`${r.imported} products imported.`)
    } catch (e: any) {
      notify(e.message || 'CSV import failed.')
    }
  };

  return <div>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm text-zawana-500">Manage retail products, pricing, stock defaults and categories.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-black">
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) importCsv(f);
              e.currentTarget.value = ''
            }}
          />CSV import</label>
        <a
          href="/store-products-template.csv"
          download
          className="inline-flex items-center rounded-xl border bg-white px-4 py-2 text-sm font-black"
        >Download template</a>
        <Button variant="secondary" onClick={() => setCatOpen(true)}>Manage categories</Button>
        <Button onClick={reset}>
          <PackagePlus size={16} /> Add product</Button>
      </div>
    </div>

    <Card className="mb-3 p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_220px_180px]">
        <input
          aria-label="Search products"
          placeholder="Search name, SKU or barcode"
          value={search}
          onChange={e => {
            setSearch(e.target.value);
            setPage(1)
          }}
        />
        <Select
          aria-label="Filter products by category"
          value={categoryFilter}
          onChange={e => {
            setCategoryFilter(e.target.value);
            setPage(1)
          }}
        >
          <option value="">All categories</option>
          {o.categories.map(c =>
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          )}
        </Select>
        <Select
          aria-label="Filter products by status"
          value={statusFilter}
          onChange={e => {
            setStatusFilter(e.target.value);
            setPage(1)
          }}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </Select>
      </div>
    </Card>

    <Table
      paginate={false}
      headers={[
        'Product',
        'SKU / Barcode',
        'Category',
        'Stock',
        'Cost',
        'Price',
        'Status',
        'Actions'
      ]}
    >
      {pageRows.map(p =>
        <tr key={p.id}>
          <Cell>
            <div className="flex items-center gap-3">
              {p.imageUrl ?
                <img
                  src={mediaImageSrc(p.imageUrl)}
                  alt=""
                  className="h-12 w-12 rounded-lg object-cover"
                /> :
                <div className="h-12 w-12 rounded-lg bg-zawana-50" />}
              <div>
                <b>{p.name}</b>
                <p className="text-xs text-zawana-500">{p.description}</p>
              </div>
            </div>
          </Cell>
          <Cell>
            {p.sku}
            <br />
            <span className="text-xs text-zawana-500">{p.barcode}</span>
          </Cell>
          <Cell>{p.category}</Cell>
          <Cell>
            <span className={p.stock <= 5 ? 'font-black text-red-600' : 'font-bold'}>
              {p.stock}
            </span>
          </Cell>
          <Cell>{money(p.cost)}</Cell>
          <Cell>{money(p.price)}</Cell>
          <Cell>
            <Badge good={p.status === 'active'}>{p.status}</Badge>
          </Cell>
          <Cell>
            <div className="flex gap-1">
              <button className="rounded-xl p-2 hover:bg-zawana-950/5" onClick={() => edit(p)}>
                <Edit3 size={15} />
              </button>
              <button
                className="rounded-xl p-2 text-red-600 hover:bg-red-50"
                onClick={() => remove(p)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </Cell>
        </tr>
      )}
    </Table>
    {!pageRows.length &&
      <Empty title="No products match" body="Adjust the category, status or search filter." />}
    <Pagination
      page={page}
      totalPages={totalPages}
      total={filteredProducts.length}
      onPage={setPage}
    />

    <AnimatePresence>{open &&
      <OpsModal
        title={editing ? 'Edit product' : 'Add product'}
        subtitle="Product prices are tax-exclusive; tax is added at checkout."
        onClose={() => setOpen(false)}
      >
        <div className="grid gap-4 md:grid-cols-2">
          {[
            ['name', 'Product name'],
            ['sku', 'SKU'],
            ['barcode', 'Barcode'],
            ['price', 'Selling price'],
            ['cost', 'Cost'],
            ['stock', 'Opening stock'],
            ['tax', 'Tax rate (%) · exclusive']
          ].map(([k, l]) =>
            <label key={k} className="text-sm">
              <span className="text-[11px] font-black uppercase tracking-wider text-zawana-500">
                {l}
              </span>
              <input
                className="mt-1"
                type={['price', 'cost', 'stock', 'tax'].includes(k) ? 'number' : 'text'}
                value={form[k] ?? ''}
                onChange={e => setForm({ ...form, [k]: e.target.value })}
              />
            </label>
          )}
          <label className="text-sm">
            <span className="text-[11px] font-black uppercase tracking-wider text-zawana-500">Category</span>
            <Select
              className="mt-1"
              value={form.category}
              onChange={e => setForm({ ...form, category: e.target.value })}
            >
              {o.categories.map(c =>
                <option key={c.id}>{c.name}</option>
              )}
              <option>General</option>
            </Select>
          </label>
          <label className="text-sm">
            <span className="text-[11px] font-black uppercase tracking-wider text-zawana-500">Status</span>
            <Select
              className="mt-1"
              value={form.status}
              onChange={e => setForm({ ...form, status: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </label>
          <label className="text-sm md:col-span-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-zawana-500">Description</span>
            <textarea
              className="mt-1"
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
            />
          </label>
        </div>
        <div className="mt-4">
          <ImageUpload
            label="Product image"
            value={form.imageUrl}
            onChange={imageUrl => setForm({ ...form, imageUrl })}
          />
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={save}>Save product</Button>
        </div>
      </OpsModal>}</AnimatePresence>

    <AnimatePresence>{catOpen &&
      <OpsModal
        title="Product categories"
        subtitle="Create, rename or deactivate store categories."
        onClose={() => setCatOpen(false)}
      >
        <div className="flex gap-2">
          <input
            className="flex-1"
            placeholder="New category"
            value={catName}
            onChange={e => setCatName(e.target.value)}
          />
          <Button onClick={addCategory}>Add</Button>
        </div>
        <div className="mt-5 space-y-2">
          {o.categories.map(c =>
            <div key={c.id} className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <b>{c.name}</b>
                <p className="text-xs text-zawana-500">{c.active ? 'Active' : 'Inactive'}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className="px-3 py-2"
                  onClick={async () => {
                    const n = prompt('Category name', c.name);
                    if (n && n !== c.name) await o.updateCategory(c.id, { name: n })
                  }}
                >Rename</Button>
                <Button
                  variant="danger"
                  className="px-3 py-2"
                  onClick={async () => {
                    if (confirm(`Delete ${c.name}?`)) await o.deleteCategory(c.id)
                  }}
                >Delete</Button>
              </div>
            </div>
          )}
        </div>
      </OpsModal>}</AnimatePresence>
  </div>
}

function CategoryManager({ notify }: { notify: (s: string) => void }) {
  const o = useOperations();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const save = async () => {
    if (!name.trim()) return;
    try {
      if (editing) await o.updateCategory(editing.id, { name: name.trim() });
      else await o.addCategory({ name: name.trim(), active: true });
      setName('');
      setEditing(null);
      notify(editing ? 'Category updated.' : 'Category created.')
    } catch (e: any) {
      notify(e.message || 'Could not save category.')
    }
  };
  return <div>
    <Card className="mb-5 p-6">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          className="flex-1"
          placeholder="Category name"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') save()
          }}
        />
        <Button onClick={save}>{editing ? 'Save changes' : 'Add category'}</Button>
        {editing &&
          <Button
            variant="secondary"
            onClick={() => {
              setEditing(null);
              setName('')
            }}
          >Cancel</Button>}
      </div>
    </Card>
    <Table headers={['Category', 'Status', 'Actions']}>
      {o.categories.map(c =>
        <tr key={c.id}>
          <Cell>
            <b>{c.name}</b>
          </Cell>
          <Cell>
            <Badge good={c.active}>{c.active ? 'Active' : 'Inactive'}</Badge>
          </Cell>
          <Cell>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="px-3 py-2"
                onClick={() => {
                  setEditing(c);
                  setName(c.name)
                }}
              >
                <Edit3 size={14} /> Edit</Button>
              <Button
                variant="danger"
                className="px-3 py-2"
                onClick={async () => {
                  if (confirm(`Delete ${c.name}?`)) {
                    try {
                      await o.deleteCategory(c.id);
                      notify('Category deleted.')
                    } catch (e: any) {
                      notify(e.message || 'Delete failed.')
                    }
                  }
                }}
              >
                <Trash2 size={14} /> Delete</Button>
            </div>
          </Cell>
        </tr>
      )}
    </Table>
  </div>
}

function Inventory({ notify }: { notify: (message: string) => void }) {
  const o = useOperations();
  const [category, setCategory] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const rows = o.products.filter(
    p =>
      (!category || p.category === category) &&
      (!status ||
        (status === 'low'
          ? p.stock <= 5
          : status === 'healthy'
            ? p.stock > 5
            : p.status === status))
  );
  const pageSize = 15,
    totalPages = Math.ceil(rows.length / pageSize),
    visible = rows.slice((page - 1) * pageSize, page * pageSize);
  return <div>
    <div className="mb-5 grid gap-4 sm:grid-cols-3">
      <Stat label="SKUs" value={o.products.length} />
      <Stat label="Low stock" value={o.metrics.lowStock} />
      <Stat label="Categories" value={o.categories.length} />
    </div>
    <Card className="mb-3 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Select
          aria-label="Filter inventory by category"
          value={category}
          onChange={e => {
            setCategory(e.target.value);
            setPage(1)
          }}
        >
          <option value="">All categories</option>
          {o.categories.map(c =>
            <option value={c.name} key={c.id}>
              {c.name}
            </option>
          )}
        </Select>
        <Select
          aria-label="Filter inventory status"
          value={status}
          onChange={e => {
            setStatus(e.target.value);
            setPage(1)
          }}
        >
          <option value="">All inventory statuses</option>
          <option value="low">Low stock</option>
          <option value="healthy">Healthy stock</option>
          <option value="active">Active products</option>
          <option value="inactive">Inactive products</option>
        </Select>
      </div>
    </Card>
    <Table
      paginate={false}
      headers={['Product', 'Category', 'Stock', 'Status', 'Quick adjustment']}
    >
      {visible.map(p =>
        <tr key={p.id}>
          <Cell>
            <b>{p.name}</b>
          </Cell>
          <Cell>{p.category}</Cell>
          <Cell>{p.stock}</Cell>
          <Cell>
            {p.stock <= 5 ? <Badge>Low stock</Badge> : <Badge good>Healthy</Badge>}
            <span className="ml-2 text-xs text-zawana-500">{p.status}</span>
          </Cell>
          <Cell>
            <div className="flex gap-2">
              <Button
                className="px-3 py-2"
                onClick={() =>
                  void o
                    .adjustStock(p.id, 1, 'Manual stock receive')
                    .then(() => notify(`${p.name} stock increased.`))
                    .catch((e: any) => notify(e.message || 'Could not update stock.'))
                }
              >
                <Plus size={14} />
              </Button>
              <Button
                variant="secondary"
                className="px-3 py-2"
                onClick={() =>
                  void o
                    .adjustStock(p.id, -1, 'Manual stock removal')
                    .then(() => notify(`${p.name} stock decreased.`))
                    .catch((e: any) => notify(e.message || 'Could not update stock.'))
                }
              >
                <Minus size={14} />
              </Button>
            </div>
          </Cell>
        </tr>
      )}
    </Table>
    {!visible.length &&
      <Empty title="No inventory matches" body="Adjust the category or stock status." />}
    <Pagination page={page} totalPages={totalPages} total={rows.length} onPage={setPage} />
  </div>
}

function StoreOrders({ notify }: { notify: (s: string) => void }) {
  const o = useOperations();
  return <Table headers={['Order', 'Customer', 'Total', 'Paid', 'Remaining', 'Due', 'Status']}>
    {o.storeOrders.length ?
      o.storeOrders.map(x =>
        <tr key={x.id}>
          <Cell>{x.id}</Cell>
          <Cell>{x.customer}</Cell>
          <Cell>{money(x.total)}</Cell>
          <Cell>{money(x.paid)}</Cell>
          <Cell>{money(x.total - x.paid)}</Cell>
          <Cell>{x.dueDate || '—'}</Cell>
          <Cell>
            <Badge>{x.status}</Badge>
            {x.status === 'pending' && <Button variant="secondary" onClick={async () => { try { await startPayment('/payments/confirm', { resourceType: 'store_order', resourceId: x.id }); await o.refresh(); } catch (error) { notify(error instanceof Error ? error.message : 'Payment failed.'); } }}>Confirm manual payment</Button>}
          </Cell>
        </tr>
      ) :
      <tr>
        <Cell>
          <span className="text-zawana-500">No store orders yet. POS pay-later orders will appear here.</span>
        </Cell>
        <Cell>—</Cell>
        <Cell>—</Cell>
        <Cell>—</Cell>
        <Cell>—</Cell>
        <Cell>—</Cell>
        <Cell>—</Cell>
      </tr>}
  </Table>
}

function CafeOrders({ notify }: { notify: (s: string) => void }) {
  const o = useOperations();
  const lanes = ['NEW', 'PREPARING', 'READY', 'DELIVERING', 'COMPLETED'];

  const advance = async (order: any) => {
    const next =
      order.status === 'NEW'
        ? 'PREPARING'
        : order.status === 'PREPARING'
          ? 'READY'
          : order.status === 'READY'
            ?(order.location === 'Cafe'
              ? 'COMPLETED'
              : 'DELIVERING'): 'COMPLETED';
    try {
      await o.updateCafeOrder(order.id, next as any);
      notify(`${order.orderNumber || 'Order'} moved to ${next.toLowerCase()}.`)
    } catch (e: any) {
      notify(e.message || 'Could not update order status.')
    }
  };

  const cancel = async (order: any) => {
    try {
      await o.updateCafeOrder(order.id, 'CANCELLED' as any);
      notify(`${order.orderNumber || 'Order'} cancelled.`)
    } catch (e: any) {
      notify(e.message || 'Could not cancel order.')
    }
  };

  const settle = async (order: any) => {
    try {
      await patch(`/cafe/orders/${order.id}/payment`, { paymentMethod: 'CASH', confirmed: true });
      await o.refresh();
      notify('Cash payment recorded.')
    } catch (e: any) {
      notify(e.message || 'Could not record payment.')
    }
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-zawana-500">Kitchen queue, delivery location, and payment status.</p>
      <Button variant="secondary" onClick={() => void o.refresh()}>
        <RotateCcw size={14} /> Refresh orders</Button>
    </div>
    <div className="grid gap-4 xl:grid-cols-4">
      {lanes.slice(0, 4).map(status => {
        const orders = o.cafeOrders.filter(order => order.status === status);
        return <section key={status} className="min-w-0 rounded-2xl bg-zawana-950/[.035] p-3">
          <div className="mb-3 flex items-center justify-between px-1">
            <h3 className="text-xs font-black uppercase tracking-widest">
              {status.replace('_', ' ')}
            </h3>
            <Badge>{orders.length}</Badge>
          </div>
          <div className="space-y-3">
            {orders.map(order =>
              <Card key={order.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-zawana-gold">
                      {order.orderNumber || order.id.slice(-8)}
                    </p>
                    <h4 className="mt-1 font-black">{order.customer}</h4>
                  </div>
                  <Badge good={order.paymentStatus === 'paid'}>
                    {order.paymentStatus === 'paid'
                      ? 'Paid'
                      : String(order.paymentMethod).replace('_', ' ')}
                  </Badge>
                </div>
                <p className="mt-2 flex items-center gap-1 text-xs font-bold text-zawana-600">
                  <MapPin size={13} />
                  {order.location || order.floor}
                  {order.court?.name ? ` · ${order.court.name}` : ''}
                </p>
                <div className="my-3 space-y-1 border-y py-3 text-xs">
                  {order.items.map((item, index) =>
                    <div
                      key={`${item.id || item.name}-${index}`}
                      className="flex justify-between gap-3"
                    >
                      <span>
                        {item.quantity} Ã— {item.name}
                      </span>
                      <b>{money(item.quantity * item.price)}</b>
                    </div>
                  )}
                </div>
                <div className="flex justify-between text-sm">
                  <span>Total</span>
                  <b>
                    {money(
                      order.total ??
                        order.items.reduce((sum, item) => sum + item.quantity * item.price, 0)
                    )}
                  </b>
                </div>
                <p className="mt-1 text-[10px] text-zawana-500">
                  {new Date(order.orderTime).toLocaleString()}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {order.paymentStatus !== 'paid' && order.paymentMethod === 'PAY_LATER' &&
                    <Button
                      variant="secondary"
                      className="px-3 py-2"
                      onClick={() => void settle(order)}
                    >Collect cash</Button>}
                  <Button className="px-3 py-2" onClick={() => void advance(order)}>
                    {status === 'NEW'
                      ? 'Start preparing'
                      : status === 'PREPARING'
                        ? 'Mark ready'
                        : status === 'READY' && order.location !== 'Cafe'
                          ? 'Send delivery'
                          : 'Complete'}
                  </Button>
                  {['NEW', 'PREPARING'].includes(status) &&
                    <Button
                      variant="danger"
                      className="px-3 py-2"
                      onClick={() => void cancel(order)}
                    >Cancel</Button>}
                </div>
              </Card>)}
            {!orders.length &&
              <p className="rounded-xl border border-dashed p-5 text-center text-xs text-zawana-400">No {status.toLowerCase()} orders.</p>}
          </div>
        </section>
      })}
    </div>
    <details className="rounded-2xl border bg-white p-4">
      <summary className="cursor-pointer text-sm font-black">Completed and cancelled orders</summary>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {o.cafeOrders
          .filter(order => ['COMPLETED', 'CANCELLED'].includes(order.status))
          .map(order =>
            <div key={order.id} className="rounded-xl bg-zawana-50 p-3 text-sm">
              <div className="flex justify-between gap-2">
                <b>{order.orderNumber || order.id}</b>
                <Badge>{order.status}</Badge>
              </div>
              <p className="mt-1">
                {order.customer} · {order.location || order.floor}
              </p>
              <p className="mt-1 text-xs text-zawana-500">
                {money(order.total || 0)} · {order.paymentStatus}
              </p>
            </div>
          )}
      </div>
    </details>
  </div>
}

function CafeMenu() {
  const o = useOperations();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({
    name: '',
    category: 'Coffee',
    description: '',
    price: '',
    available: true,
    imageUrl: null
  });

  const reset = () => {
    setEditing(null);
    setForm({
      name: '',
      category: 'Coffee',
      description: '',
      price: '',
      available: true,
      imageUrl: null
    });
    setOpen(true)
  };

  const edit = (m: any) => {
    setEditing(m);
    setForm({ ...m });
    setOpen(true)
  };

  const save = async () => {
    try {
      const data = { ...form, price: +form.price };
      if (editing) await o.updateMenuItem(editing.id, data);
      else await o.addMenuItem(data);
      setOpen(false)
    } catch (e: any) {
      window.dispatchEvent(
        new CustomEvent('zawana-toast', { detail: e.message || 'Could not save menu item.' })
      )
    }
  };

  return <div>
    <div className="mb-5 flex items-center justify-between">
      <p className="text-sm text-zawana-500">Cafe menu photos appear in POS and customer ordering.</p>
      <Button onClick={reset}>
        <Plus size={15} /> Add menu item</Button>
    </div>

    <Table headers={['Item', 'Category', 'Price', 'Availability', 'Actions']}>
      {o.menu.map(m =>
        <tr key={m.id}>
          <Cell>
            <div className="flex items-center gap-3">
              {m.imageUrl ?
                <img
                  src={mediaImageSrc(m.imageUrl)}
                  alt=""
                  className="h-12 w-12 rounded-lg object-cover"
                /> :
                <div className="h-12 w-12 rounded-lg bg-zawana-50" />}
              <div>
                <b>{m.name}</b>
                <p className="text-xs text-zawana-500">{m.description}</p>
              </div>
            </div>
          </Cell>
          <Cell>{m.category}</Cell>
          <Cell>{money(m.price)}</Cell>
          <Cell>
            <Badge good={m.available}>{m.available ? 'Available' : 'Hidden'}</Badge>
          </Cell>
          <Cell>
            <div className="flex gap-1">
              <button className="rounded-xl p-2" onClick={() => edit(m)}>
                <Edit3 size={15} />
              </button>
              <button
                className="rounded-xl p-2 text-red-600"
                onClick={async () => {
                  if (confirm(`Delete ${m.name}?`)) await o.deleteMenuItem(m.id)
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </Cell>
        </tr>
      )}
    </Table>

    <AnimatePresence>{open &&
      <OpsModal
        title={editing ? 'Edit menu item' : 'Add menu item'}
        onClose={() => setOpen(false)}
      >
        <div className="grid gap-4">
          <input
            placeholder="Item name"
            value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })}
          />
          <input
            placeholder="Category"
            value={form.category}
            onChange={e => setForm({ ...form, category: e.target.value })}
          />
          <input
            type="number"
            min="0"
            placeholder="Price"
            value={form.price}
            onChange={e => setForm({ ...form, price: e.target.value })}
          />
          <textarea
            placeholder="Description"
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
          />
          <ImageUpload
            label="Menu item image"
            value={form.imageUrl}
            onChange={imageUrl => setForm({ ...form, imageUrl })}
          />
          <label className="flex items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={form.available}
              onChange={e => setForm({ ...form, available: e.target.checked })}
            /> Available for POS / customer ordering</label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={save}>Save menu item</Button>
        </div>
      </OpsModal>}</AnimatePresence>
  </div>
}

function Professional({ role }: { role: UserRole }) {
  const bookingRevision = useBookingRevision(role === 'coach');
  const o = useOperations();
  const [coachBookings, setCoachBookings] = useState<any[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (role !== 'coach') return;
    let active = true;
    get<any[]>('/coach/private-courses')
      .then(rows => {
        if (active) setCoachBookings(rows)
      })
      .catch((e: any) => {
        if (active) setError(e.message || 'Could not load assigned sessions.')
      });
    return () => {
      active = false
    }
  }, [role, bookingRevision]);

  const bookings = role === 'doctor' ? o.appointments : coachBookings;

  const upcoming = coachBookings
    .filter(
      b =>
        ['PENDING_COACH_CONFIRMATION', 'AWAITING_PAYMENT', 'CONFIRMED'].includes(b.status) &&
        b.date >= today
    )
    .slice(0, 5);

  return <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-3">
      <Stat label="Assigned courses" value={bookings.length} />
      <Stat
        label="Needs your response"
        value={coachBookings.filter(b => b.status === 'PENDING_COACH_CONFIRMATION').length}
      />
      <Stat
        label="Upcoming confirmed"
        value={coachBookings.filter(b => b.status === 'CONFIRMED' && b.date >= today).length}
      />
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-6">
        <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Coach workspace</p>
        <h2 className="mt-1 text-2xl font-black">Your sessions, in one place</h2>
        <p className="mt-2 text-sm text-zawana-500">Review requests, manage course responses, and open your calendar.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/coach/bookings">
            <Button>
              <ClipboardList size={15} /> Manage bookings</Button>
          </Link>
          <Link to="/coach/schedule">
            <Button variant="secondary">
              <CalendarDays size={15} /> Open calendar</Button>
          </Link>
        </div>
        {error &&
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>}
      </Card>
      <Card className="p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-zawana-gold">Upcoming sessions</p>
            <h2 className="mt-1 text-xl font-black">Your next courses</h2>
          </div>
          <CalendarDays className="text-zawana-gold" />
        </div>
        {upcoming.length ?
          <div className="mt-4 divide-y divide-zawana-950/8">
            {upcoming.map(b =>
              <div key={b.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>{b.title}</b>
                  <Badge good={b.status === 'CONFIRMED'}>
                    {String(b.status).replaceAll('_', ' ')}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-zawana-500">
                  {b.date} · {b.time}
                </p>
                <p className="mt-1 text-xs text-zawana-500">
                  {b.user?.name || 'Member'} · {b.court?.name || b.location}
                </p>
              </div>
            )}
          </div> :
          <Empty
            title={error ? 'Sessions could not load' : 'No upcoming courses'}
            body={
              error
                ? 'Try again in a moment or open Bookings to reload.'
                : 'New private course requests assigned to you will appear here.'
            }
          />}
      </Card>
    </div>
  </div>
}

function CoachClients() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    get<any[]>('/bookings')
      .then(setRows)
      .catch(() => setRows([]))
  }, []);
  const clients = [
    ...new Map(rows.filter(b => b.user).map(b => [b.user.id, { ...b.user, last: b }])).values()
  ];
  return <Table headers={['Member account', 'Email', 'Latest session', 'Date', 'Booking status']}>
    {clients.map((c: any) =>
      <tr key={c.id}>
        <Cell>
          <b>{c.name}</b>
        </Cell>
        <Cell>{c.email}</Cell>
        <Cell>{c.last.title}</Cell>
        <Cell>{c.last.date}</Cell>
        <Cell>
          <Badge>{String(c.last.status).replaceAll('_', ' ')}</Badge>
        </Cell>
      </tr>
    )}
  </Table>
}

function ProfileCard({ name, role }: { name: string; role: string }) {
  return <Card className="p-7">
    <div className="flex items-center gap-4">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-zawana-950 text-white">
        {name.slice(0, 2)}
      </div>
      <div>
        <h2 className="text-2xl font-black">{name}</h2>
        <p className="text-sm text-zawana-500">{role}</p>
      </div>
    </div>
    <div className="mt-6 grid gap-4 sm:grid-cols-3">
      <div>
        <p className="text-xs text-zawana-500">Email</p>
        <b>doctor@zawana.test</b>
      </div>
      <div>
        <p className="text-xs text-zawana-500">Availability</p>
        <b>Tue / Fri · 10:00–18:00</b>
      </div>
      <div>
        <p className="text-xs text-zawana-500">Permissions</p>
        <b>Clinical workspace only</b>
      </div>
    </div>
  </Card>
}

function NotificationCenter({ role }: { role: UserRole }) {
  const [page,setPage]=useState(1),[busy,setBusy]=useState(''),[actionError,setError]=useState(''),[acted,setActed]=useState<string[]>([]);
  const feed=usePersistentNotificationFeed({page,onPage:setPage});
  const items=feed.data.map(item=>acted.includes(item.id)?{...item,read:true,actionAvailable:false}:item);
  const error=actionError||feed.error,loading=feed.loading&&!items.length;
  const load=feed.refresh,markRead=feed.markRead;

  const decide = async (item: any, decision: 'accept' | 'decline') => {
    if (!item.entityId || busy) return;
    setBusy(item.id);
    setError('');
    try {
      const result = await post<{ paymentStatus: string }>(`/coach/private-courses/${item.entityId}/decision`, { decision });
      await markNotificationsRead([item.id]).catch(()=>{});
      setActed(ids=>[...ids,item.id]);void load();
      window.dispatchEvent(
        new CustomEvent('zawana-toast', {
          detail:
            decision === 'accept'
              ? result.paymentStatus === 'paid' ? 'Paid session approved.' : 'Request accepted. The member has 24 hours to pay.'
              : 'Request declined; the reservation was released.'
        })
      );
    } catch (e: any) {
      setError(e.message || 'Could not update the private course request.')
    } finally {
      setBusy('')
    }
  };

  const confirmBooking = async (item: any) => {
    if (!item.entityId || busy) return;
    setBusy(item.id);
    setError('');
    try {
      await startPayment(`/member/private-courses/${item.entityId}/pay`);
      await load();
    } catch (e: any) {
      setError(e.message || 'Could not confirm this booking.')
    } finally {
      setBusy('')
    }
  };

  const cancelBooking = async (item: any) => {
    if (!item.entityId || busy) return;
    setBusy(item.id);
    setError('');
    try {
      await post(`/member/private-courses/${item.entityId}/cancel`, {});
      await markNotificationsRead([item.id]).catch(()=>{});
      setActed(ids=>[...ids,item.id]);void load();
      window.dispatchEvent(
        new CustomEvent('zawana-toast', {
          detail: 'Private course cancelled. The court and coach reservation were released.'
        })
      )
    } catch (e: any) {
      setError(e.message || 'Could not cancel this booking.')
    } finally {
      setBusy('')
    }
  };

  if (loading) return <Card className="p-6">Loading notifications…</Card>;

  return <div className="space-y-3" aria-busy={feed.loading}>
    {error &&
      <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
        {error}
      </p>}
    {items.map(item => {
      const courseRequest =
        role === 'coach' && item.actionAvailable!==false &&
        item.type === 'booking' &&
        item.entityType === 'booking' &&
        item.entityId &&
        item.title?.toLowerCase().includes('private course request');
      const memberPay =
        role === 'member' && item.actionAvailable!==false &&
        item.type === 'booking' &&
        item.entityType === 'booking' &&
        item.entityId &&
        item.title === 'Coach confirmed your private course';
      return <Card
        key={item.id}
        data-notification-id={item.id}
        className={`p-5 ${item.read ? '' : 'border-zawana-gold/40 bg-zawana-accent/[0.035]'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <Badge>{role.replace('_', ' ')}</Badge>
          <span className="text-xs text-zawana-500">
            {new Date(item.createdAt).toLocaleString()}
          </span>
        </div>
        <h3 className={`mt-3 flex items-center gap-2 text-lg ${item.read?"font-medium":"font-semibold"}`}>{item.title}{!item.read&&<span className="h-2 w-2 shrink-0 rounded-full bg-zawana-accent"><span className="sr-only">Unread</span></span>}</h3>
        <p className="mt-1 text-sm text-zawana-500">{item.body}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {courseRequest ?
            <>
              <Button disabled={!!busy} onClick={() => void decide(item, 'accept')}>
                {busy === item.id ? 'Saving…' : 'Accept request'}
              </Button>
              <Button
                variant="danger"
                disabled={!!busy}
                onClick={() => void decide(item, 'decline')}
              >
                {busy === item.id ? 'Saving…' : 'Decline'}
              </Button>
            </> : memberPay ?
            <>
              <Button
                variant="danger"
                disabled={!!busy}
                onClick={() => void cancelBooking(item)}
              >
                {busy === item.id ? 'Saving…' : 'Cancel booking'}
              </Button>
              <Button disabled={!!busy} onClick={() => void confirmBooking(item)}>
                {busy === item.id ? 'Starting payment…' : 'Confirm simulated payment'}
              </Button>
            </> :
            item.link &&
              <Link
                onClick={() => void markRead(item.id)}
                to={item.link}
                className="inline-flex min-h-11 items-center rounded-xl bg-zawana-950 px-4 py-2 text-xs font-black text-white"
              >
                {item.actionLabel || 'Open'}
              </Link>}
          {!courseRequest && !memberPay && !item.read &&
            <Button
              variant="secondary"
              className="px-4 py-2"
              onClick={() => void markRead(item.id)}
            >Mark read</Button>}
        </div>
      </Card>
    })}
    {!items.length &&
      <Empty
        title="You’re all caught up"
        body="New booking and payment updates will appear here."
      />}
    <HistoryPagination page={page} totalPages={feed.pagination.totalPages} total={feed.pagination.total} pageSize={20} noun="notifications" label="Notification history pagination" disabled={feed.loading} onPage={setPage}/>
  </div>
}

