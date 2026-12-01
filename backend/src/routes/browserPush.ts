import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { auth } from '../middleware/auth.js';
import type { AuthRequest } from '../types/auth.js';
import { asyncRoute } from '../utils/asyncRoute.js';
import { disablePushSubscription, pushConfiguration, savePushSubscription } from '../services/browserPush.js';
export function createBrowserPushRouter(db:PrismaClient,authenticate=auth){
 const router=Router();router.use(authenticate,(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
 router.get('/config',(_req,res)=>{const config=pushConfiguration();res.json({configured:!!config,publicKey:config?.publicKey||null});});
 router.post('/subscription',asyncRoute(async(req:AuthRequest,res)=>res.json(await savePushSubscription(db,req.user!,req.body))));
 router.delete('/subscription',asyncRoute(async(req:AuthRequest,res)=>{const {endpoint}=z.object({endpoint:z.string().min(1).max(2048)}).strict().parse(req.body);res.json(await disablePushSubscription(db,req.user!,endpoint));}));
 return router;
}
