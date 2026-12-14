import {coachCustomerSummary,coachCourseRecords,coachCourseId,coachUpcomingSessions} from '../services/coachCustomerRecords.js';
import {Router} from 'express';
import {Prisma,type PrismaClient} from '@prisma/client';
import {z} from 'zod';
import {auth,roles} from '../middleware/auth.js';
import type {AuthRequest} from '../types/auth.js';
import {asyncRoute} from '../utils/asyncRoute.js';
import {paginationMetadata} from '../utils/pagination.js';

export function createCoachCustomersRouter(db:PrismaClient,authenticate=auth){
 const router=Router();router.use(authenticate,roles('coach'));
 router.get('/',asyncRoute(async(req:AuthRequest,res)=>{
  res.setHeader('Cache-Control','no-store');
  const {q,page,limit}=z.object({q:z.string().trim().max(100).default(''),page:z.coerce.number().int().min(1).max(100000).default(1),limit:z.coerce.number().int().min(1).max(50).default(20)}).parse(req.query);
  // Ownership comes only from the authenticated identity, including nested reads.
  const assigned:Prisma.BookingWhereInput={coach:{is:{userId:req.user!.id}}};
  const pattern=`%${q.toLowerCase().replaceAll('!','!!').replaceAll('%','!%').replaceAll('_','!_')}%`;
  const scope=Prisma.sql`EXISTS (SELECT 1 FROM "Booking" b JOIN "Coach" c ON c."id"=b."coachId" WHERE b."userId"=u."id" AND c."userId"=${req.user!.id})`;
  const search=q?Prisma.sql`AND (LOWER(u."name") LIKE ${pattern} ESCAPE '!' OR LOWER(u."email") LIKE ${pattern} ESCAPE '!' OR u."phone" LIKE ${pattern} ESCAPE '!')`:Prisma.empty;
  const result=await db.$transaction(async tx=>{
   const count=await tx.$queryRaw<{total:bigint|number}[]>(Prisma.sql`SELECT COUNT(*) AS "total" FROM "User" u WHERE ${scope} ${search}`);
   const ids=await tx.$queryRaw<{id:string}[]>(Prisma.sql`SELECT u."id" FROM "User" u WHERE ${scope} ${search} ORDER BY LOWER(u."name"),u."id" LIMIT ${limit} OFFSET ${(page-1)*limit}`);
   const users=await tx.user.findMany({where:{id:{in:ids.map(row=>row.id)},bookings:{some:assigned}},select:{id:true,name:true,email:true,phone:true,bookings:{where:assigned,orderBy:[{date:'desc'},{createdAt:'desc'}],take:1,select:{id:true,title:true,date:true,time:true,status:true}},_count:{select:{bookings:{where:assigned}}}}});
   const sessions = await tx.booking.findMany({where:{...assigned,userId:{in:ids.map(row=>row.id)}},select:{userId:true,kind:true,title:true,date:true,time:true,status:true}});
   const byId=new Map(users.map(user=>[user.id,{...user,...coachCustomerSummary(sessions.filter(row=>row.userId===user.id))}]));
   return {total:Number(count[0].total),data:ids.flatMap(({id})=>{const user=byId.get(id);return user?[user]:[]})};
  });
  res.json({data:result.data.map(({bookings,_count,...customer})=>({...customer,lastSession:bookings[0]||null,sessionCount:_count.bookings})),pagination:paginationMetadata(page,limit,result.total)});
 }));
 router.get('/:id',asyncRoute(async(req:AuthRequest,res)=>{
  res.setHeader('Cache-Control','no-store');
  const {page,limit}=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),limit:z.coerce.number().int().min(1).max(50).default(20)}).parse(req.query);
  const assigned:Prisma.BookingWhereInput={coach:{is:{userId:req.user!.id}},userId:String(req.params.id)};
  const result=await db.$transaction(async tx=>{
   const customer=await tx.user.findFirst({where:{id:String(req.params.id),bookings:{some:assigned}},select:{id:true,name:true,email:true,phone:true,avatar:true,createdAt:true}});
   if(!customer)return null;
   const all=await tx.booking.findMany({where:assigned,orderBy:[{date:'desc'},{id:'desc'}],select:{id:true,kind:true,title:true,date:true,time:true,status:true,meta:true,location:true,court:{select:{name:true}},attendance:{select:{status:true}}}});
   const courseIds=[...new Set(all.flatMap(row=>{const id=coachCourseId(row.meta);return id?[id]:[]}))];
   const categories=await tx.privateCourse.findMany({where:{id:{in:courseIds}},select:{id:true,category:true}});
   const now=new Date();
   const courseRecords=coachCourseRecords(all,new Map(categories.map(row=>[row.id,row.category])),now);
   const allUpcoming=coachUpcomingSessions(all,now);
   const upcoming=allUpcoming.slice(0,20).map(({meta:_,...row})=>row);
   const attendance=await tx.bookingAttendance.findMany({where:{booking:assigned},orderBy:[{checkedInAt:'desc'},{id:'desc'}],take:50,select:{id:true,status:true,checkedInAt:true,booking:{select:{id:true,title:true,date:true,time:true}}}});

   const sessions=await tx.booking.findMany({where:assigned,orderBy:[{date:'desc'},{id:'desc'}],skip:(page-1)*limit,take:limit,select:{id:true,kind:true,title:true,date:true,time:true,status:true,location:true,court:{select:{name:true}},attendance:{select:{status:true}}}});
   // Existing gym training notes are visible only for sessions assigned to this coach.
   const training=await tx.privateTrainingSession.findMany({where:{memberId:customer.id,coach:{is:{userId:req.user!.id}}},orderBy:[{date:'desc'},{id:'desc'}],take:20,select:{id:true,date:true,startTime:true,endTime:true,status:true,notes:true}});
   return {customer:{...customer,sessionCount:all.length,...coachCustomerSummary(all,now)},sessions,training,courseRecords,upcoming,upcomingCount:allUpcoming.length,attendance,pagination:paginationMetadata(page,limit,all.length)};
  });
  if(!result)return res.status(404).json({message:'Customer record is unavailable or is no longer assigned to you.'});
  res.json(result);
 }));
 return router;
}
