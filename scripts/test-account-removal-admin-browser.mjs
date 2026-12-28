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
const directory = mkdtempSync(join(tmpdir(), 'zawana-account-removal-admin-'));
const artifacts = join(directory, 'artifacts'); mkdirSync(artifacts);
const freePort = createServer();
await new Promise(resolve => freePort.listen(0, '127.0.0.1', resolve));
const port = freePort.address().port;
await new Promise(resolve => freePort.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: root, env: { ...process.env, VITE_AUTH_MODE: 'database', VITE_API_URL: `${origin}/api` }, stdio: 'ignore',
});
let browser;
const errors = [], unexpectedMutations = [], results = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 160; attempt++) {
    if (child.exitCode !== null) throw new Error('Isolated account-removal UI exited before readiness.');
    if (await fetch(origin).then(response => response.ok).catch(() => false)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  for (const width of [390, 1440]) {
    const user = { id: 'synthetic-removal-admin', role: 'admin', name: 'Synthetic Administrator', email: 'admin@example.invalid', avatar: null, phone: '09123456789' };
    const first = { id: 'requested-account-a', role: 'member', requestedAt: '2026-12-16T00:00:00.000Z', status: 'pending' };
    const second = { ...first, id: 'requested-account-b', role: 'coach' }, third = { ...first, id: 'requested-account-c', role: 'badminton_fo' };
    let completed = false, listMode = 'normal', retryMode = 'pending', reads = 0;
    const mutations = [];
    const context = await createRegressionContext(browser, { viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addInitScript(id => {
      localStorage.setItem('zawana_access_token', 'synthetic-admin-token');
      localStorage.setItem('zawana_language', 'en');
      sessionStorage.setItem(`zawana-alert-prompt:${id}`, 'dismissed');
    }, user.id);
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (request.method() === 'POST' && url.pathname === `/api/auth/account-deletions/${first.id}/retry`) {
        assert.deepEqual(request.postDataJSON(), {});
        mutations.push(url.pathname);
        if (retryMode === 'malformed') return route.fulfill({ status: 200, json: { deleted: false } });
        if (retryMode === 'pending') return route.fulfill({ status: 202, json: { deleted: true, cleanupPending: true } });
        completed = true;
        return route.fulfill({ status: 200, json: { deleted: true, cleanupPending: false } });
      }
      if (!['GET', 'HEAD'].includes(request.method())) {
        unexpectedMutations.push({ method: request.method(), path: url.pathname });
        return route.fulfill({ status: 400, json: { message: 'Unexpected mutation in mocked UI test.' } });
      }
      if (url.pathname === '/api/auth/account-deletions') {
        reads++;
        if (listMode === 'recent') return route.fulfill({ status: 403, json: { code: 'RECENT_AUTH_REQUIRED', message: 'Sign in again before changing account security.' } });
        if (listMode === 'malformed') return route.fulfill({ status: 200, json: { data: [{ id: '', role: 'member' }], nextCursor: null } });
        const data = url.searchParams.get('after') === second.id ? [third] : completed ? [second] : [first, second];
        return route.fulfill({ status: 200, json: { data: data.map(row => ({ ...row, reservedUid: 'DO_NOT_DISPLAY_UID', originalEmail: 'do-not-display@example.invalid' })), nextCursor: url.searchParams.has('after') ? null : second.id } });
      }
      if (url.pathname === '/api/notifications/events') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': synthetic stream\n\n' });
      let value = [];
      if (url.pathname === '/api/auth/me') value = user;
      else if (url.pathname === '/api/health') value = { ok: true, service: 'zawana-api' };
      else if (url.pathname === '/api/notifications/push/config') value = { configured: false, publicKey: null };
      else if (url.searchParams.has('page')) value = { data: [], unreadCount: 0, pagination: { page: 1, limit: 100, total: 0, totalPages: 1 }, dateCounts: { all: 0, today: 0, yesterday: 0, upcoming: 0 } };
      return route.fulfill({ status: 200, json: value });
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/admin/users`);
    await page.getByRole('heading', { name: 'Users', exact: true, level: 1 }).waitFor();
    const panel = page.getByRole('region', { name: 'Pending requested removals', exact: true });
    const row = id => panel.getByRole('article', { name: `Pending account removal ${id}`, exact: true });
    const refresh = panel.getByRole('button', { name: 'Refresh pending removals', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Finish requested removal?', exact: true });
    const capture = async name => {
      await page.evaluate(async () => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        window.scrollTo({ top: 0, behavior: 'instant' });
        await new Promise(resolve => requestAnimationFrame(resolve));
      });
      await page.screenshot({ path: join(artifacts, `${name}-${width}.png`), fullPage: true });
    };
    await row(first.id).waitFor();
    const text = await panel.innerText();
    assert(!text.includes('DO_NOT_DISPLAY_UID')); assert(!text.includes('do-not-display@example.invalid'));
    assert.match(text, /already closed at their users/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `List fits ${width}px`);
    await panel.scrollIntoViewIfNeeded(); await capture('pending-list');
    await page.waitForTimeout(400);
    const stableReads = reads; await page.waitForTimeout(1100); assert.equal(reads, stableReads, 'List does not poll');
    await panel.getByRole('button', { name: 'Next removals', exact: true }).click(); await row(third.id).waitFor();
    assert.equal(await panel.getByRole('button', { name: 'Next removals', exact: true }).isDisabled(), true);
    await panel.getByRole('button', { name: 'Previous removals', exact: true }).click(); await row(first.id).waitFor();
    await row(first.id).getByRole('button', { name: `Finish requested removal ${first.id}`, exact: true }).click();
    await dialog.waitFor(); assert.match(await dialog.innerText(), /does not start a new account removal/);
    assert.match(await dialog.innerText(), /history is retained/);
    assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), `Confirmation fits ${width}px`);
    await capture('pending-confirmation');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); assert.equal(mutations.length, 0);
    await row(first.id).getByRole('button', { name: `Finish requested removal ${first.id}`, exact: true }).click();
    await dialog.getByRole('button', { name: 'Finish requested removal', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await panel.getByText('Identity cleanup is still pending. The account remains closed.', { exact: true }).waitFor();
    assert.equal(mutations.length, 1); await row(first.id).waitFor();
    listMode = 'recent'; await refresh.click();
    await panel.getByRole('alert').filter({ hasText: 'Sign in again to view or finish account removals' }).waitFor();
    assert.equal(await panel.getByRole('article').count(), 0);
    listMode = 'malformed'; await refresh.click();
    await panel.getByRole('alert').filter({ hasText: 'Pending removals could not be read' }).waitFor();
    listMode = 'normal'; await refresh.click(); await row(first.id).waitFor();
    retryMode = 'malformed';
    await row(first.id).getByRole('button', { name: `Finish requested removal ${first.id}`, exact: true }).click();
    await dialog.getByRole('button', { name: 'Finish requested removal', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'Refresh the list before trying again' }).waitFor();
    assert.equal(mutations.length, 2); await page.waitForTimeout(300); assert.equal(mutations.length, 2, 'Malformed results do not replay the action');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await refresh.click(); await row(first.id).waitFor(); retryMode = 'complete';
    await row(first.id).getByRole('button', { name: `Finish requested removal ${first.id}`, exact: true }).click();
    await dialog.getByRole('button', { name: 'Finish requested removal', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText('Requested identity cleanup completed. Existing history is retained.', { exact: true }).waitFor();
    await row(first.id).waitFor({ state: 'hidden' }); await row(second.id).waitFor();
    assert.equal(mutations.length, 3);
    results.push({ width, pendingStatus: true, explicitConfirmation: true, pagination: true, recentSessionError: true, malformedResponses: true, noReplay: true, noPolling: true });
    await context.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(unexpectedMutations, []);
  writeFileSync(join(artifacts, 'verification.json'), JSON.stringify({ results, errors, unexpectedMutations }, null, 2));
  process.stdout.write(`${JSON.stringify({ status: 'PASS', artifacts, results })}\n`);
} finally {
  await browser?.close();
  if (child.exitCode === null && child.signalCode === null) {
    const closed = new Promise(resolve => child.once('close', resolve)); child.kill(); await closed;
  }
}
