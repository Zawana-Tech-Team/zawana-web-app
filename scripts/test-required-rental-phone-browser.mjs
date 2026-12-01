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
   const postRental=async(token,body)=>{const response=await fetch(`${api}/staff/court-desk/rentals`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};};
   const counts=async()=>Promise.all([db.booking.count(),db.transaction.count(),db.bookingSubmission.count(),db.bookingChangeHistory.count(),db.notification.count()]);
   const originalUsers=await db.user.findMany({orderBy:{id:'asc'}}),originalBookings=await db.booking.findMany({orderBy:{id:'asc'}}),originalLedger=await db.transaction.findMany({orderBy:{id:'asc'}});
   for(const [index,role] of ['admin','badminton_fo'].entries()){
    const token=role==='admin'?data.token:data.foToken;
    const base={courtId:data.courts[3].id,date:data.date,time:'6:00 AM — 7:00 AM',customer:'API contact validation',expectedPrice:20000,payment:{method:'CASH'}};
    const before=await counts();
    for(const phone of [undefined,'','   ','phone number','123','+95 9 invalid','1234567890123456']){
     const result=await postRental(token,{...base,...(phone===undefined?{}:{customerPhone:phone}),requestKey:crypto.randomUUID()});assert.equal(result.status,400,JSON.stringify(result.body));
    }
    assert.deepEqual(await counts(),before,'Invalid contact details cannot create bookings, receipts or submissions');
    const day=new Date(`${data.date}T12:00:00Z`);day.setUTCDate(day.getUTCDate()+index+1);const date=day.toISOString().slice(0,10);
    const account=await createRegressionContext(browser, {viewport:{width:1440,height:1000},reducedMotion:'reduce'});await account.addInitScript(token=>{localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');},token);const screen=await account.newPage();screen.setDefaultTimeout(15000);screen.on('pageerror',error=>errors.push(error.message));
    await screen.goto(`${ui}${role==='admin'?'/admin/court-rentals':'/badminton-fo/courts'}`);await screen.getByLabel('Operating day',{exact:true}).fill(date);await screen.waitForFunction(()=>document.querySelector('.court-timetable')?.getAttribute('aria-busy')==='false');
    await screen.getByRole('button',{name:`Court 1, ${date}, 6:00 AM — 7:00 AM, Available`,exact:true}).click();await screen.getByRole('button',{name:`Court 2, ${date}, 7:00 AM — 8:00 AM, Available`,exact:true}).click();await screen.getByRole('button',{name:/^Actions \(/}).click();await screen.getByRole('menuitem',{name:'Court Rental',exact:true}).click();
    const dialog=screen.getByRole('dialog',{name:'Record court rentals',exact:true}),name=dialog.getByLabel('Customer name',{exact:true}),phone=dialog.getByLabel('Customer phone number',{exact:true}),record=dialog.getByRole('button',{name:'Record rentals & payment',exact:true});
    assert.equal(await name.getAttribute('required'),'');assert.equal(await phone.getAttribute('required'),'');assert.equal(await phone.getAttribute('type'),'tel');
    const customer=`Required phone ${role}`,contact=index?'+95 9 912 345 678':'09 912 345 678';await name.fill(customer);await dialog.getByRole('button',{name:'Cash',exact:true}).click();await dialog.getByLabel('I received the full amount in cash.',{exact:true}).check();assert.equal(await record.isDisabled(),true,'Name and payment alone cannot submit');
    await phone.fill('123');await phone.blur();await dialog.getByRole('alert').filter({hasText:'Enter a valid customer phone number.'}).waitFor();assert.equal(await record.isDisabled(),true);
    await phone.fill(contact);assert.equal(await dialog.getByLabel('I received the full amount in cash.',{exact:true}).count(),0,'Contact changes require payment reconfirmation');assert.equal(await dialog.getByRole('button',{name:'Cash',exact:true}).getAttribute('aria-pressed'),'false');await dialog.getByRole('button',{name:'Cash',exact:true}).click();await dialog.getByLabel('I received the full amount in cash.',{exact:true}).check();assert.equal(await record.isEnabled(),true);
    for(const width of [1440,390,320]){await screen.setViewportSize({width,height:900});assert.ok(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1));await screen.screenshot({path:join(artifacts,`required-rental-phone-${role}-${width}.png`)});}
    let calls=0;screen.on('request',request=>{if(request.url().endsWith('/staff/court-desk/rentals')&&request.method()==='POST')calls++;});
    const response=screen.waitForResponse(response=>response.url().endsWith('/staff/court-desk/rentals')&&response.request().method()==='POST');await record.evaluate(button=>{button.click();button.click();});const saved=await response;assert.equal(saved.status(),201,await saved.text());const request=saved.request().postDataJSON(),result=await saved.json();assert.equal(result.bookings.length,2);await dialog.waitFor({state:'hidden'});assert.equal(calls,1);
    for(const booking of result.bookings){const stored=await db.booking.findUniqueOrThrow({where:{id:booking.id}}),meta=JSON.parse(stored.meta);assert.equal(meta.customerName,customer);assert.equal(meta.customerPhone,contact);assert.equal(stored.paymentStatus,'paid');assert.equal(await db.transaction.count({where:{resourceType:'booking',resourceId:booking.id}}),1);const details=await(await fetch(`${api}/rescheduling/bookings/${booking.id}/details`,{headers:{Authorization:`Bearer ${token}`}})).json();assert.equal(details.customer.phone,contact);assert.equal(details.customer.name,customer);}
    const committed=await counts(),replayed=await postRental(token,request);assert.equal(replayed.status,201);assert.deepEqual(await counts(),committed);const changed=await postRental(token,{...request,customerPhone:'09900000000'});assert.equal(changed.status,409);assert.deepEqual(await counts(),committed);
    await screen.locator('.court-timetable__event').filter({hasText:customer}).first().click();await screen.locator('[aria-label="Court selection actions"]').getByRole('button',{name:'View Details',exact:true}).click();const details=screen.getByRole('dialog',{name:'Booking details',exact:true});await details.getByText(contact,{exact:true}).waitFor();assert.equal(await details.getByRole('link',{name:'Call Customer',exact:true}).getAttribute('href'),`tel:${contact.replace(/[^+\d]/g,'')}`);await details.getByRole('button',{name:'Close',exact:true}).click();await account.close();
   }
   const denied=await postRental(data.memberToken,{courtId:data.courts[3].id,date:data.date,time:'6:00 AM — 7:00 AM',customer:'Denied',customerPhone:'09912345678',expectedPrice:20000,payment:{method:'CASH'},requestKey:crypto.randomUUID()});assert.equal(denied.status,403);
   assert.deepEqual(await db.user.findMany({orderBy:{id:'asc'}}),originalUsers);assert.deepEqual(await db.booking.findMany({where:{id:{in:originalBookings.map(row=>row.id)}},orderBy:{id:'asc'}}),originalBookings);assert.deepEqual(await db.transaction.findMany({where:{id:{in:originalLedger.map(row=>row.id)}},orderBy:{id:'asc'}}),originalLedger);assert.deepEqual(errors,[]);
   console.log(JSON.stringify({ok:true,checks:['Admin and FO require name and phone','API rejects missing and invalid phones before any booking/payment writes','local and international numbers retain formatting and leading zeroes','each rental in a batch retains its own contact snapshot','duplicate submission and changed-contact retry protection','saved phone and call link appear in booking details','member permission and existing records preserved','1440/390/320 contact form layouts'],artifacts}));
  }finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
