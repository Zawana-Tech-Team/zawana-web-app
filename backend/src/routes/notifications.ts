import { notificationDestination } from '../services/notificationDestination.js';
import { notificationStream } from '../services/notificationStream.js';
import { deliverRefundNotifications } from '../services/bookingRefunds.js';
import { Router } from 'express';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { auth } from '../middleware/auth.js';
import { asyncRoute } from '../utils/asyncRoute.js';
import type { AuthRequest } from '../types/auth.js';
import { changeError } from '../services/courtChanges.js';
import { notificationLifecycle } from '../services/notificationLifecycle.js';
export function createNotificationRouter(db: PrismaClient = prisma, authenticate = auth) {
  const router = Router();
  const scope = (req: AuthRequest) => ({ OR: [{ userId: req.user!.id }, { userId: null, audience: 'all' }, { userId: null, audience: req.user!.role }] });
  router.get('/events', authenticate, notificationStream(db));
  router.get('/', authenticate, asyncRoute(async (req: AuthRequest, res) => {
    if(req.user!.role==='member')await deliverRefundNotifications(db,undefined,req.user!.id);
    const query=z.object({page:z.coerce.number().int().min(1).max(1000000).optional(),limit:z.coerce.number().int().min(1).max(100).default(100),q:z.string().max(120).default(''),category:z.enum(['Bookings','Payments','Packages','Attendance','Updates']).optional(),unread:z.enum(['0','1']).optional()}).parse(req.query);
    const unread:Prisma.NotificationWhereInput={recipientReads:{none:{userId:req.user!.id}},OR:[{userId:null},{read:false}]};
    const groups:Record<string,string[]>={Bookings:['booking','reschedule','appointment'],Payments:['payment','transaction','refund'],Packages:['package','membership'],Attendance:['attendance','check-in']};
    const conditions:Prisma.NotificationWhereInput[]=[scope(req)];
    if(query.unread==='1')conditions.push(unread);
    if(query.q.trim())conditions.push({OR:[{title:{contains:query.q.trim()}},{body:{contains:query.q.trim()}}]});
    if(query.category)conditions.push(query.category==='Updates'?{OR:[{type:null},{type:{notIn:Object.values(groups).flat()}}]}:{type:{in:groups[query.category]}});
    const where:Prisma.NotificationWhereInput={AND:conditions};
    const [rows,total,unreadCount]=await Promise.all([
      db.notification.findMany({where,include:{recipientReads:{where:{userId:req.user!.id}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:query.page?(query.page-1)*query.limit:0,take:query.limit}),
      query.page?db.notification.count({where}):Promise.resolve(0),
      query.page?db.notification.count({where:{AND:[scope(req),unread]}}):Promise.resolve(0),
    ]);
    const lifecycle=await notificationLifecycle(db,rows);
    const items=rows.map((row,index)=>{
      const {recipientReads,...original}=row;
      const read=recipientReads.length>0||(row.userId===req.user!.id&&row.read);
      return {...original,link:notificationDestination(original,req.user!.role),read,readAt:recipientReads[0]?.readAt||null,actionAvailable:lifecycle[index].activeInInbox,expiresAt:lifecycle[index].expiresAt};
    });
    res.setHeader('Cache-Control','no-store');
    res.json(query.page?{data:items,pagination:{page:query.page,limit:query.limit,total,totalPages:Math.ceil(total/query.limit)},unreadCount}:items);
  }));
  const read = async (req: AuthRequest, ids: string[]) => {
    const unique = [...new Set(ids)];
    return db.$transaction(async tx => {
      const items = await tx.notification.findMany({ where: { id: { in: unique }, ...scope(req) } });
      if (items.length !== unique.length) throw changeError('NOTIFICATION_NOT_FOUND', 'Notification not found.', 404);
      for (const item of items) await tx.notificationRead.upsert({ where: { notificationId_userId: { notificationId: item.id, userId: req.user!.id } }, create: { notificationId: item.id, userId: req.user!.id }, update: {} });
      return items.map(item => ({ ...item, read: true }));
    });
  };
  router.post('/read', authenticate, asyncRoute(async (req: AuthRequest, res) => {
    const { ids } = z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }).strict().parse(req.body);
    await read(req, ids); res.json({ removedIds: [...new Set(ids)] });
  }));
  router.patch('/:id/read', authenticate, asyncRoute(async (req: AuthRequest, res) => {
    res.json((await read(req, [String(req.params.id)]))[0]);
  }));
  return router;
}
export default createNotificationRouter();
