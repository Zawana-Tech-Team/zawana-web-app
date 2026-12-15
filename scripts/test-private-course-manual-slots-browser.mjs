import { createRegressionContext } from './browser-context.mjs';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';

const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const root = resolve(new URL('..', import.meta.url).pathname);
const temp = mkdtempSync(join(tmpdir(), 'zawana-private-browser-'));
const artifacts = process.env.PRIVATE_QA_ARTIFACT_DIR || join(temp, 'artifacts');
mkdirSync(artifacts, { recursive: true });
const freePort = async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
};
const apiPort = await freePort(), uiPort = await freePort();
const ui = `http://127.0.0.1:${uiPort}`, api = `http://127.0.0.1:${apiPort}/api`;
const fixture = join(temp, 'fixture.json'), database = join(temp, 'qa.db');
writeFileSync(database, '');
const env = { ...process.env, DATABASE_URL: `file:${database}`, NODE_ENV: 'test', AUTH_MODE: 'database', JWT_SECRET: 'content-qa-session-key-more-than-thirty-two-characters', PORT: String(apiPort), CLIENT_URL: ui, PUBLIC_API_URL: `http://127.0.0.1:${apiPort}`, VITE_API_URL: api, VITE_AUTH_MODE: 'database', PRIVATE_QA_FIXTURE_PATH: fixture };
const children = [], errors = [], uploadedFiles = [];
let logs = '', browser;
const start = (bin, args, cwd) => {
  const child = spawn(bin, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', data => logs += data); child.stderr.on('data', data => logs += data);
  children.push(child);
};
const ready = async url => {
  for (let i = 0; i < 120; i++) {
    if (children.some(child => child.exitCode !== null)) throw new Error(logs);
    if (await fetch(url).then(response => response.ok).catch(() => false)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not become ready: ${logs}`);
};
try {
  execFileSync(join(root, 'backend/node_modules/.bin/prisma'), ['migrate', 'deploy'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  execFileSync(join(root, 'backend/node_modules/.bin/tsx'), ['tests/private-course-browser-fixture.ts'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  start(join(root, 'backend/node_modules/.bin/tsx'), ['src/server.ts'], join(root, 'backend'));
  start(join(root, 'node_modules/.bin/vite'), ['--host', '127.0.0.1', '--port', String(uiPort), '--strictPort'], root);
  await Promise.all([ready(`${api}/health`), ready(ui)]);
  const request = async (path, { token, body, method = 'GET' } = {}) => fetch(`${api}${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {})
  });
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch({ headless: true, ...(existsSync(chrome) ? { executablePath: chrome } : {}) });
  const context = await createRegressionContext(browser, { viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
  await context.addInitScript(token => localStorage.setItem('zawana_access_token', token), data.token);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const availabilityRequests = [];
  page.on('request', request => { if (request.url().includes('/bookings/availability?date=')) availabilityRequests.push(request.url()) });
  const {PrismaClient}=createRequire(new URL('../backend/package.json',import.meta.url))('@prisma/client');
  const db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
  try {
    await db.privateCourse.update({where:{id:data.course.id},data:{duration:120}});
    const member=await db.user.findUniqueOrThrow({where:{email:'member@court.test'}});
    await db.booking.create({data:{code:'MANUAL-SLOT-CONFLICT',userId:member.id,kind:'court',courtId:data.courts[4].id,title:'Occupied hour',date:data.dates[0],time:'2:00 PM — 3:00 PM',location:'Court 5',price:100,status:'CONFIRMED'}});
    const dateLabel=value=>new Date(`${value}T12:00:00`).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
    const choose=async(date=data.dates[0])=>{await page.goto(`${ui}/private-course`);await page.getByRole('button',{name:`Select coach ${data.coach.name}`,exact:true}).click();await page.getByRole('button',{name:`Select ${data.course.title}`,exact:true}).click();await page.getByRole('button',{name:'Choose a date',exact:true}).click();await page.getByRole('button',{name:dateLabel(date),exact:true}).click();await page.getByRole('button',{name:'Choose a court',exact:true}).click();await page.getByRole('region',{name:'6th floor',exact:true}).getByRole('button',{name:/Court 5/}).click();};
    await choose();
    const review=page.getByRole('button',{name:'Review request',exact:false});
    const cell=(time,status='Available')=>page.getByRole('button',{name:`Court 5, ${time}, ${status}`,exact:true});
    assert.equal(await page.getByRole('button',{pressed:true}).filter({hasText:'PM —'}).count(),0);
    await cell('1:00 PM — 2:00 PM').click();
    assert.equal(await page.getByRole('group',{name:'Court 5',exact:true}).getByRole('button',{pressed:true}).count(),1);assert.equal(await review.isDisabled(),true);
    assert.equal(await cell('2:00 PM — 3:00 PM','Court unavailable').isDisabled(),true);
    assert.equal(await cell('3:00 PM — 4:00 PM','Choose an adjoining slot').isDisabled(),true);
    await page.screenshot({path:join(artifacts,'manual-slots-blocked-next-hour.png'),fullPage:true});
    await page.getByRole('button',{name:'Clear selected slots',exact:true}).click();
    await cell('8:00 AM — 9:00 AM').click();assert.equal(await review.isDisabled(),true);
    await cell('9:00 AM — 10:00 AM').click();assert.equal(await review.isEnabled(),true);
    await cell('9:00 AM — 10:00 AM','Selected').click();assert.equal(await review.isDisabled(),true);
    await cell('9:00 AM — 10:00 AM').click();
    await page.setViewportSize({width:390,height:900});await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await cell('8:00 AM — 9:00 AM','Selected').scrollIntoViewIfNeeded();await page.screenshot({path:join(artifacts,'manual-slots-mobile-complete.png'),fullPage:false});
    await review.click();const dialog=page.getByRole('dialog',{name:'Review private course',exact:true});await dialog.getByText('8:00 AM — 10:00 AM',{exact:true}).waitFor();
    const [response]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/member/private-courses')&&r.request().method()==='POST'),dialog.getByRole('button',{name:'Request private course',exact:true}).click()]);assert.equal(response.status(),201);assert.equal(await db.booking.count({where:{kind:'private_course'}}),1);
    await db.privateCourse.update({where:{id:data.course.id},data:{duration:90}});
    await choose(data.dates[1]);await cell('6:00 AM — 7:00 AM').click();assert.equal(await review.isDisabled(),true);await cell('7:00 AM — 7:30 AM').click();assert.equal(await review.isEnabled(),true);assert.equal(await page.getByRole('group',{name:'Court 5',exact:true}).getByRole('button',{pressed:true}).count(),2);
    await db.privateCourse.update({where:{id:data.course.id},data:{duration:120}});
    const staff=await createRegressionContext(browser,{viewport:{width:1440,height:1000},reducedMotion:'reduce'});await staff.addInitScript(token=>localStorage.setItem('zawana_access_token',token),data.staffToken);const desk=await staff.newPage();desk.on('pageerror',error=>errors.push(error.message));
    await desk.goto(`${ui}/badminton-fo/courts`);await desk.getByLabel('Operating day',{exact:true}).fill(data.dates[1]);await desk.getByRole('button',{name:`Court 5, ${data.dates[1]}, 12:00 PM — 1:00 PM, Available`,exact:true}).click();await desk.getByRole('button',{name:'Actions (1 Sessions Selected)',exact:true}).click();await desk.getByRole('menuitem',{name:'Private Course',exact:true}).click();const order=desk.getByRole('dialog',{name:'Desk private course',exact:true});await order.locator('select').nth(0).selectOption(data.coach.id,{force:true});await order.locator('select').nth(1).selectOption(data.course.id,{force:true});
    await order.getByRole('button',{name:'Session slots, 12:00 PM — 1:00 PM, Available',exact:true}).click();assert.equal(await order.getByRole('combobox',{name:/Member name/}).count(),0);await order.getByRole('button',{name:'Session slots, 1:00 PM — 2:00 PM, Available',exact:true}).click();await order.getByRole('combobox',{name:/Member name/}).fill('Court QA');await order.getByRole('option',{name:/Court QA Member/}).click();await order.getByRole('button',{name:'Cash',exact:true}).click();await order.getByLabel('I received the full amount in cash.',{exact:true}).check();const created=desk.waitForResponse(r=>r.url().endsWith('/staff/court-desk/private-courses')&&r.request().method()==='POST');await order.getByRole('button',{name:'Record & request coach',exact:true}).click();const result=await created;assert.equal(result.status(),201,await result.text());assert.equal((await result.json()).time,'12:00 PM — 2:00 PM');await staff.close();
    assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['manual two-hour selection starts empty','first free hour selectable when following hour blocked','disconnected slots disabled','review only after exact duration; removing slot disables it','90-minute partial final slot','one booking per complete session','mobile layout','FO court desk requires full manual selection before payment'],artifacts}));
  }finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());uploadedFiles.forEach(file=>{try{rmSync(file,{force:true});}catch{}});}
