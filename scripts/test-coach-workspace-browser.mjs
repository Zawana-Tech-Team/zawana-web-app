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
let logs = '', browser, activePage;
const customerResponses = [];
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
  execFileSync(join(root, 'backend/node_modules/.bin/tsx'), ['tests/coach-workspace-browser-fixture.ts'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  start(join(root, 'backend/node_modules/.bin/tsx'), ['src/server.ts'], join(root, 'backend'));
  start(join(root, 'node_modules/.bin/vite'), ['--host', '127.0.0.1', '--port', String(uiPort), '--strictPort'], root);
  await Promise.all([ready(`${api}/health`), ready(ui)]);
  const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser=await chromium.launch({headless:true,...(existsSync(chrome)?{channel:'chrome'}:{})});
  const context=await createRegressionContext(browser,{viewport:{width:390,height:844},reducedMotion:'reduce'});
  await context.addInitScript(token=>localStorage.setItem('zawana_access_token',token),data.coachToken);
  const page=await context.newPage();activePage=page;page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{const url=new URL(response.url());if(url.pathname==='/api/coach/customers')customerResponses.push({query:url.search,status:response.status()});});
  const dashboardRequest=page.waitForResponse(response=>response.url().includes('/api/coach/calendar?')&&response.request().method()==='GET');
  await page.goto(`${ui}/coach`);
  const dashboardResponse=await dashboardRequest, dashboardData=await dashboardResponse.json();
  const summary=page.getByRole('region',{name:'Coaching summary',exact:true});
  await summary.locator('.portal-summary-card').first().getByText(/^\d+ sessions$/).waitFor();
  assert.equal(await summary.locator('.portal-summary-card').count(),4);
  assert.equal(await page.locator('.coach-workspace-requests').count(),0);
  assert.equal(await page.locator('.coach-workspace-today').count(),0);
  assert.equal(await page.getByRole('link',{name:'Review requests',exact:true}).count(),1);
  const weekStart=new URL(dashboardResponse.url()).searchParams.get('start');
  const weekEndDate=new Date(`${weekStart}T12:00:00Z`);weekEndDate.setUTCDate(weekEndDate.getUTCDate()+6);const weekEnd=weekEndDate.toISOString().slice(0,10);
  const confirmed=dashboardData.bookings.filter(row=>row.date>=weekStart&&row.date<=weekEnd&&row.status==='CONFIRMED').length;
  await summary.locator('.portal-summary-card').filter({hasText:'Confirmed this week'}).getByText(`${confirmed} sessions`,{exact:true}).waitFor();
  const todayDate=new Date(`${data.dates[0]}T12:00:00Z`);todayDate.setUTCDate(todayDate.getUTCDate()-1);const expectedToday=todayDate.toISOString().slice(0,10);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:join(artifacts,`coach-dashboard-${width}.png`),fullPage:true});
    await summary.getByRole('link',{name:"View today's schedule",exact:true}).click();
    await page.waitForURL('**/coach/schedule?view=day&date=today');
    assert.equal(await page.getByRole('button',{name:'Day view',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByLabel('Calendar date',{exact:true}).inputValue(),expectedToday);
    await page.getByRole('button',{name:'Week view',exact:true}).click();await page.getByLabel('Calendar date',{exact:true}).fill(data.dates[0]);
    await page.goto(`${ui}/coach`);await summary.locator('.portal-summary-card').first().getByText(/^\d+ sessions$/).waitFor();
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(`${ui}/coach/schedule`);await page.getByRole('button',{name:'Today',exact:true}).click();
  await page.getByLabel('Calendar date',{exact:true}).fill(data.dates[0]);
  const frame=page.getByRole('region',{name:'Calendar workspace',exact:true});
  await frame.getByRole('link').filter({hasText:'Contact Customer'}).first().waitFor();
  for(const width of [320,390,600,768,1440]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`No document overflow at ${width}`);
    assert.equal(await page.locator('.coach-calendar-status-guide').count(),0);
    const controlHeight=await page.locator('.coach-calendar-controls').evaluate(element=>element.getBoundingClientRect().height);
    assert.ok(controlHeight <= (width<=600?160:120),`Calendar controls stay compact at ${width}: ${controlHeight}px`);
    assert.ok((await page.getByRole('button',{name:'Block unavailable time',exact:true}).boundingBox()).height<=36,'Block-time action is compact');
    if(width<=600){assert.equal(await page.locator('.portal-summary-card').count(),0);await page.getByLabel('Calendar activity',{exact:true}).selectOption('blocked');await frame.getByRole('heading',{name:'No activities scheduled',exact:true}).waitFor();await page.getByLabel('Calendar activity',{exact:true}).selectOption('all');}
    await page.screenshot({path:join(artifacts,`coach-calendar-${width}.png`),fullPage:true});
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Week view',exact:true}).click();
  const weekDays=page.getByRole('group',{name:'Choose a day in this week',exact:true});
  await weekDays.waitFor();assert.equal(await weekDays.getByRole('button').count(),7);
  for(const width of [320,390,600]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.locator('.coach-day-column:visible').count(),1);
    assert.equal(await page.locator('.coach-day-column:visible .coach-slot').first().evaluate(element=>element.getBoundingClientRect().height),40);
    assert.equal(await page.locator('.coach-hour').first().evaluate(element=>element.getBoundingClientRect().height),40);
    const placement=await page.locator('.coach-day-column:visible .coach-timetable-event[data-tone="booked"]').first().evaluate(element=>({offset:element.getBoundingClientRect().top-element.parentElement.getBoundingClientRect().top,height:element.getBoundingClientRect().height}));
    assert.ok(Math.abs(placement.offset-120)<2,'09:00 event stays aligned with the shorter mobile hours');
    assert.ok(Math.abs(placement.height-57)<2,'90-minute event retains proportional duration');
    assert.ok(await page.locator('.coach-week-inner').evaluate(element=>element.scrollWidth<=element.clientWidth),'Mobile week must not need horizontal scrolling');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('.coach-week-scroll').evaluate(element=>{element.scrollTop=192});
    await page.locator('.coach-day-column:visible .coach-timetable-event[data-tone="booked"]').first().getByRole('link').click({trial:true});
    await page.screenshot({path:join(artifacts,`coach-week-${width}.png`),fullPage:true});
  }
  const selectedDayIndex=await weekDays.getByRole('button').evaluateAll(buttons=>buttons.findIndex(button=>button.getAttribute('aria-pressed')==='true'));
  const earlySlot=`${data.dates[0]}, 06:00–07:00, available`;
  await page.getByRole('button',{name:earlySlot,exact:true}).click();
  await weekDays.locator('button[aria-pressed="false"]').first().click();
  assert.equal(await page.getByRole('button',{name:'Week view',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.coach-day-column:visible').count(),1);
  await page.getByText('1 slots selected',{exact:true}).waitFor();
  await weekDays.getByRole('button').nth(selectedDayIndex).click();
  assert.equal(await page.getByRole('button',{name:earlySlot,exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:`${data.dates[0]}, 07:00–08:00, available`,exact:true}).click();
  await page.getByText('2 slots selected',{exact:true}).waitFor();await page.locator('.coach-selection').getByRole('button',{name:'Clear',exact:true}).click();
  await page.setViewportSize({width:1440,height:900});await page.waitForFunction(()=>document.querySelector('.coach-slot')?.getBoundingClientRect().height===40);assert.equal(await page.locator('.coach-day-column:visible').count(),7);assert.equal(await page.locator('.coach-slot').first().evaluate(element=>element.getBoundingClientRect().height),40);assert.equal(await page.locator('.coach-hour').first().evaluate(element=>element.getBoundingClientRect().height),40);await page.locator('.coach-day-column:visible .coach-timetable-event[data-tone="booked"]').first().getByRole('link').click({trial:true});await page.screenshot({path:join(artifacts,'coach-week-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.goto(`${ui}/coach/clients`);const customers=page.getByRole('region',{name:'Your customers',exact:true});
  await customers.getByRole('link',{name:'Contact Customer',exact:true}).waitFor();await customers.getByLabel('Actions for Contact Customer',{exact:true}).click();
  assert.equal(await customers.getByRole('link',{name:'Call Contact Customer',exact:true}).getAttribute('href'),'tel:+959123456789');
  assert.equal(await customers.getByRole('link',{name:'Email Contact Customer',exact:true}).getAttribute('href'),'mailto:member%40court.test');
  const [secondPage]=await Promise.all([
    page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==='/api/coach/customers'&&url.searchParams.get('q')===''&&url.searchParams.get('page')==='2';}),
    page.getByRole('navigation',{name:'Customer pages',exact:true}).getByRole('button',{name:'Next',exact:true}).click(),
  ]);
  assert.equal(secondPage.status(),200);await customers.locator('xpath=self::*[@aria-busy="false"]').waitFor();await page.getByText('21–25 of 25 customers',{exact:true}).waitFor();assert.equal(await customers.getByRole('link',{name:'Contact Customer',exact:true}).count(),0);
  const search=page.getByRole('textbox',{name:'Search customers',exact:true});
  const [searched]=await Promise.all([
    page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==='/api/coach/customers'&&url.searchParams.get('q')==='CONTACT'&&url.searchParams.get('page')==='1';}),
    search.fill('CONTACT'),
  ]);
  assert.equal(await search.inputValue(),'CONTACT','Search input retains the entered value');
  assert.equal(searched.status(),200,'Searching from page two requests the first matching page');
  const matches=await searched.json();assert.equal(matches.pagination.total,1);assert.equal(matches.data[0].name,'Contact Customer');
  await customers.getByRole('link',{name:'Contact Customer',exact:true}).waitFor();
  await page.getByRole('navigation',{name:'Customer pages',exact:true}).getByText('1–1 of 1 customers',{exact:true}).waitFor();
  const [refreshed]=await Promise.all([page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==='/api/coach/customers'&&url.searchParams.get('q')==='CONTACT';}),page.evaluate(()=>window.dispatchEvent(new Event('zawana-bookings-changed')))]);assert.equal(refreshed.status(),200);assert.equal(await search.inputValue(),'CONTACT');await customers.getByRole('link',{name:'Contact Customer',exact:true}).waitFor();
  assert.equal(await customers.getByText('Other coach private appointment',{exact:true}).count(),0);
  await search.fill('Walk-in');await customers.getByRole('link',{name:'Walk-in Customer',exact:true}).waitFor();await customers.getByLabel('Actions for Walk-in Customer',{exact:true}).click();assert.equal(await customers.getByRole('link',{name:/Call|Email/}).count(),0);await customers.getByText('No phone available',{exact:true}).waitFor();
  await page.route('**/api/coach/customers?*',route=>route.fulfill({status:503,json:{message:'Fixture outage'}}));await search.fill('Contact');await customers.getByRole('button',{name:'Retry customers',exact:true}).waitFor();await page.unroute('**/api/coach/customers?*');await customers.getByRole('button',{name:'Retry customers',exact:true}).click();await customers.getByRole('link',{name:'Contact Customer',exact:true}).waitFor();
  await page.screenshot({path:join(artifacts,'coach-customers-mobile.png'),fullPage:true});
  await customers.getByRole('link',{name:'Contact Customer',exact:true}).click();
  await page.getByRole('heading',{name:'Contact Customer',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Active private courses',exact:true}).waitFor();
  assert.equal(await page.locator('.customer-course-card').count(),2);
  assert.equal(await page.locator('dl[aria-label="Customer session overview"] .portal-summary-card').count(),4);
  await page.getByRole('button',{name:'Attendance',exact:true}).click();await page.getByRole('heading',{name:'No attendance recorded',exact:true}).waitFor();
  await page.getByRole('button',{name:'Training notes',exact:true}).click();await page.getByRole('heading',{name:'No training records yet',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sessions',exact:true}).click();
  await page.getByRole('heading',{name:'Session history & upcoming sessions',exact:true}).waitFor();
  assert.equal(await page.getByText('Other coach private appointment',{exact:true}).count(),0);
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.goto(`${ui}/coach/clients/nonexistent`);await page.getByRole('alert').filter({hasText:'Customer record is unavailable'}).waitFor();

  await page.goto(`${ui}/coach/finance`);const revenue=page.getByRole('region',{name:'Private-course package revenue',exact:true});
  await revenue.locator('.coach-finance-total').first().getByText('130,000 MMK',{exact:true}).waitFor();
  await revenue.getByText('Revenue by package · 2',{exact:true}).click();
  assert.equal(await revenue.locator('.coach-finance-package').count(),2);assert.equal(await revenue.getByText('99,000 MMK',{exact:true}).count(),0);
  await page.getByLabel('Revenue from date',{exact:true}).fill(data.dates[1]);await revenue.getByRole('heading',{name:'No private-course revenue yet',exact:true}).waitFor();await revenue.getByRole('button',{name:'All dates',exact:true}).click();await revenue.locator('.coach-finance-total').first().getByText('130,000 MMK',{exact:true}).waitFor();
  assert.equal(await revenue.locator('.coach-finance-transaction').count(),10);
  await revenue.getByLabel('Search payment records',{exact:true}).fill('Contact');
  await revenue.getByLabel('Payment status',{exact:true}).selectOption('paid');
  assert.equal(await revenue.locator('.coach-finance-transaction').count(),3);
  await revenue.getByLabel('Payment method',{exact:true}).selectOption('SIMULATED');
  assert.equal(await revenue.locator('.coach-finance-transaction').count(),1);
  await revenue.locator('.coach-finance-transaction').getByText('paid · Simulated',{exact:true}).waitFor();
  await revenue.getByLabel('Payment method',{exact:true}).selectOption('');await revenue.getByLabel('Payment status',{exact:true}).selectOption('');await revenue.getByLabel('Search payment records',{exact:true}).fill('');
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:join(artifacts,`coach-finance-${width}.png`),fullPage:true});}
  await page.goto(`${ui}/coach/course-finance`);await page.waitForURL('**/coach/finance');await revenue.locator('.coach-finance-total').first().getByText('130,000 MMK',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['single compact mobile calendar frame and retained activity filters','mobile week uses one full-width day with seven-day navigation, retained slot selections and no sideways scroll; desktop keeps seven columns','coach-only customer contacts, case-insensitive search, pagination and retry','no invented walk-in contact links or other-coach session disclosure','paid package revenue, full refunds, pending and simulated exclusions','session date filters, legacy finance link and responsive layouts'],artifacts}));
} catch(error){
  console.error(error);console.error({customerResponses:customerResponses.slice(-12)});
  if(activePage&&!activePage.isClosed()){
    await activePage.screenshot({path:join(artifacts,'coach-workspace-failure.png'),fullPage:true}).catch(()=>{});
    console.error((await activePage.locator('body').innerText().catch(()=>'' )).slice(-5000));
  }
  console.error(logs.slice(-4000));process.exitCode=1;
}
finally{await browser?.close();children.forEach(child=>child.kill('SIGTERM'));}
