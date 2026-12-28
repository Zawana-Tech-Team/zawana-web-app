import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { auth, roles } from '../middleware/auth.js';
import type { AuthRequest } from '../types/auth.js';
import { asyncRoute } from '../utils/asyncRoute.js';
import { nativePushConfiguration, registerNativeDevice, revokeNativeDevice } from '../services/nativePush.js';
export function createNativePushRouter(db: PrismaClient, authenticate = auth) {
 const router = Router(); router.use((_req, res, next) => { res.setHeader('Cache-Control','no-store'); next(); });
 // DELETE requires the unguessable installation capability, never a token or an account ID alone.
 router.delete('/devices', asyncRoute(async (req, res) => res.json(await revokeNativeDevice(db, req.body))));
 router.use(authenticate, roles('member','coach'));
 router.get('/config', (_req, res) => { const config = nativePushConfiguration(); res.json({ configured: !!config, projectId: config?.projectId ?? null }); });
 router.get('/status',asyncRoute(async(req:AuthRequest,res)=>{
  const config=nativePushConfiguration(),userId=req.user!.id;
  const [registeredDevices,recent]=await Promise.all([
   db.nativePushDevice.count({where:{userId,sessionId:req.authSession?.id??'__no_session__',enabled:true,...(config?{projectId:config.projectId}:{})}}),
   db.nativePushDelivery.findMany({where:{userId},select:{status:true,createdAt:true,deliveredAt:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:20}),
  ]);res.json({configured:!!config,registeredDevices,recent});
 }));
 router.post('/devices', asyncRoute(async (req: AuthRequest, res) => {
  if (!req.authSession) return res.status(401).json({ message: 'Sign in again to register alerts.' });
  res.json(await registerNativeDevice(db, req.user!, req.authSession.id, req.body));
 }));
 router.get('/inbox/:id', asyncRoute(async (req: AuthRequest, res) => {
  const row = await db.notification.findFirst({ where: { id: String(req.params.id), OR: [{ userId: req.user!.id }, { userId: null, audience: { in: ['all', req.user!.role] } }] }, include: { recipientReads: { where: { userId: req.user!.id } } } });
  if (!row) return res.status(404).json({ message: 'Notification not found.' });
  const { recipientReads, ...notice } = row;
  return res.json({ ...notice, read: recipientReads.length > 0 || row.userId === req.user!.id && row.read });
 }));
 return router;
}
