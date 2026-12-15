import { Check } from 'lucide-react';
import { bookingStart, normalizeBookingTime } from '../utils/bookingTime';

export type CourseSlot = {time:string;startMinute:number;endMinute:number;available:boolean;reason?:string|null};
export function courseTimeSpan(time:string) {
  const parts=normalizeBookingTime(time).split(/\s*[—–-]\s*/);
  const start=bookingStart(parts[0]||''),end=bookingStart(parts[1]||'');
  return parts.length===2&&Number.isFinite(start)&&end>start?{start,end}:null;
}
const clock=(minute:number)=>`${(Math.floor(minute/60)%12)||12}:${String(minute%60).padStart(2,'0')} ${minute>=720?'PM':'AM'}`;
const range=(start:number,end:number)=>`${clock(start)} — ${clock(end)}`;

export function PrivateCourseSlots({required,value,onChange,segments,loading=false,label='Session slots'}:{required:number;value:string;onChange:(time:string)=>void;segments:CourseSlot[];loading?:boolean;label?:string}) {
  const selected=courseTimeSpan(value),minutes=selected?selected.end-selected.start:0,remaining=Math.max(0,required-minutes);
  const starts=[...new Set(segments.map(slot=>slot.startMinute))].sort((a,b)=>a-b);
  const options=starts.map(start=>{
    const chosen=!!selected&&start>=selected.start&&start<selected.end;
    const end=chosen?Math.min(start+60,selected!.end):start+Math.min(60,remaining||required);
    const source=segments.find(slot=>slot.startMinute===start&&slot.endMinute===end);
    const adjacent=!selected||start===selected.end||end===selected.start&&end-start===60;
    const allowed=chosen||!!source?.available&&adjacent&&remaining>0;
    return {start,end,chosen,source,allowed};
  });
  const valid=options.filter(option=>option.chosen).every(option=>option.source?.available);
  return <div>
    <p className="mb-3 text-xs text-zawana-500">Select consecutive slots to cover the full session. Tap a selected slot to remove it and any later slots.</p>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={label}>
      {options.map(option=>{
        const time=range(option.start,option.end),reason=option.source?.reason?.startsWith('Coach')?'Coach unavailable':option.source?.reason==='Time has passed'?'Time passed':option.source?.reason||'Unavailable',status=option.chosen?'Selected':!option.source?.available?reason:remaining===0?'Duration covered':!option.allowed?'Choose an adjoining slot':'Available';
        return <button type="button" key={option.start} disabled={loading||!option.allowed} aria-pressed={option.chosen} aria-label={`${label}, ${time}, ${status}`} className={`rounded-xl border p-2.5 text-left text-xs transition focus-visible:ring-2 focus-visible:ring-zawana-gold ${option.chosen?'border-zawana-950 bg-zawana-950 text-white':option.allowed?'border-zawana-border bg-white hover:border-zawana-500':'border-transparent bg-zawana-950/[.035] text-zawana-400'}`} onClick={()=>{
          if(option.chosen)onChange(option.start===selected!.start?'':range(selected!.start,option.start));
          else onChange(range(Math.min(selected?.start??option.start,option.start),Math.max(selected?.end??option.end,option.end)));
        }}><span className="flex items-start justify-between gap-1 text-[11px] font-semibold leading-4">{clock(option.start).slice(-2)===clock(option.end).slice(-2)?`${clock(option.start).slice(0,-3)} – ${clock(option.end)}`:time}{option.chosen&&<Check size={13}/>}</span><span className="mt-2 block text-[10px] opacity-75">{status}</span></button>;
      })}
    </div>
    {loading&&<p className="mt-3 text-xs" role="status">Checking court and coach availability…</p>}
    {!valid&&value&&<p className="mt-3 text-xs text-red-700" role="alert">A selected slot is no longer available. Remove it and choose again.</p>}
    {value&&<button type="button" className="mt-3 text-xs underline" onClick={()=>onChange('')}>Clear selected slots</button>}
  </div>;
}
