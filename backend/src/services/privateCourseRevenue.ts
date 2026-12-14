type RevenueBooking={title:string;meta:string|null;price:number;paymentStatus:string;status:string;source:string;payment:{amount:number}|null;refundRecord:{amount:number;status:string}|null};
export type PackageRevenue={id:string;title:string;historical:boolean;sessions:number;paidSessions:number;grossPaid:number;refunds:number;revenue:number;unpaid:number};
/** A read-only receipt breakdown: one booking once, never count cash handovers as sales. */
export function privateCourseRevenue(rows:RevenueBooking[]):PackageRevenue[]{
 const groups=new Map<string,PackageRevenue>();
 for(const row of rows){
  if(row.source==='SIMULATED')continue;
  let courseId:string|undefined;
  try{const meta=JSON.parse(row.meta||'{}');if(typeof meta?.courseId==='string'&&meta.courseId.trim())courseId=meta.courseId}catch{/* Historical rows may lack structured course metadata. */}
  const id=courseId?`course:${courseId}`:`historical:${row.title}`;
  const group=groups.get(id)||{id,title:row.title,historical:!courseId,sessions:0,paidSessions:0,grossPaid:0,refunds:0,revenue:0,unpaid:0};
  group.sessions++;
  const paid=['paid','refunded'].includes(row.paymentStatus);
  const amount=row.payment?.amount??row.price;
  if(paid){
   const refunded=row.refundRecord?.status==='REFUNDED'?row.refundRecord.amount:row.paymentStatus==='refunded'?amount:0;
   group.paidSessions++;group.grossPaid+=amount;group.refunds+=Math.min(amount,Math.max(0,refunded));
  }else if(row.paymentStatus==='pending'&&!['CANCELLED','EXPIRED','COACH_DECLINED','cancelled'].includes(row.status))group.unpaid+=row.price;
  group.revenue=group.grossPaid-group.refunds;groups.set(id,group);
 }
 return [...groups.values()].sort((a,b)=>b.revenue-a.revenue||a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
}
