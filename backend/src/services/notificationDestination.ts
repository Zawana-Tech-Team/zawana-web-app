type Notice = {link:string|null;entityType:string|null;entityId:string|null;type:string|null;title:string};
/** Resolve legacy inbox links as well as new events without changing read state. */
export function notificationDestination(notice:Notice,role:string):string|null {
 if(role!=='coach'||notice.link?.startsWith('/coach/training'))return notice.link;
 const id=notice.entityId?encodeURIComponent(notice.entityId):'';
 if(notice.entityType==='private_proposal')return `/coach/bookings?activity=replacements${id?`&proposal=${id}`:''}`;
 if(notice.entityType==='private_reschedule')return `/coach/bookings?activity=replacements${id?`&booking=${id}`:''}`;
 if(['booking','private_course'].includes(notice.entityType||''))return `/coach/bookings${id?`?booking=${id}`:''}`;
 if(/private.?course.*request|request.*private.?course/i.test(notice.title))return '/coach/bookings';
 return notice.link;
}
