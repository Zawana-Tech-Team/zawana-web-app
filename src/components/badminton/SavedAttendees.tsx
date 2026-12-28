import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Baby, CheckCircle2, Heart, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { del, get, patch, post } from '../../api';
import { Button } from '../UI';
import { DeskDialog } from '../court-desk/DeskDialog';
import './saved-attendees.css';

export const relationships = ['Brother', 'Sister', 'Father', 'Mother', 'Son', 'Daughter'];
export type SavedAttendee = { id: string; name: string; relationship: string | null };
export function SavedAttendees({ onChange }: { onChange?: (people: SavedAttendee[]) => void }) {
 const [people, setPeople] = useState<SavedAttendee[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [retry, setRetry] = useState(0);
 const [editing, setEditing] = useState<SavedAttendee | 'new' | null>(null), [removing, setRemoving] = useState<SavedAttendee | null>(null);
 const [name, setName] = useState(''), [relationship, setRelationship] = useState(''), [busy, setBusy] = useState(false), [formError, setFormError] = useState('');
 const lock = useRef(false);
 useEffect(() => { let live = true; setLoading(true); setError(''); void get<SavedAttendee[]>('/badminton/beneficiaries').then(rows => { if (live) setPeople(rows); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, [retry]);
 useEffect(() => { if (!loading && !error) onChange?.(people); }, [people, loading, error, onChange]);
 const open = (person: SavedAttendee | 'new') => { setName(person === 'new' ? '' : person.name); setRelationship(person === 'new' ? '' : person.relationship || ''); setFormError(''); setEditing(person); };
 const save = async () => {
  if (lock.current || !editing) return; lock.current = true; setBusy(true); setFormError('');
  try {
   const person = editing === 'new' ? await post<SavedAttendee>('/badminton/beneficiaries', { name, relationship }) : await patch<SavedAttendee>(`/badminton/beneficiaries/${editing.id}`, { name, relationship });
   setPeople(rows => [...rows.filter(row => row.id !== person.id), person].sort((a, b) => a.name.localeCompare(b.name))); setEditing(null); setNotice('Attendee saved.');
  } catch (e) { setFormError(e instanceof Error ? e.message : 'Could not save attendee.'); } finally { lock.current = false; setBusy(false); }
 };
 const remove = async () => {
  if (lock.current || !removing) return; lock.current = true; setBusy(true); setFormError('');
  try { await del(`/badminton/beneficiaries/${removing.id}`); setPeople(rows => rows.filter(row => row.id !== removing.id)); setRemoving(null); setNotice('Attendee removed. Packages and history are still available below.'); }
  catch (e) { setFormError(e instanceof Error ? e.message : 'Could not remove attendee.'); } finally { lock.current = false; setBusy(false); }
 };
 return <section className="saved-attendees" aria-labelledby="saved-attendees-title"><header><div className="attendee-section-title"><span className="attendee-section-icon" aria-hidden="true"><Users size={20}/></span><div><h2 id="saved-attendees-title">Saved attendees</h2><div className="attendee-capacity"><p>{people.length}/5 Attendees</p><span aria-hidden="true">{Array.from({length:5},(_,index)=><i key={index} data-filled={index<people.length}/>)}</span></div></div></div><Button variant="secondary" disabled={loading || !!error || people.length >= 5} onClick={() => open('new')}><Plus size={15} aria-hidden="true"/>Add attendee</Button></header>
  {notice && <p role="status" className="attendee-inline-success"><CheckCircle2 size={15} aria-hidden="true"/>{notice}</p>}
  {loading ? <p role="status">Loading saved attendees…</p> : error ? <p role="alert">{error} <Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Retry</Button></p> : people.length ? <ul className="saved-attendee-grid">{people.map(person => {
   const Icon = ['Son', 'Daughter'].includes(person.relationship || '') ? Baby : ['Father', 'Mother'].includes(person.relationship || '') ? Heart : Users;
   return <li key={person.id}><Link className="attendee-card-main" to={`/membership/people/${person.id}`}><span className="attendee-avatar" aria-hidden="true">{person.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('')}<i><Icon size={12}/></i></span><span className="attendee-card-name"><strong>{person.name}</strong><small>{person.relationship || 'Attendee'}</small></span><ArrowUpRight className="attendee-card-arrow" size={17} aria-hidden="true"/></Link><footer><Link aria-label={`View packages for ${person.name}`} to={`/membership/people/${person.id}`}>View packages</Link><div><button title={`Edit ${person.name}`} aria-label={`Edit ${person.name}`} onClick={() => open(person)}><Pencil size={15}/></button><button title={`Remove ${person.name}`} aria-label={`Remove ${person.name}`} onClick={() => { setRemoving(person); setFormError(''); }}><Trash2 size={15}/></button></div></footer></li>;
  })}</ul> : <div className="attendee-empty"><span aria-hidden="true"><Users size={25}/></span><div><h3>Your family, all in one place</h3><p>Save an attendee to purchase and manage their packages.</p></div></div>}
  {editing && <DeskDialog title={editing === 'new' ? 'Add attendee' : 'Edit attendee'} onClose={() => { if (!lock.current) setEditing(null); }} busy={busy} actions={<Button type="submit" form="attendee-form" loading={busy} disabled={busy || name.trim().length < 2 || !relationship}>Save attendee</Button>}>
   <form id="attendee-form" className="attendee-form" onSubmit={event => { event.preventDefault(); void save(); }}><div className="attendee-form-preview"><span className="attendee-avatar" aria-hidden="true">{name.trim()?name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join(''):<Users size={22}/>}</span><div><strong>{name.trim()||'New attendee'}</strong><p>{relationship||'Family member'}</p></div></div><fieldset disabled={busy}><label>Full name<input required minLength={2} maxLength={120} value={name} onChange={event => setName(event.target.value)}/></label><label>Relationship<select aria-label="Relationship" required value={relationship} onChange={event => setRelationship(event.target.value)}><option value="">Choose relationship</option>{relationships.map(value => <option key={value}>{value}</option>)}</select></label></fieldset></form>{formError && <p role="alert">{formError}</p>}
  </DeskDialog>}
  {removing && <DeskDialog title="Remove saved attendee?" onClose={() => { if (!lock.current) setRemoving(null); }} busy={busy} actions={<Button variant="danger" loading={busy} onClick={() => void remove()}>Remove attendee</Button>}><p>Remove {removing.name} from your saved attendees? Their packages, payments and attendance history will be kept.</p>{formError && <p role="alert">{formError}</p>}</DeskDialog>}
 </section>;
}
