import assert from 'node:assert/strict';
import { createServer, request as proxyRequest } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createRegressionContext } from '../browser-context.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(new URL('../../tooling/gym/package.json', import.meta.url));
const { chromium, webkit } = require('playwright');
const browserType = process.env.PWA_BROWSER === 'webkit' ? webkit : chromium;
const temp = mkdtempSync(join(tmpdir(), 'zawana-court-desk-pwa-'));
const artifacts = process.env.PWA_ARTIFACTS || join(root, 'artifacts/pwa');
mkdirSync(artifacts, { recursive: true });
const freePort = async () => { const server = createServer(); await new Promise(done => server.listen(0, '127.0.0.1', done)); const port = server.address().port; await new Promise(done => server.close(done)); return port; };
const apiPort = await freePort();
const fixture = join(temp, 'fixture.json');
writeFileSync(join(temp, 'qa.db'), '');
const env = { ...process.env, NODE_ENV: 'test', AUTH_MODE: 'database', JWT_SECRET: 'pwa-isolated-test-key-over-thirty-two-characters', DATABASE_URL: `file:${join(temp, 'qa.db')}`, PORT: String(apiPort), COURT_DESK_FIXTURE: fixture };
let currentRelease = join(temp, 'v1'), apiLogs = '', backend, browser, pauseReads = false, interruptProfileReply = false, backendUnavailable = false, healthDelay = 0, healthPortal = false, disconnectApi = false;
const calls = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    calls.push({ path: url.pathname, method: req.method });
    if (disconnectApi) { res.destroy(); return; }
    if (url.pathname === '/api/health' && healthDelay) await new Promise(done => setTimeout(done, healthDelay));
    if (backendUnavailable) { res.writeHead(503, {'Content-Type':'application/json','Cache-Control':'no-store'}); res.end('{"message":"Backend temporarily unavailable."}'); return; }
    if (url.pathname === '/api/health' && healthPortal) { res.writeHead(200, {'Content-Type':'text/html','Cache-Control':'no-store'}); res.end('<html>VPN sign in</html>'); return; }
    if (pauseReads && url.pathname === '/api/auth/me') await new Promise(done => setTimeout(done, 2200));
    const proxy = proxyRequest({ hostname: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: req.headers }, response => {
      if (interruptProfileReply && req.method === 'PATCH' && url.pathname === '/api/profile') {
        response.resume(); response.on('end', () => res.destroy()); return;
      }
      res.writeHead(response.statusCode, response.headers); response.pipe(res);
    });
    proxy.on('error', () => { res.writeHead(502); res.end('API unavailable'); }); req.pipe(proxy); return;
  }
  const path = resolve(currentRelease, `.${decodeURIComponent(url.pathname)}`);
  if (!path.startsWith(currentRelease + '/') && path !== currentRelease) { res.writeHead(403); res.end(); return; }
  let file = path;
  const isAsset = /\.[a-z0-9]+$/i.test(url.pathname);
  if (!isAsset) file = join(currentRelease, 'index.html');
  try {
    const bytes = await readFile(file);
    const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', url.pathname.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-store');
    res.end(bytes);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;
env.CLIENT_URL = origin; env.PUBLIC_API_URL = `http://127.0.0.1:${apiPort}`;
const build = (version) => {
  const outDir = join(temp, version);
  const log = execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir], {
    cwd: root, env: { ...process.env, VITE_API_URL: `${origin}/api`, VITE_AUTH_MODE: 'database', ZAWANA_PWA_VERSION: version }, encoding: 'utf8', stdio: 'pipe',
  });
  writeFileSync(join(artifacts, `build-${version}.log`), log);
  return outDir;
};
const until = async (predicate, label) => { for (let i = 0; i < 160; i++) { if (await predicate()) return; await new Promise(done => setTimeout(done, 100)); } throw new Error(`Timed out: ${label}\n${apiLogs.slice(-3000)}`); };
const cacheInventory = page => page.evaluate(async () => {
  const inventory = [];
  for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) inventory.push({ name, url: req.url });
  return inventory;
});
const workerReady = page => page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise(done => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })); });
const checkCache = async page => {
  const entries = await cacheInventory(page);
  assert.ok(entries.length > 50, `Static build assets are precached (${JSON.stringify(entries)}; caches ${await page.evaluate(() => caches.keys())})`);
  for (const entry of entries) {
    assert.ok(entry.name.startsWith('zawana-static-'));
    const url = new URL(entry.url);
    assert.equal(url.origin, origin);
    assert.match(url.pathname, /^(?:\/assets\/[^/]+\.(?:js|css|woff2)|\/pwa\/[^/]+\.png|\/offline\.html|\/manifest\.webmanifest)$/);
    assert.ok(!/^\/(?:token|otp|auth|api|uploads|customers|patients)(?:\/|$)/i.test(url.pathname));
    assert.ok([...url.searchParams.keys()].every(key => key === '__WB_REVISION__'));
  }
  return entries;
};
try {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  execFileSync(process.execPath, ['--import', 'tsx', 'tests/court-desk-browser-fixture.ts'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  const rotation = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `import {PrismaClient} from '@prisma/client';import {createSessionService} from './src/services/authSession.ts';const db=new PrismaClient();const user=await db.user.findUniqueOrThrow({where:{email:'member@example.test'}});console.log((await createSessionService(db).issue(db,user,'database_password',[])).accessToken);await db.$disconnect();`], { cwd: join(root, 'backend'), env, encoding: 'utf8' }).trim();
  backend = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd: join(root, 'backend'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  backend.stdout.on('data', bytes => { apiLogs += bytes; }); backend.stderr.on('data', bytes => { apiLogs += bytes; });
  await until(() => fetch(`${origin}/api/health`).then(r => r.ok).catch(() => false), 'API startup');
  currentRelease = build('v1');
  const manifest = JSON.parse(readFileSync(join(currentRelease, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.scope, '/'); assert.equal(manifest.display, 'standalone'); assert.equal(manifest.start_url, '/login');
  for (const icon of manifest.icons) { const image = await sharp(join(currentRelease, icon.src)).metadata(); assert.equal(`${image.width}x${image.height}`, icon.sizes); }
  assert.equal((await sharp(join(currentRelease, 'pwa/apple-touch-icon.png')).metadata()).width, 180);
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await browserType.launch({ headless: true, ...(process.env.PWA_BROWSER !== 'webkit' && existsSync(chrome) ? { executablePath: chrome } : {}) });
  const context = await createRegressionContext(browser, { viewport: { width: 1280, height: 900 }, serviceWorkers: 'allow' });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/login`); await workerReady(page);
  await page.getByRole('heading', { name: 'Sign in to Zawana' }).waitFor();
  // Native prompt lifecycle exercised with a browser event stub, not an OS install.
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); Object.defineProperties(e, { prompt: { value: async () => { window.__prompted = (window.__prompted || 0) + 1; } }, userChoice: { value: Promise.resolve({ outcome: 'dismissed' }) } }); window.dispatchEvent(e); });
  await page.getByRole('button', { name: 'Install Zawana', exact: true }).click();
  assert.equal(await page.evaluate(() => window.__prompted), 1);
  await checkCache(page);
  assert.match((await fetch(`${origin}/api/auth/me`)).headers.get('cache-control'), /no-store/);
  const me = await page.evaluate(async token => { const r = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, cache: r.headers.get('cache-control') }; }, data.token);
  assert.equal(me.status, 200); assert.match(me.cache, /no-store/);
  // Public browsing remains available during backend downtime; no global banner or inert root.
  const mobileContext = await createRegressionContext(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'allow'});
  await mobileContext.addInitScript(() => Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}));
  const mobile=await mobileContext.newPage();await mobile.goto(origin);await workerReady(mobile);
  await mobile.getByRole('heading',{level:1}).waitFor();
  assert.equal(await mobile.locator('.pwa-app').evaluate(node=>node.inert),false);
  assert.equal(await mobile.getByRole('status',{name:'Connection status',exact:true}).count(),0);
  await mobile.goto(`${origin}/login`);await mobile.getByRole('heading',{name:'Sign in to Zawana'}).waitFor();
  if (process.env.PWA_BROWSER !== 'webkit') {
    const throttled=await mobileContext.newCDPSession(mobile);
    await throttled.send('Network.enable');
    await throttled.send('Network.emulateNetworkConditions',{offline:false,latency:350,downloadThroughput:75000,uploadThroughput:30000});
  }
  healthDelay=2200;await mobile.evaluate(()=>window.dispatchEvent(new Event('online')));
  await mobile.waitForResponse(response=>response.url().endsWith('/api/health')&&response.status()===200);
  healthDelay=0;
  assert.equal(await mobile.getByRole('status',{name:'Connection status',exact:true}).count(),0,'A slow successful health check overrides a false mobile/VPN hint');
  backendUnavailable=true;await mobile.evaluate(()=>window.dispatchEvent(new Event('online')));
  await mobile.getByRole('status',{name:'Connection status',exact:true}).getByText('Zawana server unavailable',{exact:true}).waitFor();
  await mobile.screenshot({path:join(artifacts,'mobile-backend-unavailable.png')});
  await mobile.goto(origin);await mobile.getByRole('heading',{level:1}).waitFor();
  assert.equal(await mobile.locator('.pwa-status section').count(),0,'No global warning on the public homepage during backend downtime');
  assert.equal(await mobile.locator('.pwa-app').evaluate(node=>node.inert),false);
  await mobile.locator('.photography-primary').click();assert.equal(new URL(mobile.url()).hash,'#ecosystem');
  await mobile.goto(`${origin}/login`);await mobile.getByRole('status',{name:'Connection status',exact:true}).getByText('Zawana server unavailable',{exact:true}).waitFor();
  const loginBefore=calls.filter(call=>call.path==='/api/auth/login'&&call.method==='POST').length;
  await mobile.getByLabel('Username',{exact:true}).fill('offline_user');
  await mobile.getByLabel('Password',{exact:true}).fill('not-a-real-password');
  await mobile.getByRole('button',{name:'Sign in',exact:true}).click();
  await mobile.getByText(/No action was sent/).first().waitFor();
  assert.equal(calls.filter(call=>call.path==='/api/auth/login'&&call.method==='POST').length,loginBefore);
  backendUnavailable=false;
  await mobile.getByRole('status',{name:'Connection status',exact:true}).waitFor({state:'hidden'});
  assert.equal(calls.filter(call=>call.path==='/api/auth/login'&&call.method==='POST').length,loginBefore,'An action rejected during a health check is not held for later submission');
  backendUnavailable=true;await mobile.evaluate(()=>window.dispatchEvent(new Event('online')));
  await mobile.getByRole('status',{name:'Connection status',exact:true}).getByText('Zawana server unavailable',{exact:true}).waitFor();
  backendUnavailable=false;
  const healthBefore=calls.filter(call=>call.path==='/api/health').length;
  await mobile.getByRole('button',{name:'Check connection',exact:true}).click();
  await mobile.getByRole('status',{name:'Connection status',exact:true}).waitFor({state:'hidden'});
  assert.ok(calls.filter(call=>call.path==='/api/health').length>healthBefore,'Check connection actually probes the backend');
  assert.equal(calls.filter(call=>call.path==='/api/auth/login'&&call.method==='POST').length,loginBefore,'Reconnect never replays a mutation');
  healthPortal=true;await mobile.evaluate(()=>window.dispatchEvent(new Event('online')));
  await mobile.getByRole('status',{name:'Connection status',exact:true}).getByText('Zawana server unavailable',{exact:true}).waitFor();
  healthPortal=false; // No browser event or click: the backoff timer must recover automatically.
  await mobile.getByRole('status',{name:'Connection status',exact:true}).waitFor({state:'hidden'});
  await mobileContext.close();
  // Authentication, same-account token rotation, role switching and cross-tab logout.
  await page.evaluate(token => localStorage.setItem('zawana_access_token', token), data.memberToken);
  await page.goto(`${origin}/profile`); await page.getByRole('heading', { name: 'Profile', exact: true }).waitFor();
  const second = await context.newPage(); await second.goto(`${origin}/profile`);
  await second.getByRole('heading', { name: 'Profile', exact: true }).waitFor();
  const name = page.getByLabel('Full name', { exact: true });
  await name.fill('Unsaved profile name');
  const remoteProfile = await fetch(`${origin}/api/profile`, { method: 'PATCH', headers: { Authorization: `Bearer ${data.memberToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Refreshed server name' }) });
  assert.equal(remoteProfile.status, 200);

  await Promise.all([page.waitForResponse(response => response.url().endsWith('/api/auth/me') && response.status() === 200), second.evaluate(token => localStorage.setItem('zawana_access_token', token), rotation)]);
  assert.equal(await name.inputValue(), 'Unsaved profile name', 'Same-account rotation preserves unsaved forms');
  // Lose a mutation response AFTER the backend commits it. The shared API
  // wrapper must not replay it when health/reconnection succeeds.
  const profileWritesBefore = calls.filter(call => call.path === '/api/profile' && call.method === 'PATCH').length;
  interruptProfileReply = true;
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByText(/This action may have completed/).first().waitFor();
  assert.equal(await page.locator('.pwa-app').evaluate(node => node.inert), false, 'One failed request never freezes the application');
  const writesAfterFailure = calls.filter(call => call.path === '/api/profile' && call.method === 'PATCH').length;
  assert.ok(writesAfterFailure > profileWritesBefore);
  interruptProfileReply = false;
  await until(async () => calls.some(call => call.path === '/api/health'), 'anonymous health retry');
  assert.equal(calls.filter(call => call.path === '/api/profile' && call.method === 'PATCH').length, writesAfterFailure);
  await page.reload(); // Deliberate reconciliation/reset, never an automatic replay.
  await page.getByRole('heading', { name: 'Profile', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Full name', { exact: true }).inputValue(), 'Unsaved profile name');

  await second.evaluate(token => localStorage.setItem('zawana_access_token', token), data.foToken);
  // Profile is now a shared, authorized route. The account boundary must
  // replace the member editor with the FO's own profile and portal navigation.
  await page.getByRole('heading', { name: 'Edit profile', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Full name', { exact: true }).inputValue(), 'Desk Cashier');
  assert.equal(await page.getByRole('textbox', { name: 'Email address', exact: true }).inputValue(), 'cashier@example.test');
  assert.ok(await page.locator('.workspace-sidebar a[href="/badminton-fo"]').count() > 0);
  assert.equal(new URL(page.url()).pathname, '/profile');
  await second.evaluate(() => localStorage.removeItem('zawana_access_token'));
  await page.getByRole('heading', { name: 'Sign in to Zawana' }).waitFor();
  await second.close();
  // Offline controls do not produce network-dependent requests or mutation replay.
  await page.evaluate(() => {
    const portal = document.createElement('div'); portal.id = 'pwa-test-portal'; portal.setAttribute('role', 'dialog');
    portal.innerHTML = '<button>Portal action</button>'; document.body.appendChild(portal);
  });
  // Offline emulation can differ for worker-owned requests. Also disconnect
  // the fixture API so this verifies real failed probes, not just a false hint.
  disconnectApi=true;
  await context.setOffline(true);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  await page.getByRole('status', { name: 'Connection status', exact:true }).getByText('Device connection unavailable',{exact:true}).waitFor();
  const writesBefore = calls.filter(call => call.method !== 'GET').length;
  assert.equal(await page.locator('.pwa-app').evaluate(node => node.inert), false, 'Connectivity does not disable browsing');
  assert.equal(await page.locator('#pwa-test-portal').evaluate(node => node.inert), false, 'Read-only dialogs remain usable');
  assert.equal(await page.evaluate(() => fetch('/api/auth/me').then(response => response.status === 503 && response.headers.get('X-Zawana-Transport-Error') === '1' ? 'network-failed' : 'unexpected-cache').catch(() => 'network-failed')), 'network-failed');
  assert.equal(calls.filter(call => call.method !== 'GET').length, writesBefore);
  // Online reconnection probes health and refreshes reads only.
  disconnectApi=false; await context.setOffline(false); await page.getByRole('status', {name:'Connection status',exact:true}).waitFor({state:'hidden'});
  assert.equal(await page.locator('#pwa-test-portal').evaluate(node => node.inert), false);
  await page.locator('#pwa-test-portal').evaluate(node => node.remove());
  assert.equal(calls.filter(call => call.method !== 'GET').length, writesBefore);
  await checkCache(page);
  // Offline cold/deep navigation renders a static, non-sensitive connection page.
  // Offline emulation can differ for worker-owned requests. Also disconnect
  // the fixture API so this verifies real failed probes, not just a false hint.
  disconnectApi=true;
  await context.setOffline(true);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline'))); await page.goto(`${origin}/bookings?customer=secret`);
  await page.getByRole('heading', { name: 'Connect to continue.' }).waitFor();
  assert.equal(await page.locator('#root').count(), 0);
  disconnectApi=false; await context.setOffline(false); await page.goto(`${origin}/login`); await workerReady(page);
  // Real second build: a waiting worker must not activate on its own.
  const oldCache = (await cacheInventory(page))[0].name;
  currentRelease = build('v2');
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration('/')).update(); });
  await page.getByRole('status', { name: 'Zawana update' }).waitFor();
  const activeVersion = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  assert.ok(activeVersion.endsWith('/zawana-notifications-sw.js'));
  const other = await context.newPage(); await other.goto(`${origin}/login`);
  await other.getByLabel('Username', { exact: true }).fill('unfinished-sign-in');
  await page.getByRole('button', { name: 'Update now', exact: true }).click();
  await page.getByText(/Another tab has active work/).waitFor();
  assert.equal(await other.getByLabel('Username', { exact: true }).inputValue(), 'unfinished-sign-in');
  assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/')).waiting), true);
  await other.close();
  // Local dirty forms, active workflow routes and dialogs block the update button.
  await page.getByLabel('Username', { exact: true }).fill('draft');
  await until(() => page.getByRole('button', { name: 'Update now', exact: true }).isDisabled(), 'dirty form guard');
  await page.reload(); await page.getByRole('status', { name: 'Zawana update' }).waitFor();
  await page.getByRole('button', { name: 'Later', exact: true }).click();
  assert.equal(await page.getByRole('status', { name: 'Zawana update' }).count(), 0);
  assert.ok((await cacheInventory(page)).some(entry => entry.name === oldCache));
  await page.reload(); await page.getByRole('status', { name: 'Zawana update' }).waitFor();
  const idle = await context.newPage(); await idle.goto(`${origin}/login`);
  await idle.getByRole('heading', { name: 'Sign in to Zawana' }).waitFor();
  const navigation = page.waitForEvent('load'), idleNavigation = idle.waitForEvent('load');
  await page.getByRole('button', { name: 'Update now', exact: true }).click();
  await Promise.all([navigation, idleNavigation]);
  await workerReady(idle);

  await workerReady(page);
  await until(async () => !(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/')).waiting)), 'worker activation');
  await checkCache(page);
  await until(async () => !(await cacheInventory(page)).some(entry => entry.name === oldCache), 'safe old-cache cleanup');
  for (const width of [1440, 390, 320]) { await page.setViewportSize({ width, height: 900 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await page.screenshot({ path: join(artifacts, `install-${width}.png`) }); }
  await page.evaluate(() => { history.pushState({}, '', '/achievements'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await until(() => page.getByRole('button', { name: 'Install Zawana', exact: true }).count().then(count => count === 0), 'install control unmounted');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.evaluate(() => { history.pushState({}, '', '/login'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByRole('heading', { name: 'Sign in to Zawana' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Install Zawana', exact: true }).count(), 0, 'Installation is remembered even while the control is unmounted');
  const iosContext = await createRegressionContext(browser, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 } });
  const ios = await iosContext.newPage(); await ios.goto(`${origin}/login`); await ios.getByRole('button', { name: 'Install Zawana', exact: true }).click(); await ios.getByText(/In Safari, open the Share menu/).waitFor();
  await ios.screenshot({ path: join(artifacts, 'ios-instructions.png') }); await iosContext.close();
  const standaloneContext = await createRegressionContext(browser);
  await standaloneContext.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  const standalone = await standaloneContext.newPage(); await standalone.goto(`${origin}/login`);
  await standalone.getByRole('heading', { name: 'Sign in to Zawana' }).waitFor();
  assert.equal(await standalone.getByRole('button', { name: 'Install Zawana', exact: true }).count(), 0);
  await standaloneContext.close();
  assert.deepEqual(errors, []);
  writeFileSync(join(artifacts, 'result.json'), JSON.stringify({ ok: true, browser: process.env.PWA_BROWSER || 'chromium', checks: ['manifest and icon dimensions', 'production worker scope', 'static-only Cache Storage', 'API network-only/no-store', 'native-prompt event lifecycle', 'iOS instruction rendering', 'same-account rotation preserves edits', 'cross-tab role switching and logout', 'non-intrusive connectivity, slow mobile/VPN false-offline hints, backend downtime, real Check connection and no replay after a committed response is lost', 'reconnection', 'offline deep links', 'prompted updates and Later', 'dirty second tab blocks activation', 'dirty local form blocks update', 'coordinated reload of two idle tabs and cache cleanup', 'responsive install UI'], limitations: ['Physical Android/iOS/desktop OS installation and Safari service-worker behavior require device acceptance.'], artifacts }, null, 2));
  console.log(`PWA production checks passed. Artifacts: ${artifacts}`);
  await context.close();
} catch (error) {
  writeFileSync(join(artifacts, 'failure.txt'), `${error.stack}\n${apiLogs.slice(-5000)}`);
  for (const context of browser?.contexts() || []) for (const page of context.pages()) {
    writeFileSync(join(artifacts, `failure-caches-${Date.now()}.json`), JSON.stringify(await cacheInventory(page).catch(() => []), null, 2));
    await page.screenshot({ path: join(artifacts, `failure-${Date.now()}.png`) }).catch(() => {});
  }
  throw error;
} finally {
  await browser?.close(); backend?.kill(); server.closeAllConnections(); await new Promise(done => server.close(done));
}
