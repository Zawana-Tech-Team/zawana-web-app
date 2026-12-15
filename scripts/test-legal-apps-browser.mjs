import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRegressionContext } from './browser-context.mjs';

const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const origin = process.env.LEGAL_APPS_QA_URL || 'http://127.0.0.1:5184';
const preview = process.env.LEGAL_APPS_QA_URL ? null : spawn('node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', '5184', '--strictPort'], { stdio: 'ignore' });
const failures = [], results = [], output = 'legal/previews';
let browser;
mkdirSync(output, { recursive: true });
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await fetch(origin).then(r => r.ok).catch(() => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ headless: true, ...(existsSync(chrome) ? { executablePath: chrome } : {}) });
  for (const width of [320, 390, 768, 1100, 1440]) {
    const context = await createRegressionContext(browser, { viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', error => failures.push(error.message));
    // Synthetic read-only API fixtures; no production API or writes involved.
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ status: path.endsWith('/auth/me') ? 401 : 200, json: path.endsWith('/health') ? { ok: true, service: 'zawana-api' } : [] });
    });
    for (const path of ['/apps/web', '/apps/mobile', '/privacy', '/terms', '/']) {
      await page.goto(origin + path);
      await page.locator('main h1').waitFor();
      const notice = page.getByRole('dialog', { name: 'Notice: Website Under Testing', exact: true });
      if (await notice.isVisible()) await notice.getByRole('button', { name: 'I understand', exact: true }).click();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('main h1').count(), 1, 'Exactly one main heading');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} fits ${width}px`);
      await page.locator('footer a[href="/privacy"]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('footer a[href="/terms"]').count(), 1);
      if (path.startsWith('/apps/')) {
        for (const image of await page.locator('.apps-device-stage img').all()) await image.evaluate(image => { image.loading = 'eager'; return image.decode(); });
        const featureButtons = page.getByRole('group', { name: 'Explore app features' }).getByRole('button');
        assert.equal(await featureButtons.count(), 4);
        const labels = await featureButtons.allTextContents();
        assert.deepEqual(labels.map(label => label.replace(/^0\d/, '').trim()), ['Court booking', 'Private course', 'Packages', 'Every visit']);
        assert.doesNotMatch(await page.locator('main').innerText(), /Coach workspace|Coach Portal|dedicated view for coaches/i);
        assert.equal(await page.locator('main img[src*="web-calendar"], main img[src*="mobile-calendar"]').count(), 0);
        assert.equal(await page.locator('.apps-hero h1 em').evaluate(element => getComputedStyle(element).fontStyle), 'normal');
        for (const [index, screen] of ['courts', 'private-course', 'packages', 'attendance'].entries()) {
          await featureButtons.nth(index).click();
          await page.locator(`.feature-web-screen img[src="/apps/web-${screen}.webp"]`).waitFor();
          assert.equal(await page.locator('.feature-selector button[aria-pressed="true"]').count(), 1);
          for (const image of await page.locator('#feature-preview img').all()) await image.evaluate(image => { image.loading = 'eager'; return image.decode(); });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Feature ${screen} fits ${width}px`);
          if (path === '/apps/web' && [390,1440].includes(width) && [0,1].includes(index)) {
            await page.locator('#app-features').screenshot({ path: `${output}/feature-${screen}-${width}.png`, style: '.website-development-notice, .public-skip { visibility: hidden !important; }' });
          }
        }
        await featureButtons.first().click();
        const journey = page.getByRole('group', { name: 'Private-course walkthrough' }).getByRole('button');
        for (const [index, direction] of ['YOU → COACH', 'COACH → YOU', 'YOUR NEXT STEP'].entries()) {
          await journey.nth(index).click();
          assert.equal(await page.locator('.journey-direction').innerText(), direction);
          assert.equal(await journey.nth(index).getAttribute('aria-pressed'), 'true');
        }
        assert.equal(await page.locator('.member-benefit-grid article').count(), 6);
        if (path === '/apps/web' && [390,1440].includes(width)) await page.locator('.member-journey').screenshot({ path: `${output}/member-flow-${width}.png`, style: '.website-development-notice, .public-skip { visibility: hidden !important; }' });
        for (const image of await page.locator('.app-platform-showcase img').all()) await image.evaluate(image => { image.loading = 'eager'; return image.decode(); });
        if ([390,1440].includes(width)) await page.locator('.app-platform-showcase').screenshot({ path: `${output}/platform-${path.endsWith('mobile') ? 'web' : 'mobile'}-${width}.png`, style: '.website-development-notice, .public-skip { visibility: hidden !important; }' });
        if (path.endsWith('mobile')) {
          assert.match(await page.locator('main').innerText(), /Mobile release coming soon/);
          assert.equal(await page.locator('main a[href*="apps.apple.com"], main a[href*="play.google.com"]').count(), 0);
        }
      } else if (path === '/privacy' || path === '/terms') {
        const source = readFileSync(`legal/${path === '/terms' ? 'TERMS-OF-SERVICE' : 'PRIVACY-POLICY'}.md`, 'utf8');
        const rendered = await page.locator('.legal-document').innerText();
        for (const paragraph of source.trim().split(/\n\s*\n/).slice(1)) {
          const text = paragraph.replace(/^## /, '').replace(/^- /gm, '').replace(/\s+/g, ' ');
          assert.ok(rendered.replace(/\s+/g, ' ').includes(text), `Source paragraph appears on ${path}`);
        }
        assert.ok(await page.locator('mark').count() > 0);
        const contents = page.getByRole('navigation', { name: 'On this page' });
        await contents.locator('a').first().click();
        assert.ok(await page.evaluate(() => !!document.getElementById(location.hash.slice(1))));
        assert.equal(await page.locator('main script').count(), 0);
      } else {
        await page.locator('#apps').scrollIntoViewIfNeeded();
        for (const image of await page.locator('#apps img').all()) await image.evaluate(image => { image.loading = 'eager'; return image.decode(); });
        assert.equal(await page.locator('#apps a[href="/apps/web"]').count(), 1);
        assert.equal(await page.locator('#apps a[href="/apps/mobile"]').count(), 1);
        for (const card of await page.locator('.app-preview-card').all()) {
          const copy = await card.locator('.app-preview-copy').boundingBox();
          const image = await card.locator('img').first().boundingBox();
          assert.ok(image.y >= copy.y + copy.height, `Screenshot does not cover app text at ${width}px`);
        }
      }
      if ([390, 1440].includes(width)) {
        await page.locator('main').evaluate(main => main.focus());
        if (path === '/') await page.locator('#apps').screenshot({ path: `${output}/home-apps-${width}.png`, style: '.website-development-notice, .public-skip { visibility: hidden !important; }' });
        else { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${output}/${path.slice(1).replaceAll('/', '-')}-${width}.png` }); }
      }
      results.push({ path, width, result: 'passed' });
    }
    await page.goto(origin + '/apps/web');
    await page.getByRole('navigation', { name: 'App platform' }).getByRole('link', { name: /Mobile app/ }).click();
    assert.ok(page.url().endsWith('/apps/mobile'));
    await page.locator('.apps-hero--mobile h1').waitFor();
    await context.close();
  }
  const context = await createRegressionContext(browser, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', error => failures.push(error.message));
  for (const [alias, canonical] of [['/privacy-policy', '/privacy'], ['/terms-and-conditions', '/terms'], ['/apps', '/apps']]) {
    await page.goto(origin + alias);
    await page.locator('main h1').waitFor();
    assert.equal(new URL(page.url()).pathname, canonical);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin + '/apps/web');
  const keyboardFeatures = page.getByRole('group', { name: 'Explore app features' }).getByRole('button');
  await keyboardFeatures.first().focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.locator('.feature-web-screen img[src="/apps/web-private-course.webp"]').waitFor();
  assert.equal(await keyboardFeatures.nth(1).getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(() => {
    const preview = document.querySelector('.feature-screen-composition');
    return preview && getComputedStyle(preview).opacity === '1';
  });
  await page.getByRole('button', { name: 'Play walkthrough', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.journey-direction')?.textContent === 'COACH → YOU');
  await page.getByRole('button', { name: 'Pause walkthrough', exact: true }).click();
  assert.equal(await page.locator('.journey-direction').innerText(), 'COACH → YOU');
  await context.close();
  assert.deepEqual(failures, [], 'No browser runtime exceptions');
  writeFileSync(`${output}/verification.json`, JSON.stringify({ results, featureSelections: 40, featureImages: 'decoded successfully', keyboardAndMotion: 'passed', memberFlow: 'passed', memberOnlyAdvertising: 'passed', aliases: 'passed', platformNavigation: 'passed', sourceParity: 'passed', runtimeErrors: failures }, null, 2) + '\n');
  console.log(`Passed ${results.length} production-page/viewport checks, 40 feature selections with image decoding, keyboard/motion checks, legal source parity, platform navigation and aliases. No runtime exceptions.`);
} finally { await browser?.close(); preview?.kill(); }
