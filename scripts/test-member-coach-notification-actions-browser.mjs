import { createNoticeContext } from './browser-context.mjs';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';

const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const frontOffice = process.env.COURT_DESK_ROLE === 'badminton_fo';
const courtDeskPath = frontOffice ? '/badminton-fo/courts' : '/admin/court-rentals';
const bookingPath = frontOffice ? '/badminton-fo/bookings' : '/admin/court-rentals';
const temp = mkdtempSync(join(tmpdir(), 'zawana-court-desk-'));
const artifacts = process.env.COURT_DESK_ARTIFACTS || join(temp, 'artifacts');
mkdirSync(artifacts, { recursive: true });
const freePort = async () => { const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const port = s.address().port; await new Promise(r => s.close(r)); return port; };
const apiPort = await freePort(), uiPort = await freePort();
const ui = `http://127.0.0.1:${uiPort}`, api = `http://127.0.0.1:${apiPort}/api`;
const fixture = join(temp, 'fixture.json'), database = join(temp, 'qa.db');
writeFileSync(database, '');
const env = { ...process.env, DATABASE_URL: `file:${database.replaceAll('\\', '/')}`, NODE_ENV: 'test', AUTH_MODE: 'database', JWT_SECRET: 'court-desk-isolated-test-secret-more-than-thirty-two-characters', PORT: String(apiPort), CLIENT_URL: ui, PUBLIC_API_URL: `http://127.0.0.1:${apiPort}`, VITE_AUTH_MODE: 'database', VITE_API_URL: api, COURT_DESK_FIXTURE: fixture };
const children = [], errors = [];
let browser;
const start = (args, cwd) => { const child = spawn(process.execPath, args, { cwd, env, stdio: 'ignore' }); children.push(child); };
const ready = async url => { for (let i = 0; i < 160; i++) { if (children.some(c => c.exitCode !== null)) throw new Error('A QA server exited'); if (await fetch(url).then(r => r.ok).catch(() => false)) return; await new Promise(r => setTimeout(r, 125)); } throw new Error('QA server did not start'); };
try {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  execFileSync(process.execPath, ['--import', 'tsx', 'tests/court-desk-browser-fixture.ts'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  start(['--import', 'tsx', 'src/server.ts'], join(root, 'backend'));
  start(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(uiPort), '--strictPort'], root);
  await Promise.all([ready(`${api}/health`), ready(ui)]);
  const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await createNoticeContext(browser, { viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ token, origin }) => { if (location.origin === origin) { localStorage.setItem('zawana_access_token', token); localStorage.setItem('zawana_language', 'en'); } }, { token: frontOffice ? data.foToken : data.token, origin: ui });
  const page = await context.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => errors.push(e.message));

  const {PrismaClient}=createRequire(new URL('../backend/package.json',import.meta.url))('@prisma/client'),db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
  try{
   const send=async(path,token,body)=>{const response=await fetch(`${api}${path}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();assert.ok(response.ok,JSON.stringify(result));return result;};
   const until=async(predicate)=>{for(let attempt=0;attempt<120;attempt++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,100));}throw new Error('Notification action did not settle');};
   const open=async(token,path)=>{const account=await createNoticeContext(browser, {viewport:{width:390,height:900},reducedMotion:'reduce'});await account.addInitScript(token=>{localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');},token);const p=await account.newPage();p.setDefaultTimeout(15000);p.on('pageerror',error=>errors.push(error.message));await p.goto(ui+path);await p.getByRole('region',{name:'Notification inbox',exact:true}).waitFor();const prompt=p.getByRole('button',{name:'Not now',exact:true});if(await prompt.count())await prompt.click();return p;};
   const create=async(time,courtIndex=3)=>send('/member/private-courses',data.memberToken,{courseId:data.courseId,courtId:data.courts[courtIndex].id,coachId:data.coachId,date:data.date,time}).then(result=>result.booking);
   const booking=await create('7:00 AM — 8:00 AM');
   assert.ok(booking.id);const initialReceipts=await db.transaction.findMany({orderBy:{id:'asc'}});
   const coach=await open(data.coachToken,'/coach/notifications');
   const notice=await db.notification.findFirstOrThrow({where:{entityId:booking.id,title:'New private course request'}});
   await db.notification.update({where:{id:notice.id},data:{link:'/coach/schedule'}});
   for(const width of [1440,390]){
    await coach.setViewportSize({width,height:900});await coach.goto(`${ui}/coach/notifications`);
    const linkedNotice=coach.locator(`[data-notification-id="${notice.id}"]`);
    await linkedNotice.getByRole('link',{name:'Review request',exact:true}).click();
    await coach.waitForURL(`**/coach/bookings?booking=${booking.id}`);
    await coach.locator('.coach-booking-row[data-linked="true"]').waitFor();
   }
   await until(async()=>await db.notificationRead.count({where:{notificationId:notice.id}})===1);
   await coach.goto(`${ui}/coach/bookings?booking=missing-record`);await coach.getByText('This booking is unavailable or is no longer assigned to you. Use Show all bookings to continue.',{exact:true}).waitFor();
   await coach.goto(`${ui}/coach`);await coach.getByRole('link',{name:'Review requests',exact:true}).waitFor();
   for(const width of [1440,768,390,320]){await coach.setViewportSize({width,height:900});assert.ok(await coach.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await coach.screenshot({path:join(artifacts,`coach-dashboard-${width}.png`),fullPage:true});}
   await coach.goto(`${ui}/coach/schedule`);await coach.getByRole('heading',{name:'Coach schedule & availability',exact:true}).waitFor();await coach.getByLabel('Calendar date',{exact:true}).fill(data.date);
   for(const view of ['Day','Week','Month']){await coach.getByRole('group',{name:'Calendar view',exact:true}).getByRole('button',{name:`${view} view`,exact:true}).click();assert.ok(await coach.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await coach.screenshot({path:join(artifacts,`coach-calendar-${view}-320.png`),fullPage:true});}
   await coach.goto(`${ui}/coach/bookings?booking=${booking.id}`);await coach.locator('.coach-booking-row').waitFor();
   for(const width of [1440,768,390,320]){await coach.setViewportSize({width,height:900});assert.ok(await coach.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await coach.screenshot({path:join(artifacts,`coach-bookings-${width}.png`),fullPage:true});}
   await coach.goto(`${ui}/coach/notifications`);
   const row=coach.locator(`[data-notification-id="${notice.id}"]`);
   await row.getByRole('button',{name:'Accept request',exact:true}).waitFor();
   const other=await fetch(`${api}/notifications`,{headers:{Authorization:`Bearer ${data.otherCoachToken}`}});assert.equal((await other.json()).some(n=>n.id===notice.id),false);
   await coach.route('**/coach/private-courses/*/decision',route=>route.fulfill({status:503,json:{message:'QA decision temporarily unavailable'}}));
   await row.getByRole('button',{name:'Accept request',exact:true}).click();await row.getByRole('alert').filter({hasText:'QA decision temporarily unavailable'}).waitFor();assert.equal((await db.booking.findUniqueOrThrow({where:{id:booking.id}})).status,'PENDING_COACH_CONFIRMATION');
   await coach.unroute('**/coach/private-courses/*/decision');
   const accept=row.getByRole('button',{name:'Accept request',exact:true});await accept.evaluate(button=>{button.click();button.click();});
   await until(async()=>(await db.booking.findUniqueOrThrow({where:{id:booking.id}})).status==='AWAITING_PAYMENT');
   await accept.waitFor({state:'detached'});assert.equal(await row.count(),1);await coach.reload();await row.waitFor();assert.equal(await row.getByRole('button',{name:'Accept request',exact:true}).count(),0);
   const member=await open(data.memberToken,'/notifications');
   const payment=await db.notification.findFirstOrThrow({where:{entityId:booking.id,title:'Coach confirmed your private course'}}),paymentRow=member.locator(`[data-notification-id="${payment.id}"]`);
   await member.route('**/member/private-courses/*/pay',route=>route.fulfill({status:503,json:{message:'QA payment temporarily unavailable'}}));
   await paymentRow.getByRole('button',{name:'Confirm simulated payment',exact:true}).click();await paymentRow.getByRole('alert').filter({hasText:'QA payment temporarily unavailable'}).waitFor();assert.equal(await db.transaction.count({where:{resourceType:'booking',resourceId:booking.id}}),0);
   await member.unroute('**/member/private-courses/*/pay');
   const pay=paymentRow.getByRole('button',{name:'Confirm simulated payment',exact:true});await pay.evaluate(button=>{button.click();button.click();});
   await until(async()=>(await db.booking.findUniqueOrThrow({where:{id:booking.id}})).paymentStatus==='paid');
   await pay.waitFor({state:'detached'});assert.equal(await paymentRow.count(),1);await member.reload();await paymentRow.waitFor();assert.equal(await paymentRow.getByRole('button',{name:'Confirm simulated payment',exact:true}).count(),0);await paymentRow.getByRole('link',{name:'View details',exact:true}).waitFor();assert.equal(await paymentRow.getByRole('link',{name:'Pay now',exact:true}).count(),0);
   assert.equal(await db.transaction.count({where:{resourceType:'booking',resourceId:booking.id}}),1);assert.deepEqual(await db.transaction.findMany({where:{id:{in:initialReceipts.map(row=>row.id)}},orderBy:{id:'asc'}}),initialReceipts);
   const declined=await create('8:00 AM — 9:00 AM');await coach.reload();await coach.getByRole('button',{name:/^Notifications(?:,|$)/}).click();
   const panel=coach.getByRole('region',{name:'Notifications',exact:true});const declineNotice=await db.notification.findFirstOrThrow({where:{entityId:declined.id,title:'New private course request'}});await panel.locator(`[data-notification-id="${declineNotice.id}"]`).getByRole('button',{name:'Decline',exact:true}).click();await until(async()=>(await db.booking.findUniqueOrThrow({where:{id:declined.id}})).status==='COACH_DECLINED');await panel.locator(`[data-notification-id="${declineNotice.id}"]`).waitFor();await coach.keyboard.press('Escape');
   const pendingBooking=await create('8:00 AM — 9:00 AM',4);
   await send(`/coach/private-courses/${pendingBooking.id}/decision`,data.coachToken,{decision:'accept'});
   const paymentNotice=await db.notification.findFirstOrThrow({where:{entityId:pendingBooking.id,title:'Coach confirmed your private course'}});
   await member.reload();
   const inbox=member.getByRole('region',{name:'Notification inbox',exact:true});
   await inbox.locator(`[data-notification-id="${paymentNotice.id}"]`).getByRole('button',{name:'Confirm simulated payment',exact:true}).waitFor();
   assert.equal(await inbox.getByRole('button',{name:'Cancel booking',exact:true}).count(),0);
   await member.getByRole('button',{name:/^Notifications(?:,|$)/}).click();
   const memberPanel=member.getByRole('region',{name:'Notifications',exact:true}),pendingPayment=memberPanel.locator(`[data-notification-id="${paymentNotice.id}"]`);
   await pendingPayment.getByRole('button',{name:'Confirm simulated payment',exact:true}).waitFor();
   assert.equal(await pendingPayment.getByRole('button',{name:'Cancel booking',exact:true}).count(),0);
   const cancellation=await fetch(`${api}/member/private-courses/${pendingBooking.id}/cancel`,{method:'POST',headers:{Authorization:`Bearer ${data.memberToken}`,'Content-Type':'application/json'},body:'{}'});
   assert.equal(cancellation.status,403);assert.equal((await cancellation.json()).code,'MEMBER_CANCELLATION_DISABLED');
   assert.equal((await db.booking.findUniqueOrThrow({where:{id:pendingBooking.id}})).status,'AWAITING_PAYMENT');
   assert.equal(await db.transaction.count({where:{resourceType:'booking',resourceId:pendingBooking.id}}),0);
   await member.keyboard.press('Escape');await coach.screenshot({path:join(artifacts,'coach-persistent-actions-mobile.png'),fullPage:true});await member.screenshot({path:join(artifacts,'member-persistent-actions-mobile.png'),fullPage:true});assert.deepEqual(errors,[]);
   console.log(JSON.stringify({ok:true,checks:['member and coach share the staff inbox style','recipient isolation','coach approval and member payment failure/retry','duplicate-click protection and one receipt','read and completed notifications persist after reload','coach decline works from the bell; member cancellation stays disabled without changing bookings'],artifacts}));
  }finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
