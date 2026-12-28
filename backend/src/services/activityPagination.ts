import type { Prisma } from '@prisma/client';
export type ActivityPage = { page:number; limit:number; group?:'current'|'history' };
export const requestTerminal = ['COMPLETED','CANCELLED','EXPIRED','DECLINED','REFUNDED'];
export function requestListWhere(actor:{id:string;role:string},bookingId?:string,group?:string):Prisma.BookingRescheduleRequestWhereInput {
 return {...(actor.role==='member'?{customerId:actor.id,OR:[{requestedById:{not:actor.id}},{response:{not:null}}]}:{}),...(bookingId?{bookingId}:{}),...(group?{status:group==='history'?{in:requestTerminal}:{notIn:requestTerminal},...(group==='current'?{NOT:{status:'CUSTOMER_SELECTING',privateProposalId:{not:null}}}:{})}:{})};
}
export function proposalListWhere(actor:{id:string;role:string},bookingId?:string,group?:string):Prisma.PrivateRescheduleRequestWhereInput {
 return {...(bookingId?{bookingId}:{}),booking:actor.role==='member'?{userId:actor.id}:actor.role==='coach'?{coach:{userId:actor.id}}:{},...(group?{status:group==='current'?'PENDING':{not:'PENDING'}}:{})};
}
