import { createRegressionContext } from './browser-context.mjs';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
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
  await context.addInitScript(({ token, origin }) => { if (location.origin === origin) { localStorage.setItem('zawana_access_token', token); localStorage.setItem('zawana_language', 'en'); } }, { token: data.token, origin: ui });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));

  const { PrismaClient } = createRequire(new URL('../backend/package.json',import.meta.url))('@prisma/client');
  const db = new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
  try {
    const social=await db.badmintonPackageCategory.findUniqueOrThrow({where:{code:'SOCIAL'}});
    await db.badmintonPackageCategory.update({where:{id:social.id},data:{name:'Social club'}});
    const person=await db.badmintonBeneficiary.create({data:{purchaserId:data.memberId,name:'Family Child',relationship:'Daughter'}});
    const common={studentId:person.id,beneficiaryId:person.id,userId:data.memberId,studentName:person.name,phone:'',packageId:'historic-package',packageName:'Family Social Package',categoryCode:'SOCIAL',sessionsTotal:10,sessionsRemaining:3,startDate:'2020-01-01',expiryDate:'2020-01-31'};
    const source=await db.badmintonEnrollment.create({data:common});
    await db.badmintonEnrollment.create({data:{...common,packageName:'Renewed Family Package',renewalOfId:source.id,startDate:'2026-01-01',expiryDate:'2099-01-01'}});
    await db.badmintonEnrollment.create({data:{...common,packageName:'Family Foundation Package',categoryCode:'FOUNDATION',expiryDate:'2099-01-01'}});
    const foundation=await db.badmintonPackageCategory.findUniqueOrThrow({where:{code:'FOUNDATION'}});
    const zwe=await db.badmintonBeneficiary.create({data:{purchaserId:data.memberId,name:'Zwe',relationship:'Son'}});
    const zweTitle='12 ~ 15 ( Foundation Class 2 Days Per Week )',paidAt=new Date('2026-12-15T07:52:20Z');
    const zwePackage=await db.badmintonPackage.create({data:{title:zweTitle,price:249000,sessions:8,validity:30,description:'',categoryId:foundation.id}});
    const zweOrder=await db.badmintonOrder.create({data:{id:'purchased-for-zwe-order',purchaserId:data.memberId,requestHash:'purchased-for-browser-fixture',total:249000,createdAt:paidAt}});
    const zwePurchase=await db.badmintonPackagePurchase.create({data:{code:'PURCHASED-FOR-ZWE',orderId:zweOrder.id,userId:data.memberId,beneficiaryId:zwe.id,packageId:zwePackage.id,packageName:zweTitle,price:249000,status:'PAID',paidAt,createdAt:paidAt}});
    await db.badmintonEnrollment.create({data:{...common,studentId:zwe.id,beneficiaryId:zwe.id,studentName:zwe.name,packageId:zwePackage.id,packageName:zweTitle,categoryCode:'FOUNDATION',sessionsTotal:8,sessionsRemaining:7,startDate:'2026-12-15',expiryDate:'2099-01-01',purchaseId:zwePurchase.id,createdAt:paidAt}});
    await db.transaction.create({data:{userId:data.memberId,resourceType:'badminton_order',resourceId:zweOrder.id,date:'2026-12-15',customer:'Alex Tan',business:'Badminton',item:`Package order · Zwe: ${zweTitle}`,amount:249000,discount:0,tax:0,finalAmount:249000,paymentMethod:'Cash',staff:'Admin',status:'paid',createdAt:paidAt}});
    for(const token of [data.memberToken,data.foToken])assert.equal((await context.request.get(`${api}/users/${data.memberId}/activity/history`,{headers:{Authorization:`Bearer ${token}`}})).status(),403);
    await page.goto(`${ui}/admin/users`);
    await page.getByRole('button',{name:'View account Alex Tan',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Account details',exact:true}),activity=dialog.getByRole('region',{name:'Recent account activity',exact:true});
    const filter=async(label,value)=>{
      const response=page.waitForResponse(row=>row.url().includes('/activity/history?')&&row.request().method()==='GET');
      if(label==='Activity'){const names={all:'All Activities',court:'Court Rental',private_course:'Private Course',packages:'Packages',purchased_for:'Purchased For'};await activity.getByRole('button',{name:names[value],exact:true}).click();}else if(label==='Category'){if(!value)await activity.getByRole('button',{name:'All Categories',exact:true}).click();else{const names={SOCIAL:'Social club',FOUNDATION:'Foundation',PATHWAY:'Pathway'};await activity.getByRole('group',{name:'Package categories',exact:true}).getByRole('button',{name:names[value],exact:true}).click();}}else await activity.getByLabel(label,{exact:true}).selectOption(value);assert.equal((await response).status(),200);await activity.getByRole('status').filter({hasText:'Loading account activity'}).waitFor({state:'hidden'});
    };
    await activity.getByRole('group',{name:'Activity',exact:true}).waitFor();
    await filter('Activity','packages');assert.equal(await activity.getByRole('group',{name:'Package categories',exact:true}).getByRole('button').count(),3);await filter('Category','SOCIAL');await filter('Package activity','expired');
    await activity.getByRole('heading',{name:'Family Social Package',exact:true}).waitFor();assert.equal(await activity.locator('li').count(),1);await activity.locator('.activity-category').filter({hasText:/^Social club$/}).waitFor();await activity.locator('.activity-details>summary').click();await activity.locator('dd').filter({hasText:/^Social club$/}).waitFor();await activity.locator('dd').filter({hasText:/^Expired$/}).waitFor();await activity.locator('.activity-details>summary').click();
    await filter('Activity','purchased_for');await activity.locator('.activity-person').getByText('Family Child · Daughter',{exact:true}).waitFor();await activity.locator('.activity-person').getByText('Alex Tan',{exact:true}).waitFor();
    await filter('Package activity','renewed');await activity.getByRole('heading',{name:'Renewed Family Package',exact:true}).waitFor();assert.equal(await activity.locator('li').count(),1);
    await filter('Category','FOUNDATION');await activity.getByText('No activities match these filters.',{exact:true}).waitFor();
    await filter('Package activity','purchased');await activity.getByRole('heading',{name:'Family Foundation Package',exact:true}).waitFor();const zwePayment=activity.locator('.admin-payment-card').filter({hasText:'Package order · Zwe:'});await zwePayment.getByRole('heading',{name:`Package order · Zwe: ${zweTitle}`,exact:true}).waitFor();await zwePayment.locator('.activity-payment-recipients').getByText('Zwe · Son',{exact:true}).waitFor();await zwePayment.getByText('Order total',{exact:true}).waitFor();assert.match(await zwePayment.locator('.activity-payment-total>strong').innerText(),/249,000/);const zweCard=activity.locator('.admin-package-card:not(.admin-payment-card)').filter({hasText:zweTitle});await zweCard.getByText('7 / 8 sessions left',{exact:true}).waitFor();assert.match(await zweCard.locator('.users-activity-type').innerText(),/Dec 15, 2026/);
    await filter('Category','');await filter('Package activity','all');const activeCard=activity.locator('.admin-package-card[data-active=true]').first(),inactiveCard=activity.locator('.admin-package-card[data-active=false]').first();assert.notEqual(await activeCard.evaluate(node=>getComputedStyle(node).backgroundColor),await inactiveCard.evaluate(node=>getComputedStyle(node).backgroundColor));await activeCard.locator('.admin-package-current-state').getByText('Active',{exact:true}).waitFor();await inactiveCard.locator('.admin-package-current-state').getByText('Inactive',{exact:true}).waitFor();
    for(const dark of [false,true]){await page.emulateMedia({colorScheme:dark?'dark':'light'});await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const bounds=await dialog.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);assert.equal(await activity.getByLabel('Package activity',{exact:true}).evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 255, 255)');assert.equal(await activity.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 255, 255)');assert.ok(await activity.locator('li').first().evaluate(row=>row.firstElementChild.getBoundingClientRect().width>row.getBoundingClientRect().width*.8));await page.screenshot({path:join(artifacts,`activity-${dark?'dark':'light'}-${width}.png`),fullPage:true});}}
    await filter('Activity','court');assert.equal(await activity.locator('li').count(),2);assert.equal(await activity.getByRole('group',{name:'Package categories',exact:true}).count(),0);
    await filter('Activity','private_course');await activity.getByText('No activities match these filters.',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['admin-only activity access','combined category, lifecycle and purchased-for filters','three category card tabs inside the admin view modal','active and inactive package card colors','Zwe Foundation package and its 249,000 MMK payment appear in Purchased For','database category labels','attendee and purchaser details','320/390/768/1440 light and dark layouts'],artifacts}));
  } finally { await db.$disconnect(); }
} finally { await browser?.close(); children.forEach(child=>child.kill()); }
