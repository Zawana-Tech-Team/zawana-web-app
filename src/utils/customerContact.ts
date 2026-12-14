/** Only build contact links from actual stored details; omit internal walk-in aliases. */
export function customerPhoneLink(phone?:string|null){
 const number=(phone||'').trim().replace(/[\s().-]/g,'');
 return /^\+?\d{6,15}$/.test(number)?`tel:${number}`:null;
}
export function customerEmailLink(email?:string|null){
 const value=(email||'').trim();
 return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value)&&!/@[^@]*\.invalid$/i.test(value)?`mailto:${encodeURIComponent(value)}`:null;
}
