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
const children = [], errors = [];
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
  execFileSync(join(root, 'backend/node_modules/.bin/tsx'), ['tests/coach-workspace-browser-fixture.ts'], { cwd: join(root, 'backend'), env, stdio: 'pipe' });
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  start(join(root, 'backend/node_modules/.bin/tsx'), ['src/server.ts'], join(root, 'backend'));
  start(join(root, 'node_modules/.bin/vite'), ['--host', '127.0.0.1', '--port', String(uiPort), '--strictPort'], root);
  await Promise.all([ready(`${api}/health`), ready(ui)]);
  const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser=await chromium.launch({headless:true,...(existsSync(chrome)?{channel:'chrome'}:{})});
  const context=await createRegressionContext(browser,{viewport:{width:390,height:844},reducedMotion:'reduce'});
  await context.addInitScript(token=>localStorage.setItem('zawana_access_token',token),data.coachToken);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));

  const response=await fetch(`${api}/coach/customers?q=Contact`,{headers:{Authorization:`Bearer ${data.coachToken}`}});
  const customer=(await response.json()).data[0];
  const phase=process.env.PORTAL_CAPTURE_PHASE||'after';
  const folder=join(root,'docs/previews/portal-refinement',phase);mkdirSync(folder,{recursive:true});
  const routes=[['calendar','/coach/schedule'],['customer',`/coach/clients/${customer.id}`],['finance','/coach/finance'],['settings','/settings'],['profile','/profile']];
  for(const [name,path] of routes){
   for(const [device,width] of [['desktop',1440],['mobile',390],['tablet',768]]){
    await page.setViewportSize({width,height:1000});await page.goto(`${ui}${path}`);
    await page.getByRole('heading',{level:1}).waitFor();
    await page.waitForFunction(()=>![...document.querySelectorAll('[aria-busy]')].some(element=>element.getAttribute('aria-busy')==='true'));
    await page.evaluate(()=>document.fonts.ready);
    if(name==='calendar')await page.getByRole('button',{name:'Today',exact:true}).click();
    await page.screenshot({path:join(folder,`${name}-${device}.png`),fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} overflow at ${width}`);
   }
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,phase,folder}));
} catch(error){console.error(error);console.error(logs.slice(-4000));process.exitCode=1;}
finally{await browser?.close();children.forEach(child=>child.kill('SIGTERM'));rmSync(temp,{recursive:true,force:true});}
