import { useEffect, useId, useRef, useState } from 'react';
import { get } from '../../api';
import { isValidCustomerPhone as isCustomerPhone } from '../../../backend/src/domain/customerPhone';

type Member = { id: string; name: string; phone?: string; email?: string };
export type DeskCustomerSelection = { memberId: string } | { newCustomer: { name: string; phone: string } };
export function DeskCustomerCombobox({ disabled, onChange }: { disabled: boolean; onChange: (value: DeskCustomerSelection | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => { const dismiss = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', dismiss); return () => document.removeEventListener('pointerdown', dismiss); }, []);
  const id = useId(), [query, setQuery] = useState(''), [phone, setPhone] = useState(''), [results, setResults] = useState<Member[]>([]), [selected, setSelected] = useState<Member | null>(null), [creating, setCreating] = useState(false), [open, setOpen] = useState(false), [active, setActive] = useState(0), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open || selected || creating || query.trim().length < 2) return;
    let live = true; const timer = setTimeout(() => { setLoading(true); void get<Member[]>(`/staff/private-courses/members?q=${encodeURIComponent(query.trim())}`).then(rows => { if (live) { setResults(rows); setError(''); } }).catch(cause => { if (live) setError(cause.message); }).finally(() => { if (live) setLoading(false); }); }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [query, open, selected, creating]);
  const choose = (index: number) => {
    if (index < results.length) { const member = results[index]; setSelected(member); setQuery(member.name); setOpen(false); onChange({ memberId: member.id }); }
    else { setCreating(true); setOpen(false); onChange(isCustomerPhone(phone) ? { newCustomer: { name: query.trim(), phone: phone.trim() } } : null); }
  };
  const options = query.trim().length >= 2 && !creating && !selected;
  return <div ref={container} className="space-y-3"><label htmlFor={id}>Member name <span aria-hidden="true">*</span></label>
    <input id={id} disabled={disabled} role="combobox" aria-required="true" aria-expanded={open && options} aria-controls={`${id}-results`} aria-autocomplete="list" aria-activedescendant={open && options ? `${id}-option-${active}` : undefined} value={query} maxLength={120} autoComplete="off" placeholder="Search name or phone, or add a customer" onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setResults([]); setSelected(null); setCreating(false); setOpen(true); setActive(0); onChange(null); }} onKeyDown={event => { if (event.key === 'Escape') setOpen(false); if (options && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) { event.preventDefault(); setOpen(true); if (event.key === 'Enter') choose(active); else setActive(value => Math.max(0, Math.min(results.length, value + (event.key === 'ArrowDown' ? 1 : -1)))); } }} />
    {open && options && <div id={`${id}-results`} role="listbox" className="desk-member-results" aria-label="Matching customers">{results.map((member, index) => <button id={`${id}-option-${index}`} role="option" aria-selected={active === index} disabled={disabled} type="button" key={member.id} onClick={() => choose(index)}><strong>{member.name}</strong><small>{member.phone || member.email} · {member.id.slice(-6)}</small></button>)}<button id={`${id}-option-${results.length}`} role="option" aria-selected={active === results.length} disabled={disabled} type="button" onClick={() => choose(results.length)}>+ Add New Customer · {query.trim()}</button></div>}
    {loading && <p role="status" className="text-xs text-zawana-500">Searching customers…</p>}{error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {selected && <p className="text-xs text-zawana-500">Selected: {selected.name} · {selected.phone || selected.email}</p>}
    {creating && <label>Customer phone <span aria-hidden="true">*</span><input required type="tel" maxLength={30} disabled={disabled} value={phone} placeholder="09…" onChange={event => { const value = event.target.value; setPhone(value); onChange(query.trim().length >= 2 && isCustomerPhone(value) ? { newCustomer: { name: query.trim(), phone: value.trim() } } : null); }}/><small>Created with the booking. Existing customer information will be preserved.</small></label>}
  </div>;
}
