import { rangeOf, slotOverlaps, courtSlots } from "../operations/OperationsPrimitives";
import { CourtSelectionManager, type CourtSelectionEntry } from "./CourtSelectionManager";
import { BulkRefundDialog } from "../BulkRefundDialog";
import { useBookingRevision } from "../../hooks/useBookingRevision";
import { RefundDialog } from "../RefundWorkflow";
import { RemoveWeeklyClassDialog } from "./RemoveWeeklyClassDialog";
import { canCombineRentals, type RentalCustomer } from "./rentalSelection";
import { CourtActionMenu } from "./CourtActionMenu";
import { BookingContextSummary, StaffRescheduleRequestDialog } from "../BookingRequestWorkflow";
import { HolidayManagement } from "./HolidayManagement";
import { DeskMoveDialog, type MoveSource } from "./DeskMoveDialog";
import { DeskBatchBookingDialog, deskSelectionKey, type DeskSelection } from "./DeskBatchBookingDialog";
import { CourtTimetable, type DeskStatus } from "./CourtTimetable";
import { courtFloor } from "./timetable";
import { DeskPrivateCourseDialog } from "./DeskPrivateCourseDialog";
import { shiftDateKey } from "../../utils/bookingDates";
import { bookingClock, bookingHasStarted } from "../../utils/bookingTime";
import { useBookingClock } from "../../hooks/useBookingClock";
import { AnimatePresence } from "framer-motion";
import { Select } from "../Select";
import { useState, useEffect, useCallback, useRef } from "react";
import { Search, ChevronRight, ChevronLeft } from "lucide-react";
import { Button, Empty } from "../UI";
import { useOperations } from "../../context/OperationsContext";
import { useAuth } from "../../context/AuthContext";
import type { CourtBooking } from "../../types";
import { get } from "../../api";

export function CourtDesk({ notify, onHolidayChange }: { notify: (s: string) => void; onHolidayChange?: (open: boolean) => void }) {
  const { user } = useAuth();
  const compactSelection = !!user && ['admin', 'badminton_fo'].includes(user.role);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const bookingRevision = useBookingRevision();
  const o = useOperations();
  const [holidayView, setHolidayView] = useState(false);
  const [suspendedClasses, setSuspendedClasses] = useState<{ id: string; title: string; start: string; end: string }[]>([]);
  const [selections, setSelections] = useState<DeskSelection[]>([]);
  type SelectedRecord = RentalCustomer & { id: string; courtId: string; title: string; kind: string; time: string; date: string };
  const [selectedRecords, setSelectedRecords] = useState<SelectedRecord[]>([]);
  const record = selectedRecords[0];
  const [form, setForm] = useState<'rental' | 'weekly' | 'private' | null>(null);
  const [moveSources, setMoveSources] = useState<MoveSource[]>([]);
  const [inviteIds, setInviteIds] = useState<string[]>([]);
  const [bulkRefundIds, setBulkRefundIds] = useState<string[]>([]);
  const [refundId, setRefundId] = useState('');
  const [occurrenceOnly, setOccurrenceOnly] = useState(false);
  const [removeClasses, setRemoveClasses] = useState<SelectedRecord[]>([]);
  const [invalidSelections, setInvalidSelections] = useState<string[]>([]);
  const [checkingSelections, setCheckingSelections] = useState(false);
  const [selectedTime, setSelectedTime] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const [courtQuery, setCourtQuery] = useState('');
  const [floorFilter, setFloorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<DeskStatus>('all');
  const [calendarDate, setCalendarDate] = useState('');
  const [calendarError, setCalendarError] = useState('');
  const [calendarRefreshing, setCalendarRefreshing] = useState(false);
  const availabilityRequest = useRef(0);
  const now = useBookingClock();

  const [date, setDate] = useState(() => bookingClock().date);

  const [courseBookings, setCourseBookings] = useState<any[]>([]);
  const [availabilityBookings, setAvailabilityBookings] = useState<{ id: string; courtId: string; time: string }[]>([]);

  const [saving] = useState(false);
  const [blocks, setBlocks] = useState<any[]>([]);
  const [holiday, setHoliday] = useState<any>(null);
  const [dateOverride, setDateOverride] = useState<any>(null);

  const [bookings, setBookings] = useState<CourtBooking[]>([]);

  const to24 = (value: string) => {
    const r = rangeOf(value);
    if (!r) return null;
    const f = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return { start: f(r.start), end: f(r.end) };
  };

  const refreshBlocks = useCallback(async () => {
    const request = ++availabilityRequest.current;
    setCalendarError(''); setCalendarRefreshing(true);
    try {
      const [availability, weekly, privateBookings, suspended, rentals] = await Promise.all([
        get<any>(`/bookings/availability?date=${date}`),

        get<any[]>(`/court-blocks?date=${date}&courtId=`),
        get<any[]>(`/staff/private-courses/bookings?date=${date}`),
        get<typeof suspendedClasses>(`/holidays/${date}/classes`),
        get<CourtBooking[]>(`/staff/court-desk/rentals?date=${date}`),
      ]);

      const merged = [...(weekly || []), ...(availability.blocks || [])];

      const unique = Array.from(new Map(merged.map((b: any) => [b.id, b])).values());
      if (request !== availabilityRequest.current) return;

      setBookings(rentals);
      setBlocks(unique);
      setSuspendedClasses(suspended);
      setAvailabilityBookings(availability.bookings || []);
      setCourseBookings(privateBookings.filter(b => b.date === date && ['PENDING_COACH_CONFIRMATION', 'AWAITING_PAYMENT', 'CONFIRMED', 'confirmed', 'COMPLETED', 'completed'].includes(b.status)));
      setHoliday(availability.holiday || null);
      setDateOverride(availability.dateOverride || null);
      setCalendarDate(date);
    } catch (error) {
      if (request !== availabilityRequest.current) return;
      const detail = error instanceof Error ? error.message : '';
      setCalendarError(`Availability could not be loaded. ${detail ? `${detail} ` : ''}The server will verify every reservation.`);
    } finally { if (request === availabilityRequest.current) setCalendarRefreshing(false); }
  }, [date]);

  useEffect(() => {
    void refreshBlocks();
  }, [refreshBlocks, o.courtBookings, bookingRevision]);

  const isBlocked = (c: any, t: string) =>
    blocks.some(
      b => b.courtId === c.id && b.active !== false && slotOverlaps(`${b.start} — ${b.end}`, t)
    );

  const isBusy = (c: any, t: string) =>
    dateOverride?.type === 'closed' ||
    bookingHasStarted(date, t, now) ||
    c.status !== 'available' ||
    availabilityBookings.some(b => b.courtId === c.id && slotOverlaps(b.time, t)) ||
    bookings.some(
      b => (b.courtId ? b.courtId === c.id : b.court === c.name) && slotOverlaps(b.time, t) && ['pending', 'confirmed'].includes(b.status.toLowerCase())
    ) ||
    courseBookings.some(b => b.courtId === c.id && slotOverlaps(b.time, t)) ||
    isBlocked(c, t);

  const status = (c: any, t: string) =>
    c.status !== 'available' ? 'maintenance'
      : isBlocked(c, t) ? 'class'
      : dateOverride?.type === 'closed' ? 'blocked'
      : bookingHasStarted(date, t, now) ? 'elapsed'
      : isBusy(c, t) ? 'booked' : 'open';

  const slotPrice = (c: any, t: string) =>
    holiday?.active
      ? Number(holiday.price)
      : Number(c.price) + (courtSlots.indexOf(t) >= 9 ? 5000 : 0);

  const floors = [...new Set(o.managedCourts.map(courtFloor))];
  const visibleCourts = o.managedCourts.filter(c => c.name.toLowerCase().includes(courtQuery.trim().toLowerCase()) && (floorFilter === 'all' || courtFloor(c) === floorFilter))
    .sort((a, b) => courtFloor(a).localeCompare(courtFloor(b)) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const clearSelection = () => { setSelections([]); setSelectedRecords([]); setMenuOpen(false); setSelectionOpen(false); };
  const selectionCount = selections.length + selectedRecords.length;
  useEffect(() => { if (!selectionCount) setSelectionOpen(false); }, [selectionCount]);
  const selectionEntries: CourtSelectionEntry[] = [
    ...selections.map(selection => ({ key: `slot:${deskSelectionKey(selection)}`, court: selection.courtName, date: selection.date, time: selection.time, invalid: invalidSelections.includes(deskSelectionKey(selection))||bookingHasStarted(selection.date,selection.time,now), remove: () => setSelections(rows => rows.filter(row => deskSelectionKey(row) !== deskSelectionKey(selection))) })),
    ...selectedRecords.map(selection => ({ key: `record:${selection.id}|${selection.date}`, court: o.managedCourts.find(court => court.id === selection.courtId)?.name || 'Court unavailable', customer: selection.title, date: selection.date, time: selection.time, ...(selection.kind === 'rental' || selection.kind === 'private' ? { bookingId: selection.id } : {}), remove: () => setSelectedRecords(rows => rows.filter(row => row.id !== selection.id || row.date !== selection.date)) })),
  ];
  const calendarLoading = calendarDate !== date;
  const selectionSignature = JSON.stringify(selections.map(({ courtId, date, time }) => ({ courtId, date, time })));
  useEffect(() => {
    let live = true;
    const selectedSlots: DeskSelection[] = JSON.parse(selectionSignature);
    if (!selectedSlots.length) { setInvalidSelections([]); setCheckingSelections(false); return; }
    setCheckingSelections(true);
    void Promise.all([...new Set(selectedSlots.map(s => s.date))].map(date => get<{ date: string; slots: { courtId: string; time: string; available: boolean; price: number }[] }>(`/court-booking/availability?date=${date}`))).then(calendars => {
      if (!live) return;
      const unavailable = selectedSlots.filter(s => !calendars.find(c => c.date === s.date)?.slots.some(slot => slot.courtId === s.courtId && slot.time === s.time && slot.available)).map(deskSelectionKey);
      setInvalidSelections(unavailable);
      setSelections(previous => previous.map(s => { const price = calendars.find(c => c.date === s.date)?.slots.find(slot => slot.courtId === s.courtId && slot.time === s.time)?.price; return price == null || price === s.price ? s : { ...s, price }; }));
    }).catch(() => { if (live) setInvalidSelections(selectedSlots.map(deskSelectionKey)); }).finally(() => { if (live) setCheckingSelections(false); });
    return () => { live = false; };
  }, [selectionSignature, o.courtBookings, blocks, courseBookings, now.date, now.minute]);
  const changeDate = (value: string) => { if (value && !saving) { setDate(value); setMenuOpen(false); } };
  const selectCourt = (selected: typeof o.managedCourts[number], time = selectedTime) => {
    if (saving || calendarLoading) return;
    if (!time) { notify('Choose a session time or select an available timetable slot first.'); return; }
    if (isBusy(selected, time)) { notify('This session is unavailable. Select its booking for actions.'); return; }
    const selection = { courtId: selected.id, courtName: selected.name, date, time, price: slotPrice(selected, time) };
    const key = deskSelectionKey(selection);
    setSelectedRecords([]); setMenuOpen(false); setSelectedTime(time);
    setSelections(rows => rows.some(row => deskSelectionKey(row) === key) ? rows.filter(row => deskSelectionKey(row) !== key) : rows.length >= 30 ? rows : [...rows, selection]);
  };
  const selectRecord = (next: Omit<SelectedRecord, 'date'>) => {
    if (saving) return;
    setSelections([]); setMenuOpen(false);
    const item = { ...next, date };
    setSelectedRecords(rows => {
      if (rows.some(row => row.id === item.id && row.date === item.date))
        return rows.filter(row => row.id !== item.id || row.date !== item.date);
      if (next.kind === 'private' || rows.some(row => row.kind !== next.kind)) return [item];
      if (rows.length >= 30) return rows;
      return [...rows, item];
    });
  };
  const openAction = (kind: string) => {
    if (!selections.length || checkingSelections || invalidSelections.length || selections.some(selection=>bookingHasStarted(selection.date,selection.time,now))) return;
    if (kind === 'private' && selections.length !== 1) { notify('Private courses support one court per session.'); return; }
    setForm(kind as typeof form); setMenuOpen(false);
  };
  const openMoves = () => {
    if (!selectedRecords.length || !['rental', 'weekly'].includes(record.kind)) return;
    setMoveSources(selectedRecords.map(row => ({ ...row, kind: row.kind === 'rental' ? 'court' : 'weekly' }))); setMenuOpen(false);
  };
  const refreshed = async () => { clearSelection(); setForm(null); setMoveSources([]); await Promise.all([o.refresh(), refreshBlocks()]); notify('Reservations and history updated.'); };
  const selectedCourtIds = selections.filter(s => s.date === date).map(s => s.courtId);

  if (holidayView) return <HolidayManagement showHeading={!onHolidayChange} onBack={() => { setHolidayView(false); onHolidayChange?.(false); void o.refresh(); void refreshBlocks(); }} onChanged={async () => { await o.refresh(); await refreshBlocks(); }} />;
  return <div className="court-desk">
    <div className="desk-toolbar">
      <div className="desk-toolbar__date">
        <Button variant="secondary" aria-label="Previous Day" onClick={() => changeDate(shiftDateKey(date, -1))}><ChevronLeft size={16} /></Button>
        <label><span>Operating day</span><input type="date" value={date} onChange={e => changeDate(e.target.value)} /></label>
        <Button variant="secondary" aria-label="Next Day" onClick={() => changeDate(shiftDateKey(date, 1))}><ChevronRight size={16} /></Button>
        <Button variant="secondary" onClick={() => changeDate(bookingClock().date)}>Today</Button>
      </div>
      <div className="desk-toolbar__tools"><Button variant="secondary" onClick={() => { clearSelection(); setHolidayView(true); onHolidayChange?.(true); }}>Holiday</Button><label className="text-xs text-zawana-500">Session time<Select aria-label="Selection time" value={selectedTime} disabled={saving} onChange={event => { setMenuOpen(false); setSelectedTime(event.target.value); }}><option value="">Choose time</option>{courtSlots.map(time => <option key={time}>{time}</option>)}</Select></label></div>
    </div>

    <div className="desk-filters">
      <label className="desk-search"><Search size={16} aria-hidden="true" /><input aria-label="Search courts" placeholder="Search courts" value={courtQuery} onChange={e => setCourtQuery(e.target.value)} /></label>
      <label><span>Floor</span><Select aria-label="Court floor" value={floorFilter} onChange={event => setFloorFilter(event.target.value)}><option value="all">All courts</option>{floors.map(floor => <option key={floor} value={floor}>{floor}</option>)}</Select></label>
      <label><span>Status</span><Select aria-label="Timetable status" value={statusFilter} onChange={event => setStatusFilter(event.target.value as DeskStatus)}>
        <option value="all">All statuses</option><option value="open">Available</option><option value="booked">Booked rentals</option><option value="pending">Pending bookings</option><option value="weekly">Weekly classes</option><option value="private">Private courses</option><option value="blocked">Blocked periods</option><option value="maintenance">Maintenance</option>
      </Select></label>
      <Button variant="secondary" disabled={saving} onClick={() => { void o.refresh(); void refreshBlocks(); }}>Refresh availability</Button>
    </div>
    <div className="desk-legend" aria-label="Timetable legend"><span data-kind="open">Available</span><span data-kind="booked">Court rental</span><span data-kind="weekly">Weekly class</span><span data-kind="private">Private course</span><span data-kind="pending">Pending booking</span><span data-kind="ongoing">In progress</span><span data-kind="elapsed">Past empty slot</span><span data-kind="past-booked">Past booking · view details</span><span data-kind="blocked">Blocked / unavailable</span></div>
    {!!suspendedClasses.length && <details className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><summary className="cursor-pointer text-sm font-semibold">Holiday / Overridden · {suspendedClasses.length} weekly classes</summary><ul className="mt-3 text-xs">{suspendedClasses.map(c => <li className="py-1" key={c.id}>{c.title} · {c.start}–{c.end} · Holiday / Overridden</li>)}</ul></details>}
    {calendarRefreshing && <p role="status" className="mb-3 text-xs text-zawana-500">Refreshing availability…</p>}
    {calendarError && <div className="desk-load-error" role="alert">{calendarError}</div>}
    {visibleCourts.length > 0 && <CourtTimetable courts={visibleCourts} bookings={calendarDate===date?bookings:[]} blocks={calendarDate === date ? [...blocks, ...courseBookings.flatMap(b => { const range = to24(b.time); return range ? [{ id: b.id, courtId: b.courtId, ...range, type: 'private', status: b.status, paymentStatus: b.paymentStatus, title: `${b.user?.name || 'Member'} · ${b.title}`, coach: b.coach, note: `Booking: ${b.status.replaceAll('_', ' ')} · Payment: ${b.paymentStatus}` }] : []; })] : []} slots={courtSlots} date={date}
      now={now} statusFilter={statusFilter} parseRange={rangeOf} slotStatus={status} loading={calendarLoading}
      selectedCourtIds={selectedCourtIds} selectedTime={selectedTime} selectedCells={selections.map(deskSelectionKey)} selectedRecordIds={selectedRecords.map(r => `${r.id}|${r.date}`)}
      onSelectCourt={selected => selectCourt(selected)} onSelectSlot={(selected, time) => selectCourt(selected, time)}
      onSelectBooking={booking => selectRecord({ id: booking.id, courtId: booking.courtId || o.managedCourts.find(c => c.name === booking.court)?.id || '', title: booking.customer, customerAccountId: booking.customerAccountId, customerName: booking.customerName, time: booking.time, kind: 'rental' })}
      onSelectBlock={(selected, block) => selectRecord({ id: block.id, courtId: selected.id, title: block.title || 'Reserved', kind: block.type === 'private' ? 'private' : block.type === 'class' ? 'weekly' : 'blocked', time: `${block.start} — ${block.end}` })}
    />}
    <div className={`desk-selection-actions ${compactSelection ? 'desk-selection-actions--compact' : ''}`} aria-label="Court selection actions">
      {compactSelection ? <p className="desk-selection-count" role="status"><strong>{selectionCount}</strong> {!selectionCount ? 'rentals' : selectedRecords.length ? record.kind === 'rental' ? `rental${selectionCount === 1 ? '' : 's'}` : record.kind === 'weekly' ? `weekly ${selectionCount === 1 ? 'class' : 'classes'}` : 'private course' : `session${selectionCount === 1 ? '' : 's'}`} selected</p> : <>
      {selectedRecords.length > 0 && ['rental','private'].includes(record.kind) && <BookingContextSummary key={record.id} bookingId={record.id} />}
      {record?.kind === 'rental' && <p className="w-full text-xs text-zawana-500">Select rentals to refund separately. Rescheduling and grouped requests require the same customer name or account.</p>}
      {!(selectedRecords.length === 1 && ['rental','private'].includes(record.kind)) && <div className="w-full" aria-live="polite"><strong>{selectedRecords.length ? `${selectedRecords.length} ${record.kind === 'private' ? 'private course' : record.kind === 'weekly' ? 'weekly class' : 'rental'} sessions selected` : `${selections.length} sessions selected`}</strong>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Selection tray">{selections.map(s => <li key={deskSelectionKey(s)} className="desk-selection-chip"><b>{s.courtName}</b><p className="mt-1">{s.date} · {s.time}</p>{invalidSelections.includes(deskSelectionKey(s)) && <p className="mt-1 text-red-700">Unavailable — remove or choose another session</p>}<button className="mt-2 underline" onClick={() => setSelections(rows => rows.filter(row => deskSelectionKey(row) !== deskSelectionKey(s)))} aria-label={`Remove ${s.courtName} ${s.date} ${s.time}`}>Remove</button></li>)}{selectedRecords.filter(r => r.kind !== 'private').map(r => <li key={`${r.id}|${r.date}`} className="desk-selection-chip"><b>{o.managedCourts.find(c => c.id === r.courtId)?.name} · {r.title}</b><p className="mt-1">{r.date} · {r.time}</p><button className="mt-2 underline" onClick={() => setSelectedRecords(rows => rows.filter(row => row.id !== r.id || row.date !== r.date))}>Remove session</button></li>)}</ul>
      {!selectedRecords.length && !selections.length && <p className="mt-2 text-xs text-zawana-500">Select individual court-and-time cells. Your selection stays in the tray while you change dates or floors.</p>}</div>}
      </>}
      <div className="flex flex-wrap items-center gap-2">
      {compactSelection && (selectedRecords.length === 1 && ['rental','private'].includes(record.kind) ? <BookingContextSummary key={record.id} bookingId={record.id} compact/> : <Button variant="secondary" disabled={!selectionCount} onClick={() => setSelectionOpen(true)}>View Details</Button>)}
      <Button variant="ghost" disabled={saving || (!selectedRecords.length && !selections.length)} onClick={clearSelection}>Clear Selection</Button>
      <CourtActionMenu open={menuOpen} onOpenChange={setMenuOpen} disabled={saving || (!selectedRecords.length && (!selections.length || checkingSelections || !!invalidSelections.length || selections.some(selection=>bookingHasStarted(selection.date,selection.time,now))))}
        label={selectedRecords.length ? record.kind === 'private' ? 'Private Course Actions' : record.kind === 'weekly' ? 'Weekly Class Actions' : 'Booking Actions' : compactSelection ? 'Actions' : `Actions (${selections.length} Sessions Selected)`}
        triggerAriaLabel={compactSelection && !selectedRecords.length ? `Actions (${selections.length} Sessions Selected)` : undefined}>
        {selectedRecords.length ? record.kind === 'weekly' ? <>
          <button type="button" role="menuitem" onClick={openMoves}>Reschedule</button>
          <button type="button" role="menuitem" className="desk-context-menu__destructive" onClick={() => { setOccurrenceOnly(true); setRemoveClasses([...selectedRecords]); setMenuOpen(false); }}>Remove Today</button>
          <button type="button" role="menuitem" className="desk-context-menu__destructive" onClick={() => { setOccurrenceOnly(false); setRemoveClasses([...selectedRecords]); setMenuOpen(false); }}>Remove Weekly</button>
        </> : <>
          {record.kind !== 'private' && record.kind !== 'blocked' && <button type="button" role="menuitem" disabled={record.kind === 'rental' && !selectedRecords.every(row => canCombineRentals(selectedRecords, row))} onClick={openMoves}>{record.kind==='rental' && selectedRecords.length === 1 ? 'Reschedule':'Reschedule selected sessions'}</button>}
          {['private','rental'].includes(record.kind) && <button type="button" role="menuitem" disabled={record.kind === 'rental' && !selectedRecords.every(row => canCombineRentals(selectedRecords, row))} onClick={() => { setInviteIds(selectedRecords.map(row => row.id)); setMenuOpen(false); }}>Request Reschedule<small>{selectedRecords.length > 1 ? `Send requests for ${selectedRecords.length} selected rentals` : record.kind==='private'?'Customer chooses; coach approves':'Customer chooses a replacement, staff assistance or refund review'}</small></button>}
          <button type="button" role="menuitem" onClick={() => { if (selectedRecords.length === 1) setRefundId(record.id); else setBulkRefundIds(selectedRecords.map(row => row.id)); setMenuOpen(false); }}>{selectedRecords.length === 1 ? 'Refund' : 'Refund Selected'}</button>
        </> : <>{[{ kind: 'rental', label: 'Court Rental' }, { kind: 'weekly', label: 'Weekly Class' }, { kind: 'private', label: 'Private Course' }].map(action => <button type="button" role="menuitem" key={action.kind} disabled={action.kind === 'private' && selections.length !== 1} onClick={() => openAction(action.kind)}>{action.label}{action.kind === 'private' && selections.length !== 1 && <small>Select exactly one session</small>}</button>)}</>}
      </CourtActionMenu>{checkingSelections && <span role="status" className="self-center text-xs text-zawana-500">Checking selected sessions…</span>}</div>
      {compactSelection && invalidSelections.length > 0 && <p className="desk-selection-feedback" role="alert">Some selected sessions are unavailable. Open View Details to review them.</p>}
      {compactSelection && selectedRecords.length > 1 && record.kind === 'rental' && !selectedRecords.every(row => canCombineRentals(selectedRecords, row)) && <p className="desk-selection-feedback">Rescheduling and requests require the same customer. Refunds can be processed separately.</p>}
    </div>
    {compactSelection && selectionOpen && selectionCount > 0 && <CourtSelectionManager entries={selectionEntries} onClose={() => setSelectionOpen(false)}/>}
    {!!o.managedCourts.length && !visibleCourts.length && <Empty title="No matching courts" body="Try a different court name or floor." />}

    {holiday?.active && calendarDate === date &&
      <div className="mb-5 rounded-2xl border border-zawana-gold/30 bg-zawana-gold/10 p-4 text-sm font-black">Public holiday · {holiday.title} · {Number(holiday.price).toLocaleString()} MMK / hour</div>}

    {!o.managedCourts.length &&
      <Empty
        title="No courts configured"
        body="Admin must create courts before the FO can accept rentals."
      />}

    <AnimatePresence>{form === 'private' && selections[0] && <DeskPrivateCourseDialog court={{ id: selections[0].courtId, name: selections[0].courtName }} date={selections[0].date} initialTime={selections[0].time} onClose={() => setForm(null)} onCreated={() => { void refreshed(); }} />}
      {(form === 'rental' || form === 'weekly') && <DeskBatchBookingDialog kind={form} selections={selections} onClose={() => setForm(null)} onCreated={refreshed} />}
      {!!moveSources.length && <DeskMoveDialog sources={moveSources} courts={o.managedCourts} onClose={() => setMoveSources([])} onChanged={refreshed} />}
      {!!bulkRefundIds.length && <BulkRefundDialog bookingIds={bulkRefundIds} onClose={() => setBulkRefundIds([])} onCompleted={async () => { clearSelection(); await Promise.all([o.refresh(), refreshBlocks()]); }} />}
      {!!refundId && <RefundDialog bookingId={refundId} onClose={() => setRefundId('')} onCompleted={async () => { await o.refresh(); await refreshBlocks(); clearSelection(); notify('Refund recorded. The booking reservation was released.'); }} />}
      {!!removeClasses.length && <RemoveWeeklyClassDialog occurrenceOnly={occurrenceOnly} sources={removeClasses} onClose={() => setRemoveClasses([])} onRemoved={async () => { await o.refresh(); await refreshBlocks(); clearSelection(); setRemoveClasses([]); notify(occurrenceOnly ? 'Selected class occurrences removed. Future classes remain.' : 'Weekly class removed from the recurring schedule.'); }} />}
      {!!inviteIds.length && <StaffRescheduleRequestDialog bookingIds={inviteIds} onClose={() => setInviteIds([])} onSent={notify} />}
    </AnimatePresence>
  </div>
}
