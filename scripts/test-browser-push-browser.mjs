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
const pushRole=process.argv.find(arg=>arg.startsWith('--role='))?.slice(7)||process.env.NOTIFICATION_PUSH_ROLE||'admin';
assert.ok(['admin','badminton_fo','member','coach'].includes(pushRole));
const notificationPath=pushRole==='member'?'/notifications':`/${pushRole.replaceAll('_','-')}/notifications`;
const frontOffice = pushRole === 'badminton_fo';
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
const pushLib=await import(new URL('../backend/node_modules/web-push/src/index.js',import.meta.url));
const pushKeys=pushLib.generateVAPIDKeys();
Object.assign(env,{PUSH_VAPID_PUBLIC_KEY:pushKeys.publicKey,PUSH_VAPID_PRIVATE_KEY:pushKeys.privateKey,PUSH_VAPID_SUBJECT:'mailto:push@example.test'});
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
  const executablePath = process.env.PUSH_BROWSER_BUNDLED ? undefined : ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  // Full Chromium's new headless mode is required for native notification tests;
  // Playwright's default headless shell does not provide the same browser services.
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : { channel: 'chromium' }) });
  const context = await createNoticeContext(browser, { viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ token, origin }) => { if (location.origin === origin) { localStorage.setItem('zawana_access_token', token); localStorage.setItem('zawana_language', 'en'); } }, { token: ({admin:data.token,badminton_fo:data.foToken,member:data.memberToken,coach:data.coachToken})[pushRole], origin: ui });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));

  const {createECDH,randomBytes}=await import('node:crypto');
  const {PrismaClient}=createRequire(new URL('../backend/package.json',import.meta.url))('@prisma/client'),db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
  page.setDefaultTimeout(20000);
  try{
   const ecdh=createECDH('prime256v1');ecdh.generateKeys();const device={endpoint:'https://fcm.googleapis.com/fcm/send/isolated-browser-device',keys:{auth:randomBytes(16).toString('base64url'),p256dh:ecdh.getPublicKey().toString('base64url')}};
   await context.grantPermissions(['notifications'],{origin:ui});
   await context.addInitScript(({device,key})=>{
    const keyBytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),value=>value.charCodeAt(0));
    const fake=()=>({endpoint:device.endpoint,options:{applicationServerKey:keyBytes.buffer},toJSON:()=>({...device,expirationTime:null}),unsubscribe:async()=>{localStorage.removeItem('qa-push-subscribed');return true;}});
    const manager={getSubscription:async()=>localStorage.getItem('qa-push-subscribed')?fake():null,subscribe:async()=>{localStorage.setItem('qa-push-subscribed','yes');return fake();}};
    Object.defineProperty(ServiceWorkerRegistration.prototype,'pushManager',{configurable:true,get:()=>manager});
    const original=Notification.requestPermission.bind(Notification);Notification.requestPermission=()=>{window.qaPermissionGesture=navigator.userActivation.isActive;return original();};
   },{device,key:pushKeys.publicKey});
   const cdp=await context.newCDPSession(page),registrations=new Map();cdp.on('ServiceWorker.workerRegistrationUpdated',({registrations:rows})=>rows.forEach(row=>registrations.set(row.scopeURL,row.registrationId)));await cdp.send('ServiceWorker.enable');
   await page.goto(`${ui}${notificationPath}`);await page.getByRole('heading',{name:'Notifications',exact:true}).waitFor();assert.equal(await db.browserPushSubscription.count(),0);
   const optIn=page.getByRole('complementary',{name:'Enable notifications',exact:true});await optIn.waitFor();await optIn.getByRole('button',{name:'Enable notifications',exact:true}).click();
   await optIn.waitFor({state:'hidden'});await page.getByRole('button',{name:/^Notifications(?:,|$)/}).click();const panel=page.getByRole('region',{name:'Notifications',exact:true});
   await panel.getByRole('button',{name:'Disable browser alerts',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.qaPermissionGesture),true);
   const sub=await db.browserPushSubscription.findUniqueOrThrow({where:{endpoint:device.endpoint}}),recipient=await db.user.findUniqueOrThrow({where:{email:({admin:'desk@example.test',badminton_fo:'cashier@example.test',member:'member@example.test',coach:'coach@example.test'})[pushRole]}});assert.equal(sub.userId,recipient.id);assert.equal(sub.sound,true);
   assert.ok(registrations.get(`${ui}/`),'The actual notification service worker is registered');
   const worker=context.serviceWorkers().find(worker=>worker.url().endsWith('/zawana-notifications-sw.js'));assert.ok(worker);
   // Record only successful real native calls. Linux can dismiss a notification
   // before getNotifications() is queried; persist acceptance in the test worker DB.
   await worker.evaluate(()=>{
    const native=self.registration.showNotification.bind(self.registration);
    self.registration.showNotification=async(title,options)=>{
     await native(title,options);
     const accepted=await state('qaNativeAccepted')||[];
     await state('qaNativeAccepted',[...accepted,{title,...options}],true);
    };
   });
   const notices=()=>worker.evaluate(async()=>await state('qaNativeAccepted')||[]);
   const push=async payload=>cdp.send('ServiceWorker.deliverPushMessage',{origin:ui,registrationId:registrations.get(`${ui}/`),data:JSON.stringify(payload)});
   const payload={id:'chrome-qa-1',userId:recipient.id,title:'Booking response received',body:'Refund review is required.',url:notificationPath,sound:true};
   await push(payload);await page.waitForFunction(()=>true);
   const shown=async id=>{for(let n=0;n<400;n++){const current=await notices();const notice=current.find(n=>n.tag===`zawana:${id}`);if(notice)return notice;await page.waitForTimeout(50);}throw new Error(`Chrome did not accept notification ${id}; worker state: ${JSON.stringify(await worker.evaluate(async()=>({userId:await state('userId'),permission:Notification.permission,seen:await state('seen')})))}`);};
   const first=await shown(payload.id);assert.equal(first.title,payload.title);assert.equal(first.silent,false);assert.equal(first.data.url,`${ui}${notificationPath}`);
   await push(payload);await page.waitForTimeout(200);assert.equal((await notices()).filter(n=>n.tag==='zawana:chrome-qa-1').length,1);
   const soundResponse=page.waitForResponse(r=>r.url().endsWith('/notifications/push/subscription')&&r.request().method()==='POST');await panel.getByRole('button',{name:'Turn sound off',exact:true}).click();await soundResponse;assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{id:sub.id}})).sound,false);
   await push({...payload,id:'chrome-qa-muted',sound:false,url:'https://outside.example/unsafe'});const muted=await shown('chrome-qa-muted');assert.equal(muted.silent,true);assert.equal(muted.data.url,`${ui}/notifications`);
   await push({...payload,id:'wrong-account',userId:'another-user'});await page.waitForTimeout(200);assert.equal((await notices()).some(n=>n.tag==='zawana:wrong-account'),false);
   for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:900});await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1);await page.screenshot({path:join(artifacts,`browser-alert-settings-${width}.png`)});}
   await panel.getByRole('button',{name:'Disable browser alerts',exact:true}).click();await panel.getByRole('button',{name:'Enable browser alerts',exact:true}).waitFor();assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{id:sub.id}})).enabled,false);
   await push({...payload,id:'after-disable'});await page.waitForTimeout(200);assert.equal((await notices()).some(n=>n.tag==='zawana:after-disable'),false);
   await page.evaluate(()=>{window.qaOriginalPermission=Notification.requestPermission;Notification.requestPermission=async()=> 'denied';});
   await panel.getByRole('button',{name:'Enable browser alerts',exact:true}).click();await panel.getByRole('status').filter({hasText:'Browser alerts are blocked'}).waitFor();assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{id:sub.id}})).enabled,false);
   await page.evaluate(()=>{Notification.requestPermission=window.qaOriginalPermission;});
   await panel.getByRole('button',{name:'Enable browser alerts',exact:true}).click();await panel.getByRole('button',{name:'Disable browser alerts',exact:true}).waitFor();
   await page.route('**/api/notifications/push/subscription',route=>route.request().method()==='DELETE'?route.fulfill({status:503,json:{message:'Offline'}}):route.continue());
   await panel.getByRole('button',{name:'Disable browser alerts',exact:true}).click();await panel.getByRole('button',{name:'Enable browser alerts',exact:true}).waitFor();await panel.getByRole('status').filter({hasText:'disabled on this device'}).waitFor();
   await push({...payload,id:'after-offline-disable'});await page.waitForTimeout(200);assert.equal((await notices()).some(n=>n.tag==='zawana:after-offline-disable'),false);
   await page.unroute('**/api/notifications/push/subscription');await panel.getByRole('button',{name:'Enable browser alerts',exact:true}).click();await panel.getByRole('button',{name:'Disable browser alerts',exact:true}).waitFor();await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000});await page.getByRole('button',{name:'Sign out',exact:true}).click();
   await page.waitForURL(/\/login/);assert.equal((await db.browserPushSubscription.findUniqueOrThrow({where:{id:sub.id}})).enabled,false);assert.deepEqual(errors,[]);
   console.log(JSON.stringify({ok:true,role:pushRole,checks:['user-gesture notification permission and authenticated subscription','actual Chrome service worker and successful native notification API via DevTools push injection','sound/mute, duplicate suppression, and safe same-origin links','wrong-account and disabled-device suppression','logout revocation and 1440/768/390/320 settings'],transport:'Browser push injection and backend transport tests are isolated; no external push messages sent.',artifacts}));
  }catch(error){await page.screenshot({path:join(artifacts,'browser-push-failure.png')}).catch(()=>{});throw error;}
  finally{await db.$disconnect();}
}finally{await browser?.close();children.forEach(child=>child.kill());}
