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
  const page = await context.newPage(); page.setDefaultTimeout(15000); page.on('pageerror', e => errors.push(e.message));

  const {PrismaClient}=createRequire(new URL('../backend/package.json',import.meta.url))('@prisma/client'),db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
  try{
   const own=await db.transaction.create({data:{userId:data.memberId,date:data.date,customer:'Member payment',business:'Badminton',item:'Pending court payment',amount:20000,discount:0,tax:0,finalAmount:20000,paymentMethod:'Cash',staff:'Desk Preview',status:'pending'}});
   for(const role of ['member','admin','badminton_fo'])for(const status of ['pending','paid','failed','refunded']){
    const token=role==='member'?data.memberToken:role==='admin'?data.token:data.foToken;
    const response=await fetch(`${api}/transactions?page=1&limit=10&status=${status}`,{headers:{Authorization:`Bearer ${token}`}}),body=await response.json();
    console.log('Finance filter',role,status,response.status,body.message||body.pagination?.total);assert.equal(response.status,200,JSON.stringify(body));
   }
   for(const token of [data.memberToken,data.token,data.foToken]){
    const response=await fetch(`${api}/bookings?page=1&limit=10&status=pending`,{headers:{Authorization:`Bearer ${token}`}}),body=await response.json();assert.equal(response.status,200);assert.ok(body.data.every(row=>row.status==='pending'));console.log('Pending bookings',response.status,body.pagination.total);
   }
   const bookingsBefore=await db.booking.findMany({orderBy:{id:'asc'}});
   const memberContext=await createRegressionContext(browser, {viewport:{width:390,height:844},reducedMotion:'reduce'});
   await memberContext.addInitScript(token=>{localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');},data.memberToken);
   const memberPage=await memberContext.newPage();memberPage.setDefaultTimeout(15000);memberPage.on('pageerror',e=>errors.push(e.message));
   const select=async(p,label,value)=>{const native=p.locator(`select[aria-label="${label}"]`);await native.selectOption(value,{force:true});};
   await memberPage.goto(`${ui}/payments`);
   await memberPage.getByText('Filters',{exact:false}).first().click();
   await select(memberPage,'Filter payment status','pending');
   await memberPage.locator('.payment-history-card[data-status="pending"]').waitFor();
   assert.equal(await memberPage.getByRole('alert').count(),0);
   await memberPage.goto(`${ui}/book/court`);
   const dateLabel=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric'}).format(new Date(`${data.date}T12:00:00Z`));
   await memberPage.getByRole('heading',{name:'Make time to play.',exact:true}).waitFor();
   if(!await memberPage.getByRole('button',{name:dateLabel,exact:true}).count())await memberPage.getByRole('button',{name:'Next month',exact:true}).click();
   await memberPage.getByRole('button',{name:dateLabel,exact:true}).click();
   await memberPage.getByText('Preferred times (optional)',{exact:false}).click();
   await memberPage.getByRole('button',{name:'Preferred time 9:00 AM — 10:00 AM',exact:true}).click();
   await memberPage.getByRole('button',{name:'Choose courts',exact:true}).click();
   const unavailable=memberPage.locator('button[data-preferred-available="false"]').filter({hasText:'Court 1'});
   await unavailable.waitFor();assert.equal(await unavailable.isDisabled(),true);
   const available=memberPage.locator('button[data-preferred-available="true"]').filter({hasText:'Court 2'});assert.equal(await available.isEnabled(),true);
   const floor=memberPage.getByRole('region',{name:'2nd floor',exact:true});
   const availability=await floor.locator('button[data-preferred-available]').evaluateAll(nodes=>nodes.map(n=>n.dataset.preferredAvailable));
   assert.ok(availability.lastIndexOf('true')<availability.indexOf('false'));
   await available.click();await memberPage.getByRole('button',{name:'Court 2, 9:00 AM — 10:00 AM, Available',exact:true}).waitFor();
   await memberPage.screenshot({path:join(artifacts,'member-preferred-courts-mobile.png'),fullPage:true});
   await memberPage.getByRole('button',{name:'Edit dates & times',exact:true}).click();
   await memberPage.getByText('Preferred times (optional)',{exact:false}).click();
   await memberPage.getByRole('button',{name:'Preferred time 9:00 AM — 10:00 AM',exact:true}).click();
   await memberPage.getByRole('button',{name:'Preferred time 7:00 AM — 8:00 AM',exact:true}).click();
   await memberPage.getByRole('button',{name:'Choose courts',exact:true}).click();
   assert.equal(await memberPage.locator('button[data-preferred-available="true"]').filter({hasText:'Court 1'}).isEnabled(),true);
   for(const role of ['admin','badminton_fo']){
    const staff=role==='admin'?context:await createRegressionContext(browser, {viewport:{width:390,height:844},reducedMotion:'reduce'});
    if(role!=='admin')await staff.addInitScript(token=>{localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');},data.foToken);
    const staffPage=role==='admin'?page:await staff.newPage();staffPage.setDefaultTimeout(15000);staffPage.on('pageerror',e=>errors.push(e.message));
    await staffPage.goto(`${ui}${role==='admin'?'/admin/court-rentals':'/badminton-fo/courts'}`);
    await staffPage.getByLabel('Operating day',{exact:true}).fill(data.date);
    await staffPage.waitForFunction(()=>document.querySelector('.court-timetable')?.getAttribute('aria-busy')==='false');
    await select(staffPage,'Selection time','9:00 AM — 10:00 AM');
    const heading=staffPage.locator('.court-timetable__heading').filter({hasText:'Court 1'});assert.equal(await heading.isDisabled(),true);
    assert.equal(await staffPage.locator('.court-timetable__heading').filter({hasText:'Court 2'}).isEnabled(),true);
    assert.equal(await staffPage.locator('.court-timetable__column[aria-label="Court 1"] .court-timetable__slot:enabled').count(),0);
    assert.equal(await staffPage.locator('.court-timetable__column[aria-label="Court 1"] .court-timetable__event[data-kind="booked"]').isEnabled(),true);
    await select(staffPage,'Selection time','7:00 AM — 8:00 AM');assert.equal(await heading.isEnabled(),true);
    await staffPage.screenshot({path:join(artifacts,`${role}-preferred-courts.png`),fullPage:true});
    if(role!=='admin')await staff.close();
   }
   await db.notification.createMany({data:Array.from({length:31},(_,i)=>({id:`qa-member-history-${i}`,userId:data.memberId,audience:'member',title:`Member history ${i}`,body:'Retained original notice',createdAt:new Date(Date.now()-i*1000)}))});
   await memberPage.goto(`${ui}/notifications`);
   const latest=memberPage.locator('[data-notification-id="qa-member-history-0"]');await latest.waitFor();
   await latest.getByRole('button',{name:'Mark read',exact:true}).click();
   for(let attempt=0;attempt<100;attempt++){if(await db.notificationRead.count({where:{notificationId:'qa-member-history-0',userId:data.memberId}}))break;await memberPage.waitForTimeout(100);}
   assert.equal(await db.notificationRead.count({where:{notificationId:'qa-member-history-0',userId:data.memberId}}),1);
   await memberPage.reload();await latest.waitFor();assert.equal(await latest.getAttribute('data-notification-read'),'true');
   const pager=memberPage.getByRole('navigation',{name:'Notification pagination',exact:true});await pager.getByRole('button',{name:'Next',exact:true}).click();await memberPage.locator('[data-notification-id="qa-member-history-30"]').waitFor();
   assert.equal(await memberPage.locator('[data-notification-id]').count(),11);
   await memberPage.screenshot({path:join(artifacts,'member-persistent-history-mobile.png'),fullPage:true});
   assert.deepEqual(await db.booking.findMany({orderBy:{id:'asc'}}),bookingsBefore);
   assert.deepEqual(errors,[]);await memberContext.close();
   assert.deepEqual(await db.transaction.findUnique({where:{id:own.id}}),own);
   console.log(`PASS pending filters, member payment UI and preferred-time court availability for members, Admin and FO; no booking or ledger mutations. Artifacts: ${artifacts}`);
  }finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
