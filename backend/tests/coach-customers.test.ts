import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import express from 'express';
import {PrismaClient} from '@prisma/client';
import {createCoachCustomersRouter} from '../src/routes/coachCustomers.js';
import {createAuthMiddleware} from '../src/middleware/auth.js';
import {createSessionService} from '../src/services/authSession.js';
test('coach customer counts, search and nested sessions enforce ownership before pagination',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'zawana-coach-customers-')),file=join(directory,'test.db');
 const schema=execFileSync(process.execPath,[fileURLToPath(new URL('../node_modules/prisma/build/index.js',import.meta.url)),'migrate','diff','--from-empty','--to-schema-datamodel',fileURLToPath(new URL('../prisma/schema.prisma',import.meta.url)),'--script'],{encoding:'utf8'});
 const sqlite=new DatabaseSync(file);sqlite.exec(schema);sqlite.close();
 const db=new PrismaClient({datasources:{db:{url:`file:${file}`}}});let server:ReturnType<typeof express.application.listen>|undefined;
 try{
  const user=(name:string,role:any='member')=>db.user.create({data:{name,email:name.replaceAll(' ','')+'@customer.test',phone:'0912345678',role}});
  const own=await user('Own Coach','coach'),other=await user('Other Coach','coach');
  const profile=await db.coach.create({data:{name:own.name,userId:own.id,department:'Badminton',specialty:'Training',phone:'',email:own.email}}),otherProfile=await db.coach.create({data:{name:other.name,userId:other.id,department:'Badminton',specialty:'Training',phone:'',email:other.email}});
  const member=await user('Shared Customer');
  const booking=(userId:string,coachId:string,code:string,extra:Record<string,unknown>={})=>db.booking.create({data:{userId,coachId,code,kind:'private_course',title:'Own coaching session',date:'2026-12-15',time:'09:00 AM — 10:00 AM',location:'Court 1',price:10000,status:'CONFIRMED',...extra}});
  await booking(member.id,profile.id,'OWN-1');await booking(member.id,profile.id,'OWN-2',{date:'2026-12-16'});await booking(member.id,otherProfile.id,'OTHER-SHARED',{date:'2030-12-16',title:'Other coach private session'});
  const stranger=await user('Private Stranger');await booking(stranger.id,otherProfile.id,'OTHER-ONLY');
  for(let i=0;i<22;i++){const customer=await user(`Customer ${String(i).padStart(2,'0')}`);await booking(customer.id,profile.id,`OWN-EXTRA-${i}`)}
  const sessions=createSessionService(db),token=(await sessions.issue(db,own,'database_password',[])).accessToken;
  const app=express();app.use('/customers',createCoachCustomersRouter(db,createAuthMiddleware(sessions)));app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.name==='ZodError'?400:error.statusCode||500).json({message:'Request failed'}));
  server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server!.once('listening',resolve));const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/customers`;
  const read=(query='',bearer=token)=>fetch(base+query,{headers:{Authorization:`Bearer ${bearer}`}});
  const response=await read('?page=1&limit=20');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const first=await response.json() as any;assert.equal(first.pagination.total,23);assert.equal(first.data.length,20);assert.equal(first.pagination.totalPages,2);
  const second=await(await read('?page=2&limit=20')).json() as any;assert.equal(second.data.length,3);assert.equal(new Set([...first.data,...second.data].map(row=>row.id)).size,23);
  const search=await(await read('?q=SHARED&coachId='+otherProfile.id)).json() as any;assert.equal(search.data.length,1);assert.equal(search.data[0].phone,'0912345678');assert.equal(search.data[0].sessionCount,2);assert.equal(search.data[0].lastSession.date,'2026-12-16');assert.equal(search.data[0].lastSession.title,'Own coaching session');
  for(const key of ['passwordHash','firebaseUid','role','bookings'])assert.equal(key in search.data[0],false);
  assert.equal((await(await read('?q=stranger')).json() as any).pagination.total,0);assert.equal((await(await read('?q=%25')).json() as any).data.length,0);
  assert.equal((await read('?page=0')).status,400);assert.equal((await read('?limit=1000')).status,400);
  for(const role of ['member','admin','badminton_fo'] as const){const actor=await user(role,role);assert.equal((await read('',(await sessions.issue(db,actor,'database_password',[])).accessToken)).status,403)}
  assert.equal((await(await read('',(await sessions.issue(db,other,'database_password',[])).accessToken)).json() as any).pagination.total,2);
  assert.equal((await fetch(base)).status,401);
 }finally{if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));await db.$disconnect();rmSync(directory,{recursive:true,force:true})}
});
