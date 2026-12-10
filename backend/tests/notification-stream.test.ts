import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { createNotificationRouter } from '../src/routes/notifications.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createSessionService } from '../src/services/authSession.js';

test('foreground event stream authenticates, emits no customer data, and closes revoked sessions', async () => {
  const dir=mkdtempSync(join(tmpdir(),'zawana-notice-stream-')), file=join(dir,'db'), sql=new DatabaseSync(file), root=new URL('../prisma/migrations/',import.meta.url);
  for(const name of readdirSync(root).filter(name=>/^\d/.test(name)).sort())sql.exec(readFileSync(new URL(`${name}/migration.sql`,root),'utf8'));sql.close();
  const db=new PrismaClient({datasources:{db:{url:`file:${file}`}}}), sessions=createSessionService(db), app=express();
  app.use('/notifications',createNotificationRouter(db,createAuthMiddleware(sessions)));
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
  const controller=new AbortController();
  try {
    assert.equal((await fetch(`${base}/notifications/events`)).status,401);
    const fo=await db.user.create({data:{name:'FO',email:'stream@test.local',role:'badminton_fo'}}), session=await sessions.issue(db,fo,'database_password',[]);
    const response=await fetch(`${base}/notifications/events`,{headers:{Authorization:`Bearer ${session.accessToken}`},signal:controller.signal});
    assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(response.headers.get('x-accel-buffering'),'no');
    const reader=response.body!.getReader(), first=await reader.read();assert.equal(new TextDecoder().decode(first.value),'event: refresh\ndata: {}\n\n');
    await db.notification.create({data:{audience:'badminton_fo',title:'New booking',body:'Private customer details'}});
    const next=await reader.read();assert.equal(new TextDecoder().decode(next.value),'event: refresh\ndata: {}\n\n');
    await db.authSession.updateMany({where:{userId:fo.id},data:{revokedAt:new Date()}});
    assert.equal((await reader.read()).done,true);
  } finally {controller.abort();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await db.$disconnect();rmSync(dir,{recursive:true,force:true});}
});
