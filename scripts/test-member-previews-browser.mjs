import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegressionContext } from './browser-context.mjs';

const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const directory = mkdtempSync(join(tmpdir(), 'zawana-member-previews-'));
const artifacts = join(directory, 'artifacts'); mkdirSync(artifacts);
const portServer = createServer();
await new Promise(resolve => portServer.listen(0, '127.0.0.1', resolve));
const port = portServer.address().port;
await new Promise(resolve => portServer.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const ui = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: root,
  env: { ...process.env, VITE_AUTH_MODE: 'database', VITE_API_URL: `${origin}/api` },
  stdio: 'ignore',
});
const errors = [], mutations = [], results = [];
let browser, activePage;
try {
  let ready = false;
  for (let attempt = 0; attempt < 160; attempt++) {
    if (ui.exitCode !== null) throw new Error('Isolated preview UI exited before readiness.');
    if (await fetch(origin).then(response => response.ok).catch(() => false)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Isolated preview UI must become ready.');
  const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  for (const width of [390, 1440]) {
    const user = { id: `preview-member-${width}`, name: 'Synthetic Preview Member', email: 'preview@example.invalid', phone: '09123456789', role: 'member', membership: null, avatar: null };
    const context = await createRegressionContext(browser, { viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addInitScript(userId => {
      localStorage.setItem('zawana_access_token', 'synthetic-preview-access-token');
      sessionStorage.setItem(`zawana-alert-prompt:${userId}`, 'dismissed');
    }, user.id);
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      // All API data is synthetic. External providers/assets are never contacted.
      if (url.origin !== origin) return route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (!['GET', 'HEAD'].includes(request.method())) {
        mutations.push({ method: request.method(), path: url.pathname });
        return route.fulfill({ status: 400, json: { message: 'Preview tests must not send mutations.' } });
      }
      if (url.pathname === '/api/notifications/events') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': synthetic preview stream\n\n' });
      let value = [];
      if (url.pathname === '/api/health') value = { ok: true, service: 'zawana-api' };
      else if (url.pathname === '/api/auth/me') value = user;
      else if (url.pathname === '/api/notifications/push/config') value = { configured: false, publicKey: null };
      else if (url.searchParams.has('page')) value = { data: [], unreadCount: 0, pagination: { page: 1, limit: 100, total: 0, totalPages: 1 }, dateCounts: { all: 0, today: 0, yesterday: 0, upcoming: 0 } };
      return route.fulfill({ status: 200, json: value });
    });
    const page = await context.newPage();
    activePage = page;
    page.on('pageerror', error => errors.push(error.message));
    const open = async (path, title) => {
      await page.goto(origin + path);
      await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
      const notice = page.getByRole('dialog', { name: 'Notice: Website Under Testing', exact: true });
      if (await notice.isVisible()) await notice.getByRole('button', { name: 'I understand', exact: true }).click();
      await page.getByRole('complementary', { name: 'Service preview', exact: true }).waitFor();
    };
    const capture = async name => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} fits ${width}px`);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: join(artifacts, `${name}-${width}.png`), fullPage: true });
      results.push({ page: name, width });
    };

    await open('/classes', 'Classes');
    assert.match(await page.locator('main').innerText(), /no reservation or waitlist request is sent/i);
    await page.getByRole('button', { name: 'Preview class', exact: true }).first().scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Preview class', exact: true }).first().click();
    assert.equal(await page.getByRole('button', { name: 'Selected in preview', exact: true }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Booked', exact: true }).count(), 0);
    await capture('classes');

    await open('/training', 'Training program');
    await page.getByRole('button', { name: 'Mark preview', exact: true }).first().scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Mark preview', exact: true }).first().click();
    assert.equal(await page.getByRole('button', { name: 'Preview done', exact: true }).count(), 1);
    await page.getByRole('button', { name: 'Preview done', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Preview done', exact: true }).count(), 0);
    assert.equal(await page.getByText('Sample plan', { exact: true }).count(), 1);
    await capture('training');

    await open('/store', 'Zawana store');
    await page.getByRole('button', { name: 'Add to preview', exact: true }).first().scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Add to preview', exact: true }).first().click();
    await page.getByText('1 item in preview basket', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Add to preview', exact: true }).first().click();
    await page.getByText('2 items in preview basket', { exact: true }).waitFor();
    assert.match(await page.locator('main').innerText(), /does not place an order or reserve stock/i);
    await capture('store');
    await page.getByRole('link', { name: 'Back to the arena', exact: true }).click();
    await page.waitForURL(origin + '/');
    await page.locator('#public-main').waitFor();
    await page.waitForFunction(async () => (await import('/src/pwa/activity.ts')).updateBlockedReason() === '');
    await page.goBack();
    await page.getByRole('heading', { name: 'Zawana store', exact: true, level: 1 }).waitFor();
    await page.getByText('0 items in preview basket', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Add to preview', exact: true }).first().click();
    await open('/store', 'Zawana store');
    await page.getByText('0 items in preview basket', { exact: true }).waitFor();

    await open('/revive', 'Revive Clinic');
    await page.getByRole('button', { name: 'Preview service', exact: true }).first().scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Preview service', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Preview Sports Massage', exact: true }).waitFor();
    await page.getByLabel('Date', { exact: true }).fill('2099-06-01');
    await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Synthetic preview note');
    await page.getByRole('button', { name: 'Save preview appointment', exact: true }).click();
    await page.getByText('Preview appointment saved', { exact: true }).waitFor();
    await page.getByText('Saved for this preview only. No request was sent to Revive Clinic.', { exact: true }).waitFor();
    const drafts = page.locator('.zawana-card').filter({ has: page.getByRole('heading', { name: 'Preview recovery plans', exact: true }) });
    assert.equal(await drafts.getByText('Sports Massage', { exact: true }).count(), 1);
    assert.equal(await drafts.getByText('Preview only', { exact: true }).count(), 1);
    assert.doesNotMatch(await page.locator('main').innerText(), /Booking request submitted|Revive Clinic will confirm|Awaiting confirmation/);
    await capture('revive');
    await open('/revive', 'Revive Clinic');
    assert.equal(await page.getByRole('heading', { name: 'Preview recovery plans', exact: true }).count(), 0);
    await context.close();
  }
  assert.deepEqual(mutations, [], 'Preview actions must not send mutating API requests.');
  assert.deepEqual(errors, [], 'Preview pages must not throw browser errors.');
  const summary = { ok: true, results, mutations, errors, artifacts };
  writeFileSync(join(directory, 'result.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    await activePage.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
    writeFileSync(join(directory, 'failure-state.json'), JSON.stringify(await activePage.evaluate(() => ({
      url: location.href,
      text: document.body.innerText,
      dialogs: [...document.querySelectorAll('dialog')].map(dialog => ({ open: dialog.open, text: dialog.innerText })),
      inert: [...document.querySelectorAll('[inert]')].map(element => element.className),
    })).catch(() => null), null, 2));
  }
  console.error(JSON.stringify({ ok: false, error: error.message, errors, mutations, artifacts }));
  throw error;
} finally {
  await browser?.close();
  if (ui.exitCode === null && ui.signalCode === null) {
    const stopped = new Promise(resolve => ui.once('close', resolve));
    ui.kill(); await stopped;
  }
}
