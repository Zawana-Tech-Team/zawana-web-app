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
  const context = await createRegressionContext(browser, { viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ token, origin }) => { if (location.origin === origin) { localStorage.setItem('zawana_access_token', token); localStorage.setItem('zawana_language', 'en'); } }, { token: data.foToken, origin: ui });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));

  const { PrismaClient } = createRequire(new URL('../backend/package.json', import.meta.url))('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    const social = await db.badmintonPackageCategory.findUniqueOrThrow({where:{code:'SOCIAL'}});
    const pkg = await db.badmintonPackage.create({data:{title:'Family social',description:'Family training',price:100000,sessions:10,validity:1,validityUnit:'MONTHS',categoryId:social.id}});
    const member = await createRegressionContext(browser,{viewport:{width:390,height:900},reducedMotion:'reduce'});
    await member.addInitScript(token=>localStorage.setItem('zawana_access_token',token),data.memberToken);
    const customer = await member.newPage();customer.on('pageerror',e=>errors.push(e.message));
    const legacy = await db.badmintonPackagePurchase.create({data:{code:'LEGACY-PENDING-BROWSER',userId:data.memberId,packageId:pkg.id,packageName:pkg.title,price:pkg.price,paymentMethod:'Manual (simulated)',status:'PENDING'}});
    await customer.goto(`${ui}/membership`);
    await customer.getByRole('button',{name:'Confirm simulated payment',exact:true}).click();await customer.getByText('Existing package purchase activated.',{exact:true}).waitFor();assert.equal(await db.badmintonEnrollment.count({where:{purchaseId:legacy.id}}),1);
    assert.equal(await customer.getByRole('button',{name:'Purchase packages',exact:true}).count(),0);await customer.getByRole('button',{name:'Package Store',exact:true}).click();await customer.getByRole('button',{name:'Choose Family social',exact:true}).click();
    let dialog=customer.getByRole('dialog',{name:'Purchase packages',exact:true});
    assert.equal(await dialog.getByRole('combobox',{name:/^Package(?: |$)/}).count(),0,'A chosen package cannot be selected again');
    assert.equal(await dialog.getByRole('button',{name:/^Add (another )?package for /}).count(),0);
    await dialog.getByRole('button',{name:'Review order',exact:true}).click({trial:true});
    await customer.screenshot({path:join(artifacts,'beneficiary-single-attendee.png'),fullPage:false});
    await dialog.getByRole('button',{name:'Review order',exact:true}).click();await dialog.getByText('100,000 MMK',{exact:true}).waitFor();await customer.screenshot({path:join(artifacts,'beneficiary-single-review.png'),fullPage:false});await dialog.getByRole('button',{name:'Back',exact:true}).click();
    await dialog.getByRole('button',{name:'Add another person',exact:true}).click();
    await dialog.getByRole('combobox',{name:'Attendee 2',exact:true}).selectOption('new');
    await dialog.getByRole('textbox',{name:'Full name 2',exact:true}).fill('Family Bee');await dialog.getByRole('combobox',{name:'Relationship 2',exact:true}).selectOption('Daughter');
    await dialog.getByRole('button',{name:'Add another person',exact:true}).click();
    await dialog.getByRole('combobox',{name:'Attendee 3',exact:true}).selectOption('new');
    await dialog.getByRole('textbox',{name:'Full name 3',exact:true}).fill('Family Cee');await dialog.getByRole('combobox',{name:'Relationship 3',exact:true}).selectOption('Son');
    await dialog.getByRole('spinbutton',{name:'Package quantity 3',exact:true}).fill('2');
    await dialog.getByRole('button',{name:'Review order',exact:true}).click();
    await dialog.getByRole('heading',{name:'Review & pay',exact:true}).waitFor();
    await dialog.getByText('400,000 MMK',{exact:true}).waitFor();
    assert.equal(await dialog.getByRole('combobox').count(),0,'Member review contains no repeated selectors');
    await dialog.getByRole('button',{name:'Back',exact:true}).click();
    await dialog.getByRole('region',{name:'Attendee 2',exact:true}).getByRole('button',{name:'Edit name',exact:true}).click();
    await dialog.getByRole('textbox',{name:'Full name 2',exact:true}).fill('Family Bee Updated');
    await dialog.getByRole('spinbutton',{name:'Package quantity 3',exact:true}).fill('1');
    await dialog.getByRole('button',{name:'Add another person',exact:true}).click();
    await dialog.getByRole('button',{name:'Remove attendee 4',exact:true}).click();
    for(const width of [320,390,768,1440]){await customer.setViewportSize({width,height:900});assert.ok(await customer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await customer.screenshot({path:join(artifacts,`beneficiary-cart-${width}.png`),fullPage:true});}
    await dialog.getByRole('button',{name:'Review order',exact:true}).click();
    await dialog.getByText('300,000 MMK',{exact:true}).waitFor();
    for(const width of [320,390,768,1440]){await customer.setViewportSize({width,height:900});assert.ok(await customer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await customer.screenshot({path:join(artifacts,`beneficiary-review-${width}.png`),fullPage:true});}
    const [paid]=await Promise.all([
      customer.waitForResponse(r=>r.url().endsWith('/badminton/beneficiaries/checkout')&&r.request().method()==='POST'),
      dialog.getByRole('button',{name:'Confirm simulated payment',exact:true}).click(),
    ]);
    assert.equal(paid.status(),201,await paid.text());const order=await paid.json();
    await dialog.waitFor({state:'hidden'});await customer.getByText('Packages activated. Each beneficiary has their own session balance.',{exact:true}).waitFor();
    assert.equal(order.purchases.length,3);assert.equal(await db.transaction.count({where:{resourceId:order.id}}),1);
    const bee=await db.badmintonBeneficiary.findFirstOrThrow({where:{name:'Family Bee Updated'}}),cee=await db.badmintonBeneficiary.findFirstOrThrow({where:{name:'Family Cee'}});
    const beePackage=order.purchases.find(row=>row.beneficiaryId===bee.id).enrollment;
    await customer.goto(`${ui}/membership/people/${data.memberId}`);await customer.getByRole('link',{name:'Scan QR to check in · Social',exact:true}).first().waitFor();assert.equal(await customer.getByRole('link',{name:'Scan QR to check in · Social',exact:true}).first().getAttribute('href'),'/check-in?beneficiary=');await customer.goto(`${ui}/membership`);
    await customer.locator('.membership-active-card').filter({hasText:'Family Bee Updated'}).getByRole('link',{name:'Package & attendance history',exact:true}).click();
    await customer.getByRole('heading',{name:'Family Bee Updated',exact:true}).waitFor();
    await customer.getByRole('link',{name:'Scan QR to check in · Social',exact:true}).first().click();
    await customer.getByRole('option',{name:'Family Bee Updated',exact:true}).waitFor({state:'attached'});assert.equal(await customer.getByLabel('Who is attending?',{exact:true}).inputValue(),bee.id);
    const headers={Authorization:`Bearer ${data.token}`};const qr=await context.request.post(`${api}/check-in/qr`,{headers,data:{categoryCode:'SOCIAL',slot:1}});assert.equal(qr.status(),201);const qrData=await qr.json();
    await customer.goto(`${ui}/check-in?beneficiary=${bee.id}#${qrData.token}`);
    await customer.getByRole('button',{name:'Confirm check-in',exact:true}).click();await customer.getByText('One session used · 9 remaining.',{exact:true}).waitFor();
    assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({where:{id:beePackage.id}})).sessionsRemaining,9);

    const dashboard=await member.request.get(`${api}/member/dashboard`,{headers:{Authorization:`Bearer ${data.memberToken}`}});assert.equal(dashboard.status(),200);const dashboardData=await dashboard.json();assert.equal(dashboardData.enrollment.beneficiaryId,null);assert.equal(dashboardData.checkIns.length,0);assert.ok(dashboardData.enrollments.some(row=>row.beneficiaryId===bee.id));
    const ownVisit=await member.request.post(`${api}/check-in/scan`,{headers:{Authorization:`Bearer ${data.memberToken}`},data:{token:qrData.token}});assert.equal(ownVisit.status(),201);await customer.goto(`${ui}/attendance`);await customer.locator('.member-attendance-visit').filter({hasText:'Family Bee Updated'}).getByRole('heading',{name:'Family Bee Updated',exact:true}).waitFor();await customer.locator('.member-attendance-visit').filter({hasText:'Family Bee Updated'}).getByText('Family social',{exact:true}).waitFor();await customer.locator('.member-attendance-visit').filter({hasText:'Alex Tan'}).getByRole('heading',{name:'Alex Tan',exact:true}).waitFor();
    const ceePackage=order.purchases.find(row=>row.beneficiaryId===cee.id).enrollment;assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({where:{id:ceePackage.id}})).sessionsRemaining,10);
    await page.goto(`${ui}/badminton-fo/check-in?tab=manual`);await page.getByLabel('Search customers',{exact:true}).fill('Family Bee Updated');
    await page.getByRole('link',{name:'Family Bee Updated',exact:true}).click();await page.getByRole('heading',{name:'Attendance history',exact:true}).waitFor();await page.getByText('session attended',{exact:true}).waitFor();
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:join(artifacts,`beneficiary-details-${width}.png`),fullPage:true});}
    await page.goto(`${ui}/badminton-fo/packages`);await page.getByRole('button',{name:'Select Alex Tan',exact:true}).click();await page.getByRole('button',{name:'Select Family social',exact:true}).click();await page.getByRole('button',{name:'Multiple people or packages',exact:true}).click();
    dialog=page.getByRole('dialog',{name:'Purchase packages',exact:true});assert.equal(await dialog.getByRole('combobox',{name:/^Package(?: |$)/}).count(),0);assert.equal(await dialog.getByRole('combobox',{name:'Purchasing account',exact:true}).count(),0);
    const ledgerBeforePreview=await db.transaction.count();await dialog.getByRole('button',{name:'Review order',exact:true}).click();await dialog.getByRole('heading',{name:'Review & pay',exact:true}).waitFor();await dialog.getByRole('button',{name:'Back',exact:true}).click();assert.equal(await dialog.getByRole('combobox',{name:'Attendee 1',exact:true}).inputValue(),'');await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(await db.transaction.count(),ledgerBeforePreview);
    await page.goto(`${ui}/badminton-fo/packages`);await page.getByRole('button',{name:'Multiple people or packages',exact:true}).click();
    dialog=page.getByRole('dialog',{name:'Purchase packages',exact:true});await dialog.getByLabel('Purchasing account',{exact:true}).selectOption(data.memberId);await dialog.getByLabel('Package 1',{exact:true}).selectOption(pkg.id);await dialog.getByRole('combobox',{name:'Attendee 1',exact:true}).selectOption(cee.id);
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:join(artifacts,`fo-package-attendees-${width}.png`),fullPage:false});}
    await dialog.getByRole('button',{name:'Review order',exact:true}).click();await dialog.getByLabel('Payment method',{exact:true}).selectOption('Online Payment');
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:join(artifacts,`fo-package-review-${width}.png`),fullPage:false});}
    await dialog.getByLabel('Employee name',{exact:false}).fill('Desk Employee');await dialog.getByLabel('Transaction ID',{exact:false}).fill('BROWSER-BENEFICIARY-RECEIPT');await dialog.getByRole('button',{name:'Confirm payment & activate',exact:true}).click();await dialog.waitFor({state:'hidden'});
    assert.equal(await db.badmintonEnrollment.count({where:{beneficiaryId:cee.id}}),2);
    await page.goto(`${ui}/badminton-fo/customers/${cee.id}`);await page.getByRole('button',{name:'Renew package',exact:true}).first().click();const renewal=page.getByRole('region',{name:'Renew package for Family Cee',exact:true});await renewal.locator('select[aria-label="Package"]').selectOption(pkg.id,{force:true});await renewal.getByText('Current expiration',{exact:true}).waitFor();await renewal.getByText('10 new + 10 carried = 20 sessions',{exact:true}).waitFor();await renewal.getByRole('button',{name:'Confirm payment & renew',exact:true}).click();await renewal.waitFor({state:'hidden'});assert.equal(await db.badmintonEnrollment.count({where:{beneficiaryId:cee.id}}),3);await customer.goto(`${ui}/membership`);
    const saved = customer.getByRole('region', {name:'Saved attendees',exact:true});
    await saved.getByText('2/5 Attendees',{exact:true}).waitFor();
    for (const [name,relationship] of [['Family Mother','Mother'],['Family Father','Father'],['Family Sister','Sister']]) {
      await saved.getByRole('button',{name:'Add attendee',exact:true}).click();
      const form = customer.getByRole('dialog',{name:'Add attendee',exact:true});
      await form.getByLabel('Full name',{exact:true}).fill(name);await form.getByLabel('Relationship',{exact:true}).selectOption(relationship);
      await form.getByRole('button',{name:'Save attendee',exact:true}).click();await form.waitFor({state:'hidden'});
    }
    await saved.getByText('5/5 Attendees',{exact:true}).waitFor();assert.equal(await saved.getByRole('button',{name:'Add attendee',exact:true}).isDisabled(),true);
    await saved.getByRole('link',{name:'Family Mother Mother',exact:true}).click();await customer.getByRole('heading',{name:'No active packages',exact:true}).waitFor();await customer.getByRole('button',{name:'Purchase a package',exact:true}).click();
    dialog=customer.getByRole('dialog',{name:'Purchase packages',exact:true});const mother=await db.badmintonBeneficiary.findFirstOrThrow({where:{name:'Family Mother'}});
    assert.equal(await dialog.getByRole('combobox',{name:'Attendee 1',exact:true}).inputValue(),mother.id);assert.equal(await dialog.getByRole('option',{name:'Add New Attendee',exact:true}).count(),0);
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await customer.goto(`${ui}/membership`);
    await saved.getByRole('button',{name:'Edit Family Mother',exact:true}).click();let edit=customer.getByRole('dialog',{name:'Edit attendee',exact:true});await edit.getByLabel('Full name',{exact:true}).fill('Family Mum');await edit.getByRole('button',{name:'Save attendee',exact:true}).click();await edit.waitFor({state:'hidden'});
    for(const dark of [false,true]){await customer.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);for(const width of [320,390,768,1440]){await customer.setViewportSize({width,height:900});assert.ok(await customer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await customer.screenshot({path:join(artifacts,`saved-attendees-${dark?'dark':'light'}-${width}.png`),fullPage:true});}}
    await saved.getByRole('button',{name:'Remove Family Mum',exact:true}).click();edit=customer.getByRole('dialog',{name:'Remove saved attendee?',exact:true});await edit.getByRole('button',{name:'Remove attendee',exact:true}).click();await edit.waitFor({state:'hidden'});await saved.getByText('4/5 Attendees',{exact:true}).waitFor();assert.ok((await db.badmintonBeneficiary.findUniqueOrThrow({where:{id:mother.id}})).removedAt);
    await saved.getByRole('button',{name:'Edit Family Bee Updated',exact:true}).click();edit=customer.getByRole('dialog',{name:'Edit attendee',exact:true});await edit.getByLabel('Full name',{exact:true}).fill('Family Bee Renamed');await edit.getByRole('button',{name:'Save attendee',exact:true}).click();await edit.waitFor({state:'hidden'});
    await customer.locator('.membership-active-card').filter({hasText:'Family Bee Renamed'}).getByRole('link',{name:'Package & attendance history',exact:true}).waitFor();assert.equal((await db.badmintonEnrollment.findUniqueOrThrow({where:{id:beePackage.id}})).studentName,'Family Bee Updated');
    assert.deepEqual(errors,[]);await member.close();console.log(JSON.stringify({ok:true,checks:['self and two beneficiaries in one transaction','two steps with fixed package, inline names, quantities and Back','attendee QR selection and independent balances','FO customer details and online multi-item purchase','320/390/768/1440 layouts'],artifacts}));
  }catch(error){for(const open of browser.contexts().flatMap(value=>value.pages()))console.error('QA PAGE',open.url(),(await open.locator('body').innerText()).slice(-7000));throw error;}finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
