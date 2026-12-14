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
   const byId=new Map(users.map(user=>[user.id,user]));
   return {total:Number(count[0].total),data:ids.flatMap(({id})=>{const user=byId.get(id);return user?[user]:[]})};
  });
  res.json({data:result.data.map(({bookings,_count,...customer})=>({...customer,lastSession:bookings[0]||null,sessionCount:_count.bookings})),pagination:paginationMetadata(page,limit,result.total)});
 }));return router;
}
