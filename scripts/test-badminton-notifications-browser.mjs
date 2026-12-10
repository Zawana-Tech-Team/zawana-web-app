import { createNoticeContext } from './browser-context.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const previewDir = join(tmpdir(), 'zawana-badminton-fo-preview'); mkdirSync(previewDir, { recursive: true });
const server = createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port; await new Promise(resolve => server.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const viteSocket=createServer();await new Promise(resolve=>viteSocket.listen(0,'127.0.0.1',resolve));const vitePort=viteSocket.address().port;await new Promise(resolve=>viteSocket.close(resolve));
let recoveryApi;
// The worker-controlled recovery journey uses a real HTTP fixture. Browser routing
// does not reliably observe requests once a service worker controls a page.
const fixtureServer=createHttpServer((req,res)=>{
  if(recoveryApi&&req.url.startsWith('/api/'))return recoveryApi(req,res);
  const upstream=httpRequest(`http://127.0.0.1:${vitePort}${req.url}`,{method:req.method,headers:{...req.headers,host:`127.0.0.1:${vitePort}`}},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end();});req.pipe(upstream);
});
await new Promise(resolve=>fixtureServer.listen(port,'127.0.0.1',resolve));
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], { cwd: root, env: { ...process.env, VITE_AUTH_MODE: 'database', VITE_API_URL: `${origin}/api` }, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 150; i++) { if (await fetch(origin).then(r => r.ok).catch(() => false)) break; await new Promise(resolve => setTimeout(resolve, 100)); }
  const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  for (const role of (process.env.PUSH_RECOVERY_ONLY ? [] : ['admin', 'badminton_fo', 'member', 'coach'])) for (const mobile of [false, true]) {
    const base = role === 'member' ? '' : role === 'badminton_fo' ? '/badminton-fo' : `/${role}`;
    const context = await createNoticeContext(browser, { viewport: mobile ? { width: 390, height: 640 } : { width: 1440, height: 1000 }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'no-preference' });
    await context.addInitScript(() => { localStorage.setItem('zawana_access_token', 'isolated-ui-fixture'); localStorage.setItem('zawana_language', 'en'); });
    const page = await context.newPage(), errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    context.on('page', popup => { if (popup !== page) errors.push('Unexpected payment popup'); });
    page.on('request', request => { if (request.isNavigationRequest() && !request.url().startsWith(origin)) external.push(request.url()); });
    let rows = ['booking', 'payment', 'membership'].map((type, index) => ({ id: `notice-${index}`, title: `QA ${type} update`, body: `Badminton ${type} details for the front desk.`, type, read: index !== 2 ? false : true, createdAt: '2026-11-14T07:30:00Z', audience: role, link: `${base}/notifications`, actionLabel: 'View details', activeInInbox: true }));
    let failRead = true, failLoad = false, readCalls = 0;
    await context.route(`${origin}/api/**`, async route => {
      const path = new URL(route.request().url()).pathname; let body = [];
      if (path === '/api/health') body = {ok:true,service:'zawana-api'};
      else if (path === '/api/auth/me') body = { id: 'fo-1', name: 'QA Front Office', email: 'fo@example.test', role };
      else if(path === '/api/rescheduling/actions')body={generatedAt:new Date().toISOString(),items:[],counts:{total:0,court:0,private_course:0,requests:0,refunds:0,coachRequests:0}};
      else if(path === '/api/notifications/push/config')body={configured:false,publicKey:null};
      else if (path === '/api/notifications') {
        if (failLoad) return route.fulfill({ status: 503, json: { message: 'QA inbox unavailable' } });
        const params=new URL(route.request().url()).searchParams;
        const filtered=rows.filter(row=>(!params.get('q')||`${row.title} ${row.body}`.toLowerCase().includes(params.get('q').toLowerCase()))&&(!params.get('unread')||!row.read)&&(!params.get('category')||({booking:'Bookings',payment:'Payments',membership:'Packages'}[row.type]||'Updates')===params.get('category')));
        const page=Number(params.get('page')||1),limit=Number(params.get('limit')||100);
        body=params.has('page')?{data:filtered.slice((page-1)*limit,page*limit),pagination:{page,limit,total:filtered.length,totalPages:Math.ceil(filtered.length/limit)},unreadCount:rows.filter(row=>!row.read).length}:rows;
      } else if (path === '/api/notifications/read') {
        readCalls++; const { ids } = route.request().postDataJSON(); assert.ok(ids.length >= 1 && ids.length <= 6); assert.ok(ids.every(id => rows.some(row => row.id === id)));
        await new Promise(resolve => setTimeout(resolve, 150));
        if (failRead) return route.fulfill({ status: 503, json: { message: 'QA read failed' } });
        rows = rows.map(row => ids.includes(row.id)?{...row,read:true}:row); body = { removedIds: ids };
      } else if (path === '/api/transactions') body = new URL(route.request().url()).searchParams.has('page') ? { data: [], pagination: { total: 0, totalPages: 0 } } : [];
      await route.fulfill({ json: body });
    });
    await page.goto(`${origin}${base}/notifications`);
    await page.getByRole('heading', { name: /QA booking update/ }).waitFor({ timeout: 15000 }).catch(async error => { console.log(JSON.stringify({ errors, body: (await page.locator('body').innerText()).slice(0, 1800) })); throw error; });
    const optIn=page.getByRole('button',{name:'Not now',exact:true});await optIn.click();
    const inbox = page.getByRole('region', { name: 'Notification inbox' });
    assert.equal(await inbox.getByRole('listitem').count(), 3);
    const unread = inbox.getByRole('button', { name: /^Unread / });
    await unread.click(); assert.equal(await unread.getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(()=>document.querySelectorAll('.staff-notification-list > li').length===2);
    assert.equal(await inbox.getByRole('listitem').count(), 2);
    await unread.click(); await page.waitForFunction(()=>document.querySelectorAll('.staff-notification-list > li').length===3);
    await page.getByLabel('Search notifications').fill('missing');
    await page.getByText('No matching notifications', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    if (mobile) await page.locator('select[aria-label="Notification type"]').selectOption('Payments');
    else { await page.getByRole('combobox', { name: 'Notification type', exact: true }).click(); await page.getByRole('option', { name: 'Payments', exact: true }).click(); }
    await page.waitForFunction(()=>document.querySelectorAll('.staff-notification-list > li').length===1);
    assert.equal(await inbox.getByRole('listitem').count(), 1);
    await page.getByLabel('Search notifications').fill('missing');
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    const booking = inbox.getByRole('listitem').filter({ hasText: 'QA booking update' });
    assert.equal(await booking.getByRole('link', { name: 'View details', exact: true }).getAttribute('href'), `${base}/notifications`);
    await booking.getByRole('button', { name: 'Mark read', exact: true }).click();
    await page.getByText('QA read failed', { exact: true }).waitFor(); assert.equal(readCalls, 1);
    assert.equal(await booking.count(), 1);
    failRead = false; await booking.getByRole('button', { name: 'Mark read', exact: true }).click();
    await booking.getByRole('button',{name:'Mark read',exact:true}).waitFor({state:'detached'}); assert.equal(await booking.count(),1); assert.equal(await booking.getAttribute('data-unread'),null);
    assert.equal(readCalls, 2);
    await page.getByRole('button', { name: /Notifications, 1 unread/ }).waitFor();
    await page.screenshot({ path: `${previewDir}/${role}-notifications-${mobile ? 'mobile' : 'desktop'}.png`, fullPage: true });
    await page.reload(); await page.getByRole('heading', { name: /QA payment update/ }).waitFor();
    assert.equal(await page.getByRole('heading', { name: /QA booking update/ }).count(), 1);assert.equal(await booking.getAttribute('data-unread'),null);
    failLoad = true; await page.getByRole('button', { name: 'Refresh notifications', exact: true }).click();
    await page.getByText('QA inbox unavailable', { exact: true }).waitFor();
    assert.equal(await inbox.getByRole('listitem').count(), 3);
    failLoad = false;
    rows = Array.from({ length: 21 }, (_, i) => ({ id: `paged-${i}`, title: `Paged notice ${i + 1}`, body: 'A booking update with clear details.', type: 'booking', read: false, createdAt: '2026-11-25T07:30:00Z', activeInInbox: true, link: `${base}/notifications` }));
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await inbox.getByRole('heading', { name: /^Paged notice 1\s*Unread$/ }).waitFor();
    assert.equal(await inbox.getByRole('listitem').count(), 20);
    const pagination = inbox.getByRole('navigation', { name: 'Notification pagination' });
    await pagination.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForFunction(()=>document.querySelectorAll('.staff-notification-list > li').length===1);
    assert.equal(await inbox.getByRole('listitem').count(), 1);
    await inbox.getByRole('button', { name: 'Mark read', exact: true }).click();
    await inbox.getByRole('button',{name:'Mark read',exact:true}).waitFor({state:'detached'});
    assert.equal(await inbox.getByRole('listitem').count(),1);await page.reload();await inbox.getByRole('heading',{name:/^Paged notice 1\s*Unread$/}).waitFor();await pagination.getByRole('button',{name:'Next',exact:true}).click();await inbox.getByRole('heading',{name:'Paged notice 21',exact:true}).waitFor();assert.equal(await inbox.getByRole('button',{name:'Mark read',exact:true}).count(),0);
    assert.equal(await pagination.getByRole('button',{name:'Next',exact:true}).isDisabled(),true);
    // Compact preview retains its own scroll area, accessible controls and role-correct inbox link.
    await page.evaluate(() => window.dispatchEvent(new Event('zawana-notifications-refresh')));
    await page.getByRole('button', { name: 'Notifications, 20 unread', exact: true }).waitFor();
    await page.getByRole('button', { name: /^Notifications, / }).click();
    const panel = page.getByRole('region', { name: 'Notifications', exact: true });
    assert.equal(await panel.locator('[data-notification-id]').count(), 6);
    assert.equal(await panel.getByRole('link', { name: 'View all notifications' }).getAttribute('href'), `${base}/notifications`);
    const sound = panel.getByRole('button', { name: 'Turn sound on', exact: true });
    await sound.click(); await panel.getByRole('button', { name: 'Turn sound off', exact: true }).waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForFunction(() => { const r = document.querySelector('#notification-panel')?.getBoundingClientRect(); return r && r.x >= 0 && r.right <= innerWidth + 1 && r.y >= 0 && r.bottom <= innerHeight; });
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      if (!mobile && (width === 390 || width === 1440)) await page.screenshot({ path: `${previewDir}/${role}-notification-preview-${width}.png` });
    }
    await page.screenshot({ path: `${previewDir}/${role}-notification-preview-${mobile ? 'mobile' : 'desktop'}.png` });
    await page.keyboard.press('Escape'); await panel.waitFor({ state: 'hidden' });
    assert.match(await page.locator(':focus').getAttribute('aria-label'), /^Notifications/);
    rows = []; await page.getByRole('button', { name: 'Refresh notifications', exact: true }).click();
    await page.getByText(role === 'badminton_fo' ? 'New badminton booking, package and payment updates will appear here.' : role==='member'?'Booking, payment and package updates will appear here.':role==='coach'?'Booking requests and coaching updates will appear here.':'New operational updates will appear here.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    console.log(`${mobile ? 'Mobile' : 'Desktop'} ${role} notifications: filters, persistent read history and failure/retry, pagination, bell synchronization, responsive preview, sound, keyboard focus, reload, loading error and empty state passed.`);
    await context.close();
  }
  if (!process.env.SKIP_PUSH_RECOVERY) {
  // Transport integration: permission granted, actual root notification worker,
  // deterministic subscription (does not claim delivery through an external push service).
  const key=createRequire(new URL('../backend/package.json',import.meta.url))('web-push').generateVAPIDKeys().publicKey;
  const recovery=await createNoticeContext(browser,{permissions:['notifications'],viewport:{width:1440,height:1000}});
  await recovery.grantPermissions(['notifications'],{origin});
  await recovery.addInitScript(publicKey=>{
    // Headless Linux can deny native notification permission despite a grant.
    // Model both permission states with the deterministic subscription transport;
    // actual browser permission prompts/provider delivery require device acceptance.
    window.__pushPermission='granted';Object.defineProperty(Notification,'permission',{configurable:true,get:()=>window.__pushPermission});
    localStorage.setItem('zawana_access_token','isolated-reconnect-session');localStorage.setItem('zawana_language','en');localStorage.setItem('zawana_browser_alerts:fo-reconnect','on');
    const bytes=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),value=>value.charCodeAt(0));
    window.__pushReplacements=0;let expired=true;
    const subscription=()=>({expirationTime:expired?Date.now()-1000:null,unsubscribe:async()=>true,options:{applicationServerKey:bytes.buffer},endpoint:'https://fcm.googleapis.com/fcm/send/isolated-recovery',toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/isolated-recovery',keys:{auth:'isolated',p256dh:'isolated'}})});
    PushManager.prototype.getSubscription=async()=>subscription();PushManager.prototype.subscribe=async()=>{expired=false;window.__pushReplacements++;return subscription();};
    AbortSignal.timeout=undefined;const register=navigator.serviceWorker.register.bind(navigator.serviceWorker);navigator.serviceWorker.register=async(...args)=>{try{return await register(...args);}catch(error){window.__workerFailure=error.message;throw error;}};
  },key);
  let unavailable=true, subscriptions=0;const requests=[];recovery.on('requestfailed',request=>requests.push({url:request.url(),error:request.failure()?.errorText}));
  recoveryApi=(req,res)=>{
    const path=new URL(req.url,origin).pathname;req.resume();
    const reply=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
    if(path==='/api/health')return reply({ok:true,service:'zawana-api'});
    if(path==='/api/auth/me')return reply({id:'fo-reconnect',role:'badminton_fo',name:'Reconnect FO'});
    if(path==='/api/notifications/push/config')return unavailable?reply({message:'Temporary configuration lookup failure'},503):reply({configured:true,publicKey:key});
    if(path==='/api/notifications/push/subscription'){subscriptions++;return reply({enabled:true});}
    if(path==='/api/notifications')return reply({data:[],pagination:{page:1,limit:100,total:0,totalPages:0},unreadCount:0});
    if(path==='/api/rescheduling/actions')return reply({items:[],counts:{total:0}});
    return reply([]);
  };
  const recovered=await recovery.newPage();await recovered.goto(`${origin}/badminton-fo/notifications`);await recovered.getByRole('button',{name:/^Notifications/}).click();await recovered.getByText(/Browser alerts are reconnecting/).first().waitFor();assert.equal(subscriptions,0);
  unavailable=false;const registered=recovered.waitForResponse(response=>response.url().endsWith('/notifications/push/subscription')&&response.request().method()==='POST');await recovered.evaluate(()=>window.dispatchEvent(new Event('zawana-reconnected')));let registrationResponse;try{registrationResponse=await registered;}catch(error){const details=await recovered.evaluate(async()=>({permission:Notification.permission,visible:!document.hidden,workerFailure:window.__workerFailure,workers:(await navigator.serviceWorker.getRegistrations()).map(worker=>({scope:worker.scope,active:worker.active?.state,installing:worker.installing?.state})),replacements:window.__pushReplacements}));throw new Error(JSON.stringify({message:error.message,details,requests,subscriptions}));}assert.equal(registrationResponse.status(),200);
  await recovered.waitForFunction(()=>localStorage.getItem('zawana_browser_alerts:fo-reconnect')==='on');assert.ok(subscriptions>=1);const registration=await recovered.evaluate(async()=>({scope:(await navigator.serviceWorker.getRegistration('/'))?.scope,workers:(await navigator.serviceWorker.getRegistrations()).length}));assert.equal(registration.scope,`${origin}/`);assert.equal(registration.workers,1);
  await recovered.evaluate(()=>navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));const refreshed=recovered.waitForResponse(response=>response.url().endsWith('/notifications/push/subscription')&&response.request().method()==='POST');await recovered.evaluate(()=>window.dispatchEvent(new Event('zawana-reconnected')));await refreshed;assert.equal(await recovered.evaluate(()=>window.__pushReplacements),1);await recovered.getByRole('button',{name:'Disable browser alerts',exact:true}).waitFor();
  const beforeDenied=subscriptions;await recovered.evaluate(()=>{window.__pushPermission='denied';window.dispatchEvent(new Event('zawana-reconnected'));});await recovered.getByRole('region',{name:'Notifications',exact:true}).getByRole('button',{name:'Enable browser alerts',exact:true}).waitFor();assert.equal(subscriptions,beforeDenied);
  const reenabled=recovered.waitForResponse(response=>response.url().endsWith('/notifications/push/subscription')&&response.request().method()==='POST');await recovered.evaluate(()=>{window.__pushPermission='granted';window.dispatchEvent(new Event('zawana-reconnected'));});await reenabled;await recovered.getByRole('button',{name:'Disable browser alerts',exact:true}).click();await recovered.getByRole('region',{name:'Notifications',exact:true}).getByRole('button',{name:'Enable browser alerts',exact:true}).waitFor();await recovery.close();console.log('Push registration recovers after initial configuration failure and worker changes with one root worker. External delivery remains a device acceptance check.');

  }

} finally { await browser?.close(); vite.kill();fixtureServer.closeAllConnections();await new Promise(resolve=>fixtureServer.close(resolve)); }
