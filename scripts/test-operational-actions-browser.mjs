import { createRegressionContext } from './browser-context.mjs';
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
  const context = await createRegressionContext(browser, { viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ token, origin }) => { if (location.origin === origin) { localStorage.setItem('zawana_access_token', token); localStorage.setItem('zawana_language', 'en'); } }, { token: frontOffice ? data.foToken : data.token, origin: ui });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));

  const {PrismaClient}=createRequire(new URL('../backend/package.json',import.meta.url))('@prisma/client');
  const db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
  const actorContext=async token=>{const c=await createRegressionContext(browser, {viewport:{width:1440,height:1000},reducedMotion:'reduce'});await c.addInitScript(({token,origin})=>{if(location.origin===origin){localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');}},{token,origin:ui});return c;};
  const json=async(token,path,body)=>{const response=await fetch(`${api}${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();assert.ok(response.ok,`${path}: ${JSON.stringify(result)}`);return result;};
  const shift=(date,days)=>{const day=new Date(`${date}T12:00:00Z`);day.setUTCDate(day.getUTCDate()+days);return day.toISOString().slice(0,10);};
  page.setDefaultTimeout(20000);let foContext,coachContext;
  try{
   const date=shift(data.date,4),bookings=[],receipts=[];
   for(let i=0;i<3;i++){
    const booking=await db.booking.create({data:{code:`ACTION-QA-${i}`,userId:data.memberId,kind:'court',courtId:data.courts[i].id,title:`Court ${i+1}`,date,time:'8:00 AM — 9:00 AM',status:'CONFIRMED',paymentStatus:'paid',price:20000,location:'Arena'}});bookings.push(booking);
    receipts.push(await db.transaction.create({data:{resourceType:'booking',resourceId:booking.id,userId:data.memberId,date,customer:'Alex Tan',business:'Badminton',item:'Court rental',amount:20000,discount:0,tax:0,finalAmount:20000,paymentMethod:'Cash',staff:'Desk Preview',status:'paid'}}));
   }
   const batch=await json(data.token,'/rescheduling/requests/batch',{bookingIds:bookings.map(row=>row.id),reason:'MAINTENANCE',requestKey:crypto.randomUUID()});
   const request=id=>batch.requests.find(row=>row.bookingId===id);
   foContext=await actorContext(data.foToken);const fo=await foContext.newPage();fo.on('pageerror',e=>errors.push(e.message));fo.setDefaultTimeout(20000);
   await page.goto(`${ui}/admin/court-rentals`);await page.getByLabel('Operating day',{exact:true}).fill(date);
   await fo.goto(`${ui}/badminton-fo/courts`);await fo.getByLabel('Operating day',{exact:true}).fill(date);
   const table=page.getByRole('region',{name:'Daily court timetable',exact:true}),foTable=fo.getByRole('region',{name:'Daily court timetable',exact:true});
   await table.getByRole('link',{name:'Awaiting Customer — open action',exact:true}).nth(2).waitFor();
   assert.equal((await json(data.token,'/rescheduling/actions')).counts.total,0);
   await json(data.memberToken,`/rescheduling/requests/${request(bookings[0].id).id}/respond`,{action:'REFUND_REQUESTED'});
   await json(data.memberToken,`/rescheduling/requests/${request(bookings[1].id).id}/respond`,{action:'ADMIN_HANDLING'});
   await db.court.update({where:{id:data.courts[3].id},data:{price:25000}});
   const target={courtId:data.courts[3].id,date,time:'9:00 AM — 10:00 AM'},q=await json(data.memberToken,`/rescheduling/requests/${request(bookings[2].id).id}/quote`,target);
   await json(data.memberToken,`/rescheduling/requests/${request(bookings[2].id).id}/confirm`,{target,revision:q.revision,acknowledged:false,paymentConfirmed:false});
   for(const surface of [table,foTable])for(const label of ['Refund Required','Admin Action Required','Ready to Reschedule'])await surface.getByRole('link',{name:`${label} — open action`,exact:true}).waitFor();
   const bookingCard=table.locator('.court-timetable__event-container[data-action=true]').first();
   const titleBox=await bookingCard.locator('strong').boundingBox(),timeBox=await bookingCard.locator('.desk-event-time-compact').boundingBox(),badgeBox=await bookingCard.locator('.operational-action-indicator').boundingBox();
   assert.ok(titleBox&&timeBox&&badgeBox&&titleBox.y+titleBox.height<=badgeBox.y&&timeBox.y+timeBox.height<=badgeBox.y,'Original identity and time remain visible above the action');
   await bookingCard.screenshot({path:join(artifacts,'booking-action-original-details.png')});
   await page.locator('a[href="/admin/court-rentals"] .pending-action-counter').filter({visible:true}).waitFor();
   assert.equal(await page.locator('a[href="/admin/court-rentals"] .pending-action-counter').filter({visible:true}).innerText(),'+3');
   const notices=await json(data.token,'/notifications');if(notices.length)await json(data.token,'/notifications/read',{ids:notices.map(row=>row.id)});
   assert.equal((await json(data.token,'/rescheduling/actions')).counts.total,3);
   assert.equal(await table.getByRole('link',{name:'Refund Required — open action',exact:true}).evaluate(el=>getComputedStyle(el).animationName),'none');
   for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:1000});await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1);await page.screenshot({path:join(artifacts,`action-indicators-${width}.png`)});}
   await page.setViewportSize({width:1440,height:1000});
   await page.route('**/api/rescheduling/actions',route=>route.fulfill({status:503,json:{message:'Actions temporarily unavailable'}}));await page.evaluate(()=>window.dispatchEvent(new Event('online')));
   await page.getByRole('button',{name:'Pending actions could not refresh. Retry',exact:true}).waitFor();assert.equal(await table.getByRole('link',{name:'Refund Required — open action',exact:true}).count(),1);
   await page.unroute('**/api/rescheduling/actions');await page.getByRole('button',{name:'Pending actions could not refresh. Retry',exact:true}).click();await page.getByRole('button',{name:'Pending actions could not refresh. Retry',exact:true}).waitFor({state:'hidden'});
   await table.getByRole('link',{name:'Refund Required — open action',exact:true}).click();
   const refund=page.getByRole('dialog',{name:'Process refund',exact:true});await refund.getByLabel('Refund Notes',{exact:true}).fill('Cash returned and checked by admin');await refund.getByRole('button',{name:'Review Refund',exact:true}).click();
   let submissions=0;page.on('request',r=>{if(r.url().endsWith(`/rescheduling/refunds/bookings/${bookings[0].id}/complete`)&&r.method()==='POST')submissions++;});
   await refund.getByRole('button',{name:'Confirm Refund Completed',exact:true}).evaluate(button=>{button.click();button.click();});await refund.waitFor({state:'hidden'});assert.equal(submissions,1);
   await foTable.getByRole('link',{name:'Refund Required — open action',exact:true}).waitFor({state:'hidden'});await fo.locator('a[href="/badminton-fo/courts"] .pending-action-counter').filter({visible:true}).getByText('+2',{exact:true}).waitFor();
   for(const receipt of receipts)assert.deepEqual(await db.transaction.findUnique({where:{id:receipt.id}}),receipt);
   assert.equal(await db.bookingRefund.count({where:{bookingId:bookings[0].id}}),1);
   await foTable.getByRole('link',{name:'Admin Action Required — open action',exact:true}).click();const details=fo.getByRole('dialog',{name:'Reschedule request details',exact:true});await details.waitFor();await details.getByRole('button',{name:'Close request details',exact:true}).click();
   await fo.goto(`${ui}/badminton-fo/courts`);await fo.getByLabel('Operating day',{exact:true}).fill(date);await foTable.getByRole('link',{name:'Ready to Reschedule — open action',exact:true}).click();await fo.getByRole('dialog',{name:'Move selected bookings',exact:true}).getByLabel('Destination time 1',{exact:true}).waitFor();
   assert.deepEqual(await db.booking.findUnique({where:{id:bookings[2].id}}),bookings[2]);
   await json(data.token,`/rescheduling/requests/${request(bookings[1].id).id}/cancel`,{});await json(data.token,`/rescheduling/requests/${request(bookings[2].id).id}/cancel`,{});
   assert.equal((await json(data.token,'/rescheduling/actions')).counts.total,0);
   const privateBooking=await db.booking.create({data:{code:'ACTION-PRIVATE',userId:data.memberId,kind:'private_course',courtId:data.courts[3].id,coachId:data.coachId,title:'Private coaching',date:shift(date,1),time:'9:00 AM — 10:00 AM',price:20000,status:'CONFIRMED',paymentStatus:'paid',location:'Arena'}});
   const session=await json(data.memberToken,`/rescheduling/member/bookings/${privateBooking.id}/session`,{}),privateTarget={courtId:data.courts[3].id,date:privateBooking.date,time:'10:00 AM — 11:00 AM'},quote=await json(data.memberToken,`/rescheduling/requests/${session.id}/quote`,privateTarget);
   const response=await json(data.memberToken,`/rescheduling/requests/${session.id}/confirm`,{target:privateTarget,revision:quote.revision,acknowledged:false,paymentConfirmed:false});
   coachContext=await actorContext(data.coachToken);const coach=await coachContext.newPage();coach.on('pageerror',e=>errors.push(e.message));await coach.goto(`${ui}/coach/bookings?proposal=${response.privateProposalId}`);
   const tabs=coach.getByRole('group',{name:'Coach booking sections',exact:true});
   await tabs.getByRole('button',{name:/^Replacement requests/}).waitFor();
   assert.equal(await tabs.getByRole('button',{name:/^Replacement requests/}).getAttribute('aria-pressed'),'true');
   await tabs.getByRole('button',{name:/^Bookings & requests/}).click();
   await coach.locator(`#private-proposal-${response.privateProposalId}`).waitFor({state:'hidden'});assert.equal(await coach.locator(`#private-proposal-${response.privateProposalId}`).count(),0);
   await tabs.getByRole('button',{name:/^Replacement requests/}).click();
   await tabs.locator('.pending-action-counter').getByText('+1',{exact:true}).waitFor();
   const proposal=coach.locator(`#private-proposal-${response.privateProposalId}`);await proposal.getByText('Needs review',{exact:true}).waitFor();assert.ok(await proposal.getByRole('button',{name:'Keep original time',exact:true}).isDisabled());assert.ok(await proposal.getByRole('button',{name:'Approve new time',exact:true}).isEnabled());
   for(const width of [1440,768,390,320]){await coach.setViewportSize({width,height:900});await coach.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);await coach.screenshot({path:join(artifacts,`coach-replacement-${width}.png`)});}
   assert.equal(await proposal.getByText('Original booking',{exact:true}).count(),1);assert.equal(await proposal.getByText('Requested booking',{exact:true}).count(),1);
   await proposal.getByRole('button',{name:'Approve new time',exact:true}).click();await proposal.getByText('Approved',{exact:true}).waitFor();await coach.waitForFunction(()=>!document.querySelector('a[href="/coach/bookings"] .pending-action-counter'));
   assert.equal((await db.booking.findUniqueOrThrow({where:{id:privateBooking.id}})).time,privateTarget.time);
   await coach.goto(`${ui}/coach/schedule`);await coach.getByLabel('Calendar date',{exact:true}).fill(privateBooking.date);
   await coach.getByRole('group',{name:'Calendar view'}).getByRole('button',{name:'Day',exact:true}).click();
   await coach.locator('.coach-calendar-event-member').first().waitFor();
   for(const width of [1440,768,390,320]){await coach.setViewportSize({width,height:900});await coach.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);await coach.screenshot({path:join(artifacts,`coach-calendar-${width}.png`)});}
   await coach.getByRole('group',{name:'Calendar view'}).getByRole('button',{name:'Month',exact:true}).click();await coach.locator('.coach-calendar-month-day').first().waitFor();
   await coach.locator('.coach-calendar-month-day>button').first().click();assert.equal(await coach.getByRole('group',{name:'Calendar view'}).getByRole('button',{name:'Day',exact:true}).getAttribute('aria-pressed'),'true');
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({ok:true,checks:['independent grouped response indicators and counters','no manual refresh across admin/FO sessions','notification reads preserve pending work','direct refund, grouped-request details and booking-specific reschedule links','refund duplicate guard and original ledger preservation','stale-read retention and retry','assigned coach response and counter removal','reduced motion and 1440/768/390/320 layouts'],artifacts}));
  }catch(error){if(foContext){for(const [index,view] of foContext.pages().entries()){await view.screenshot({path:join(artifacts,`fo-operational-failure-${index}.png`)}).catch(()=>{});console.error('FO failure state',JSON.stringify({url:view.url(),day:await view.getByLabel('Operating day',{exact:true}).inputValue().catch(()=>null),text:await view.locator('main').innerText().catch(()=>null)}));}}await page.screenshot({path:join(artifacts,'operational-actions-failure.png')}).catch(()=>{});throw error;}
  finally{await foContext?.close();await coachContext?.close();await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
