import { DeskCustomerCombobox, type DeskCustomerSelection } from './DeskCustomerCombobox';
import { useBookingRevision } from '../../hooks/useBookingRevision';
import { useEffect, useRef, useState } from 'react';
import { get, post } from '../../api';
import { DeskDialog, DeskSteps } from './DeskDialog';
import { Button } from '../UI';
import { Select } from '../Select';
import { DeskPaymentFields, deskPaymentReady, emptyDeskPayment } from './DeskPaymentFields';

type Course = { id: string; title: string; duration: number; price: number; coaches: { id: string; name: string }[] };
type Slot = { time: string; available: boolean; reason?: string; startMinute: number };

export function DeskPrivateCourseDialog({ court, date, initialTime, onClose, onCreated }: {
  court: { id: string; name: string }; date: string; initialTime: string; onClose: () => void; onCreated: () => void;
}) {
  const [courses, setCourses] = useState<Course[]>([]), [coachId, setCoachId] = useState(''), [courseId, setCourseId] = useState('');
  const [customer, setCustomer] = useState<DeskCustomerSelection | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]), [time, setTime] = useState(''), [loading, setLoading] = useState(false);
  const [payment, setPayment] = useState(emptyDeskPayment), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const submitLock = useRef(false);
  const retry = useRef({ payload: '', key: '' });
  const bookingRevision = useBookingRevision();
  const course = courses.find(item => item.id === courseId);
  const coaches = [...new Map(courses.flatMap(item => item.coaches).map(coach => [coach.id, coach])).values()];
  useEffect(() => { let live = true; void get<{ courses: Course[] }>('/staff/private-courses/catalog').then(data => { if (live) setCourses(data.courses); }).catch(error => { if (live) setError(error.message); }); return () => { live = false; }; }, []);
  useEffect(() => {
    if (!course || !coachId) return;
    let live = true;
    const search = new URLSearchParams({ courseId: course.id, coachId, courtId: court.id, date, durationMinutes: String(course.duration) });
    void get<{ slots: Slot[] }>(`/private-courses/availability?${search}`).then(data => {
      if (!live) return;
      setSlots(data.slots);
      const initial = data.slots.find(slot => slot.available && slot.time.split(' — ')[0] === initialTime.split(' — ')[0]);
      setTime(current => data.slots.some(slot => slot.available && slot.time === current) ? current : initial?.time || '');
    }).catch(error => { if (live) setError(error.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [course, coachId, court.id, date, initialTime, bookingRevision]);
  const resetAvailability = () => { setSlots([]); setTime(''); setLoading(true); setError(''); setPayment(emptyDeskPayment()); };
  const submit = async () => {
    if (submitLock.current || !course || !customer || !deskPaymentReady(payment) || !slots.some(slot => slot.time === time && slot.available)) return;
    const payload = { ...customer, coachId, courseId, courtId: court.id, date, time, expectedPrice: course.price, payment };
    const serialized = JSON.stringify(payload);
    if (retry.current.payload !== serialized) retry.current = { payload: serialized, key: crypto.randomUUID() };
    submitLock.current = true; setSaving(true); setError('');
    try { await post('/staff/court-desk/private-courses', { ...payload, requestKey: retry.current.key }); onCreated(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not record this booking.'); }
    finally { submitLock.current = false; setSaving(false); }
  };
  return <DeskDialog title="Desk private course" heading="Coach booking" eyebrow="Private course" size="compact" onClose={onClose} busy={saving}
    steps={<DeskSteps labels={['Choose session','Member & payment']} current={course&&time?1:0}/>}
    summary={<><p>Package total</p><strong>{course?`${course.price.toLocaleString()} MMK`:'Choose a package'}</strong></>}
    actions={<Button loading={saving} disabled={saving||loading||!customer||!time||!deskPaymentReady(payment)} onClick={()=>void submit()}>Record & request coach</Button>} bodyClassName="space-y-4">
      <div className="desk-selection"><span><small>Court</small><strong>{court.name}</strong></span><span><small>Date</small><strong>{date}</strong></span><span><small>Time</small><strong>{time || initialTime || 'Choose below'}</strong></span></div>
      {error && <p className="desk-load-error" role="alert">{error}</p>}
      <fieldset disabled={saving} className="desk-private-fields">
        <label>Coach<Select value={coachId} onChange={event => { setCoachId(event.target.value); setCourseId(''); resetAvailability(); }}><option value="">Choose coach</option>{coaches.map(coach => <option key={coach.id} value={coach.id}>{coach.name}</option>)}</Select></label>
        <label>Package<Select value={courseId} disabled={!coachId} onChange={event => { setCourseId(event.target.value); resetAvailability(); }}><option value="">Choose package</option>{courses.filter(course => course.coaches.some(coach => coach.id === coachId)).map(course => <option key={course.id} value={course.id}>{course.title} · {course.duration} min · {course.price.toLocaleString()} MMK</option>)}</Select></label>
        {course && <label>Session time<Select value={time} disabled={loading} onChange={event => { setTime(event.target.value); setPayment(emptyDeskPayment()); }}><option value="">{loading ? 'Checking availability…' : 'Choose available time'}</option>{slots.map(slot => <option key={slot.time} value={slot.time} disabled={!slot.available}>{slot.time}{!slot.available ? ` · ${slot.reason}` : ''}</option>)}</Select></label>}
        {course&&time&&<div className="space-y-4"><p className="desk-section-label">Member & payment</p><DeskCustomerCombobox disabled={saving} onChange={value => { setCustomer(value); setPayment(emptyDeskPayment()); }}/>
        <DeskPaymentFields value={payment} onChange={setPayment} disabled={saving} /></div>}
      </fieldset>
      <p className="desk-recurrence">Payment is recorded now. The assigned coach must confirm before the session is approved.</p>
  </DeskDialog>;
}
