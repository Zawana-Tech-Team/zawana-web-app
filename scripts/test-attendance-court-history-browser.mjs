import { createRegressionContext } from './browser-context.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

  const { PrismaClient } = createRequire(new URL('../backend/package.json', import.meta.url))('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    const shift=(date,n)=>{const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
    const past=shift(data.date,-7),future=shift(data.date,7);
    const rental=async(code,date,time,status='confirmed')=>db.booking.create({data:{code,userId:data.memberId,kind:'court',courtId:data.courts[4].id,title:'Court 3',date,time,location:'Arena',price:40000,status,paymentStatus:'paid',meta:JSON.stringify({customerName:code})}});
    await rental('Historical rental',past,'9:00 AM — 11:00 AM','COMPLETED');
    await rental('Clock rental',data.date,'8:00 AM — 9:00 AM');
    await rental('Two hour rental',data.date,'9:00 AM — 11:00 AM');
    await rental('Future rental',future,'9:00 AM — 11:00 AM');
    await rental('Expired hold',past,'11:00 AM — 12:00 PM','EXPIRED');
    for(const date of [past,data.date])await db.booking.create({data:{code:`PRIVATE-HISTORY-${date}`,userId:data.memberId,kind:'private_course',courtId:data.courts[5].id,coachId:data.coachId,meta:JSON.stringify({courseId:data.courseId}),title:'Historic private lesson',date,time:'7:00 AM — 8:00 AM',location:'Arena',price:65000,status:'COMPLETED',paymentStatus:'paid'}});
    await db.courtBlock.create({data:{courtId:data.courts[6].id,date:'',dayOfWeek:data.dayOfWeek,start:'10:00',end:'11:00',title:'Historical weekly class',type:'class',active:true,effectiveFrom:past,effectiveUntil:future}});
    const buyer=await db.user.create({data:{name:'Package purchaser B',email:'history-buyer@example.test',role:'member'}});
    const beneficiary=await db.badmintonBeneficiary.create({data:{name:'Attendance beneficiary',purchaserId:data.memberId}});
    const pkg=await db.badmintonPackage.create({data:{title:'History Foundation',price:120000,sessions:12,validity:30,description:''}});
    const makePackage=async(name,userId,beneficiaryId,payer)=>{
      const purchase=await db.badmintonPackagePurchase.create({data:{code:randomUUID(),userId:payer,beneficiaryId,packageId:pkg.id,packageName:name,price:120000,status:'PAID'}});
      const enrollment=await db.badmintonEnrollment.create({data:{userId,studentId:beneficiaryId||userId,studentName:beneficiaryId?'Attendance beneficiary':'Alex Tan',beneficiaryId,purchaseId:purchase.id,phone:'',packageId:pkg.id,packageName:name,sessionsTotal:12,sessionsRemaining:8,startDate:past,expiryDate:shift(future,30)}});
      await db.badmintonCheckIn.create({data:{enrollmentId:enrollment.id,date:data.date,time:'08:00'}});return enrollment;
    };
    await makePackage('Gift from B',data.memberId,beneficiary.id,buyer.id);
    await makePackage('Gift from Alex',data.memberId,beneficiary.id,data.memberId);
    await makePackage('Self package',data.memberId,null,data.memberId);
    const receipts=await db.transaction.findMany(),balances=await db.badmintonEnrollment.findMany(),visits=await db.badmintonCheckIn.findMany();
    for(const [role,token,route] of [['admin',data.token,'/admin/court-rentals'],['badminton-fo',data.foToken,'/badminton-fo/courts']]){
      const context=await createRegressionContext(browser,{viewport:{width:1440,height:1000},reducedMotion:'reduce'});
      await context.addInitScript(token=>{localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');},token);
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      const instant=time=>new Date(`${data.date}T${time}:00+06:30`);
      await page.clock.setFixedTime(instant('08:59'));
      await page.goto(`${ui}${route}`);
      const date=async value=>{await page.getByLabel('Operating day',{exact:true}).fill(value);await page.locator('.court-timetable[aria-busy="false"]').waitFor();};
      await date(data.date);
      const event=name=>page.locator('button.court-timetable__event').filter({has:page.locator('strong',{hasText:name})});
      const state=async(name,value)=>{await event(name).locator(`xpath=self::*[@data-time-state="${value}"]`).waitFor();assert.equal(await event(name).isEnabled(),true);};
      await state('Clock rental','ongoing');await state('Two hour rental','upcoming');
      const nine=page.locator('.court-timetable__column[aria-label="Court 7"] .court-timetable__slot').filter({hasText:'Available'}).locator('xpath=self::*[contains(@aria-label,"9:00 AM — 10:00 AM")]');
      assert.equal(await nine.isEnabled(),true);await nine.click();
      await page.clock.setFixedTime(instant('09:00'));
      await state('Clock rental','elapsed');await state('Two hour rental','ongoing');
      const elapsedNine=page.locator('.court-timetable__column[aria-label="Court 7"] .court-timetable__slot[aria-label*="9:00 AM — 10:00 AM"]');
      assert.equal(await elapsedNine.isDisabled(),true);assert.equal(await elapsedNine.getAttribute('data-state'),'elapsed');
      assert.equal(await elapsedNine.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(237, 240, 243)');
      assert.notEqual(await event('Clock rental').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
      await page.clock.setFixedTime(instant('11:00'));await state('Two hour rental','elapsed');
      await date(past);await state('Historical rental','elapsed');await state('Historic private lesson','elapsed');await state('Historical weekly class','elapsed');
      assert.equal(await event('Expired hold').count(),0);
      const rejected=await context.request.post(`${api}/staff/court-desk/rentals`,{headers:{Authorization:`Bearer ${token}`},data:{courtId:data.courts[7].id,date:past,time:'9:00 AM — 10:00 AM',customer:'Past slot attempt',customerPhone:'09123456789',expectedPrice:20000,requestKey:randomUUID(),payment:{method:'CASH'}}});assert.equal(rejected.status(),400,await rejected.text());
      const response=await context.request.get(`${api}/staff/court-desk/rentals?date=${past}`,{headers:{Authorization:`Bearer ${token}`}});assert.equal(response.status(),200);const history=await response.json();assert.equal(history.find(r=>r.customer==='Historical rental').session,120);
      await event('Historical rental').click();await page.getByRole('button',{name:'View Details',exact:true}).click();await page.getByRole('dialog',{name:'Booking details',exact:true}).waitFor();await page.getByRole('dialog').getByText('Historical rental',{exact:true}).first().waitFor();await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      await page.getByRole('button',{name:'Clear Selection',exact:true}).click();await event('Historic private lesson').click();await page.getByRole('button',{name:'View Details',exact:true}).click();await page.getByRole('dialog',{name:'Booking details',exact:true}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      await page.getByRole('button',{name:'Clear Selection',exact:true}).click();await event('Historical weekly class').click();await page.getByRole('button',{name:'View Details',exact:true}).click();await page.getByRole('dialog',{name:'Selection details',exact:true}).getByText('Historical weekly class',{exact:true}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'Done',exact:true}).click();
      await date(future);await state('Future rental','upcoming');await state('Historical weekly class','upcoming');assert.equal(await page.locator('.court-timetable__slot[data-state="elapsed"]').count(),0);
      await date(past);
      for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:join(artifacts,`${role}-history-${width}.png`),fullPage:true});}
      await page.setViewportSize({width:1440,height:1000});
      await page.goto(`${ui}/${role}/attendance`);
      await page.getByRole('button',{name:'Attendance beneficiary',exact:true}).first().click();
      await page.getByRole('dialog').locator('dt').filter({hasText:'Purchased By'}).waitFor();assert.ok(['Alex Tan','Package purchaser B'].includes(await page.getByRole('dialog').locator('dt').filter({hasText:'Purchased By'}).locator('xpath=following-sibling::dd').innerText()));await page.getByRole('dialog').getByRole('button',{name:'Done',exact:true}).click();
      await page.getByRole('button',{name:'Records',exact:true}).click();
      const people=page.getByRole('link',{name:'Attendance beneficiary',exact:true});await people.first().waitFor();await people.first().click();await page.getByRole('heading',{name:'Attendance beneficiary',level:1,exact:true}).waitFor();
      for(const [title,payer] of [['Gift from B','Package purchaser B'],['Gift from Alex','Alex Tan']]){const card=page.locator('article.attendee-package-card').filter({has:page.getByRole('heading',{name:new RegExp(title)})});assert.equal(await card.locator('.attendee-package-payer').innerText(),`Purchased by ${payer}`);}
      await page.goto(`${ui}/${role}/customers/${data.memberId}`);await page.getByRole('heading',{name:'Alex Tan',level:1,exact:true}).waitFor();assert.equal(await page.locator('article.attendee-package-card').filter({has:page.getByRole('heading',{name:/Self package/})}).locator('.attendee-package-payer').innerText(),'Purchased by Alex Tan');
      await context.close();
    }
    assert.deepEqual(await db.transaction.findMany(),receipts);assert.deepEqual(await db.badmintonEnrollment.findMany(),balances);assert.deepEqual(await db.badmintonCheckIn.findMany(),visits);assert.deepEqual(errors,[]);
    console.log(JSON.stringify({ok:true,checks:['Admin/FO per-package registered purchasers','self and mixed purchasers via attendance customer links','completed rental/private/weekly history across dates','automatic Yangon clock transitions','expired empty slots disabled and muted historical bookings clickable','future slots remain upcoming','320/390/768/1440 layouts','financial, attendance and balances unchanged'],artifacts}));
  }catch(error){for(const open of browser.contexts().flatMap(value=>value.pages()))console.error('QA PAGE',open.url(),(await open.locator('body').innerText()).slice(-5000));throw error;}finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
