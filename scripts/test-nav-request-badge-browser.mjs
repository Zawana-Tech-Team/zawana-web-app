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
   const ids=[];for(let index=0;index<4;index++){const row=await db.booking.create({data:{code:`NAV-REQUEST-${index}`,userId:data.memberId,kind:'court',courtId:data.courts[3].id,title:'Rental',date:data.date,time:`${index+6}:00 AM — ${index+7}:00 AM`,location:'Arena',price:20000,status:'CONFIRMED',paymentStatus:'paid'}});ids.push(row.id);await db.transaction.create({data:{resourceType:'booking',resourceId:row.id,userId:data.memberId,date:data.date,customer:'Alex Tan',business:'Badminton',item:'Rental',amount:20000,discount:0,tax:0,finalAmount:20000,paymentMethod:'Cash',staff:'QA',status:'paid'}});}
   const headers={Authorization:`Bearer ${data.token}`,'Content-Type':'application/json'};const response=await fetch(`${api}/rescheduling/requests/batch`,{method:'POST',headers,body:JSON.stringify({bookingIds:ids,reason:'MAINTENANCE',requestKey:crypto.randomUUID()})});assert.equal(response.status,201,await response.text());
   const contexts=[],pages=[];
   for(const [role,token,path,href] of [['member',data.memberToken,'/bookings','/bookings'],['admin',data.token,'/admin/court-rentals','/admin/court-rentals'],['badminton_fo',data.foToken,'/badminton-fo/courts','/badminton-fo/courts']]){
    const account=await createNoticeContext(browser, {viewport:{width:1440,height:1000},reducedMotion:'reduce'});contexts.push(account);await account.addInitScript(token=>{localStorage.setItem('zawana_access_token',token);localStorage.setItem('zawana_language','en');},token);const p=await account.newPage();p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));await p.goto(ui+path);const prompt=p.getByRole('button',{name:'Not now',exact:true});if(await prompt.count())await prompt.click();
    const nav=p.locator(`a[href="${href}"]:visible`).filter({has:p.locator('.pending-action-counter')}).first();await nav.locator('.pending-action-counter').getByText('+4',{exact:true}).waitFor();if(role==='member')assert.match(await nav.innerText(),/Bookings & requests/);await p.screenshot({path:join(artifacts,`request-nav-${role}.png`)});pages.push({p,href,role});
   }
   const request=await db.bookingRescheduleRequest.findFirstOrThrow({where:{bookingId:ids[0]}});const handled=await fetch(`${api}/rescheduling/requests/${request.id}/respond`,{method:'POST',headers:{...headers,Authorization:`Bearer ${data.memberToken}`},body:JSON.stringify({action:'ADMIN_HANDLING'})});assert.equal(handled.status,200);
   await pages[0].p.locator('a[href="/bookings"]:visible .pending-action-counter').getByText('+3',{exact:true}).waitFor();
   await db.bookingRescheduleRequest.updateMany({where:{bookingId:{in:ids}},data:{status:'CANCELLED',activeKey:null}});
   for(const {p,href} of pages)await p.waitForFunction(href=>Array.from(document.querySelectorAll(`a[href="${href}"] .pending-action-counter`)).length===0,href,{timeout:25000});
   for(const account of contexts)await account.close();assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['renamed member navigation and independent +4 child request badges','Admin and FO navigation includes awaiting-customer requests','member response reduces count','automatic polling removes zero badges without reload'],artifacts}));
  }finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
