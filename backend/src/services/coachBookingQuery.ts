import type { Prisma, PrismaClient } from '@prisma/client';
import { today, businessNow, range } from './courtPolicy.js';
/** Filter only today's time strings in memory; future/history rows remain database paginated. */
export async function coachBookingGroups(db:PrismaClient,scope:Prisma.BookingWhereInput,now=new Date()) {
 const date=today(now),clock=businessNow(now),minute=clock.hour*60+clock.minute;
 const rows=await db.booking.findMany({where:{AND:[scope,{date,status:{in:['confirmed','CONFIRMED','AWAITING_PAYMENT','PENDING_COACH_CONFIRMATION']}}]},select:{id:true,time:true,status:true}});
 const pending=rows.filter(r=>r.status==='PENDING_COACH_CONFIRMATION'&&(range(r.time)?.start??-1)>minute).map(r=>r.id);
 const upcoming=rows.filter(r=>r.status!=='PENDING_COACH_CONFIRMATION'&&(range(r.time)?.end??-1)>minute).map(r=>r.id);
 const requests:Prisma.BookingWhereInput={status:'PENDING_COACH_CONFIRMATION',OR:[{date:{gt:date}},{id:{in:pending}}]};
 const future:Prisma.BookingWhereInput={status:{in:['confirmed','CONFIRMED','AWAITING_PAYMENT']},OR:[{date:{gt:date}},{id:{in:upcoming}}]};
 return {requests,upcoming:future,history:{NOT:{OR:[requests,future]}} as Prisma.BookingWhereInput,today:{date,status:{in:['confirmed','CONFIRMED','AWAITING_PAYMENT','COMPLETED','completed']}} as Prisma.BookingWhereInput};
}
