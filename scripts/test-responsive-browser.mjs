import { createRegressionContext } from './browser-context.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';

const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const root = resolve(new URL('..', import.meta.url).pathname);
const artifacts = process.env.RESPONSIVE_QA_ARTIFACT_DIR || mkdtempSync(join(tmpdir(), 'zawana-responsive-qa-'));
mkdirSync(artifacts,{recursive:true});
const socket = createServer();
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const url = process.env.RESPONSIVE_QA_URL || `http://127.0.0.1:${port}`;
const errors = [], results = [];
let browser, child;
const noOverflow = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal page overflow');
const ready = async page => {
  await page.locator('.photography-hero-image img').waitFor();
  await page.locator('.photography-hero-image img').evaluate(image=>image.decode());
  // Capture the resting composition rather than a partially clipped text reveal.
  await page.locator('.photography-hero h1').evaluate(async heading => {
    await document.fonts.ready;
    await Promise.all(heading.getAnimations({ subtree: true }).map(animation => animation.finished));
  });
};
try {
  if (!process.env.RESPONSIVE_QA_URL) child = spawn(join(root, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then(response => response.ok).catch(() => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'], ...(process.env.RESPONSIVE_BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.RESPONSIVE_BROWSER_EXECUTABLE_PATH } : existsSync(chrome) ? { executablePath: chrome } : {}) });
  const createPage = async (width, height) => {
    const context = await createRegressionContext(browser, { viewport: { width, height }, reducedMotion: 'no-preference', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const content = [{ id: 'qa-story', title: 'QA community story with a longer headline that needs to wrap', description: 'Browser-only content used to check the responsive story layout.', image: '/facilities/court.webp', googleFormLink: '', status: 'published', publishDate: '2026-10-19' }];
      return route.fulfill({ status: path.endsWith('/auth/me') ? 401 : 200, contentType: 'application/json', body: JSON.stringify(path.endsWith('/content') ? content : []) });
    });
    return page;
  };
  const viewports = process.env.RESPONSIVE_QA_VIEWPORTS ? JSON.parse(process.env.RESPONSIVE_QA_VIEWPORTS) : [[320,568],[320,640],[360,640],[375,667],[390,844],[414,736],[480,640],[600,650],[600,800],[767,701],[768,650],[768,1024],[1024,700],[1024,701],[1024,768],[1280,720],[1366,650],[1366,768],[1440,900],[1920,1080],[844,390],[915,412]];
  for (const [width, height] of viewports) {
    const page = await createPage(width, height);
    await page.goto(url); await ready(page); await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('canvas, .cinematic-journey').count(), 0, 'Homepage contains no 3D renderer');
    const hero = page.getByRole('heading', { level: 1 });
    const bounds = await hero.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, 'Hero heading fits');
    assert.equal(await page.locator('.photography-primary').getAttribute('href'), '#ecosystem');
    assert.equal(await page.locator('.photography-hero-image img').getAttribute('loading'), 'eager');
    assert.equal(await page.locator('.facility-gallery img').first().getAttribute('loading'), 'lazy');
    await page.screenshot({path:join(artifacts,`${width}-${height}-photography.png`)});
    await noOverflow(page);
    await page.locator('#ecosystem').scrollIntoViewIfNeeded();
    await page.getByRole('tab', { name: /ZAWANA CAFE/ }).click();
    if (width <= 767) {
      await page.waitForFunction(() => {
        const button = document.querySelector('.campaign-services__menu [aria-selected="true"]'), menu = button.parentElement.getBoundingClientRect(), rect = button.getBoundingClientRect();
        return rect.left >= menu.left - 1 && rect.right <= menu.right + 1;
      });
    }
    const sectionColors = await page.evaluate(() => ({ hero: getComputedStyle(document.querySelector('.photography-hero')).backgroundColor, accent: getComputedStyle(document.querySelector('.photography-hero h1 em')).color }));
    assert.deepEqual(sectionColors, { hero: 'rgb(6, 13, 27)', accent: 'rgb(196, 175, 73)' });
    const serviceImage = page.locator('.campaign-service-panel__image img');
    await serviceImage.scrollIntoViewIfNeeded();
    await serviceImage.evaluate(image => image.decode());
    assert.ok(await serviceImage.evaluate(image => image.naturalWidth > 0), 'Selected facility photograph loads');
    await page.screenshot({ path: join(artifacts, `${width}-${height}-services.png`) });
    await page.locator('.public-footer').scrollIntoViewIfNeeded(); await noOverflow(page);
    if (width < 1100) {
      await page.getByRole('button', { name: 'Open menu', exact: true }).click();
      const menu = page.getByRole('dialog');
      await menu.evaluate(element => { element.scrollTop = element.scrollHeight; });
      const close = await menu.getByRole('button', { name: 'Close menu', exact: true }).boundingBox();
      assert.ok(close.y >= 0 && close.y + close.height <= height, 'Menu close remains visible while scrolling');
      await page.keyboard.press('Escape'); await menu.waitFor({ state: 'hidden' });
    }
    results.push({ width, height, photography: true });
    console.log(`PASS ${width}×${height}: photography, controls, services, menu, footer and brand blue/yellow theme`);
    await page.context().close();
  }
  const partners = await createPage(1440, 900);
  await partners.goto(url); await ready(partners);
  const strip = partners.locator('.partners-marquee'), track = partners.locator('.partners-marquee-track');
  await strip.scrollIntoViewIfNeeded(); await partners.mouse.move(0,0);
  const before = await track.evaluate(element => getComputedStyle(element).transform);
  await partners.waitForFunction(previous => getComputedStyle(document.querySelector('.partners-marquee-track')).transform !== previous, before);
  assert.equal(await strip.getByRole('link').count(),4,'Partner links are not duplicated for keyboard users');
  await strip.hover();assert.equal(await track.evaluate(element=>getComputedStyle(element).animationPlayState),'paused');
  await partners.mouse.move(0,0);
  await partners.getByRole('button',{name:'Pause partner logos',exact:true}).click();
  assert.equal(await track.evaluate(element=>getComputedStyle(element).animationPlayState),'paused');
  await partners.getByRole('button',{name:'Resume partner logos',exact:true}).click();
  assert.equal(await track.evaluate(element=>getComputedStyle(element).animationPlayState),'running');
  await partners.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await track.evaluate(element=>getComputedStyle(element).animationName),'none');
  assert.equal(await partners.locator('.partners-marquee-group[aria-hidden=true]').isVisible(),false);
  await noOverflow(partners);
  console.log('PASS Partner logos slide, pause on hover/control, retain four links and respect reduced motion');
  await partners.context().close();
  const lowPower = await createPage(1366, 650);
  await lowPower.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 });
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 });
  });
  await lowPower.goto(url);
  await ready(lowPower);
  assert.equal(await lowPower.locator('canvas').count(), 0);
  const reduced = await createPage(1366, 650);
  await reduced.emulateMedia({ reducedMotion: 'reduce' });
  await reduced.goto(url);
  await ready(reduced);
  console.log('PASS Low-power and reduced-motion layouts use real photography without WebGL');
  await lowPower.context().close(); await reduced.context().close();
  const rotation = await createPage(390, 844);
  await rotation.goto(url); await ready(rotation);
  await rotation.getByRole('tab', { name: /ZAWANA CAFE/ }).click();
  for (const viewport of [{ width: 600, height: 800 }, { width: 1024, height: 768 }, { width: 360, height: 640 }]) {
    await rotation.setViewportSize(viewport);
    await rotation.waitForTimeout(200);
    await rotation.getByRole('tab', { name: /ZAWANA CAFE/ }).waitFor();
    if (viewport.width < 768) assert.ok(await rotation.getByRole('tab', { name: /ZAWANA CAFE/ }).evaluate(button => { const box = button.getBoundingClientRect(), menu = button.parentElement.getBoundingClientRect(); return box.left >= menu.left - 1 && box.right <= menu.right + 1; }));
  }
  await rotation.setViewportSize({ width: 844, height: 390 });
  await ready(rotation);
  await rotation.setViewportSize({ width: 390, height: 844 }); await ready(rotation);
  assert.equal(await rotation.locator('canvas').count(), 0);
  console.log('PASS Orientation changes and selected service preservation');
  assert.deepEqual(errors, []);
  writeFileSync(join(artifacts, 'report.json'), JSON.stringify({ results, errors, limits: 'Desktop Chrome viewport emulation; public API content uses browser-only fixtures.' }, null, 2));
  console.log(`Screenshots and report: ${artifacts}`);
} finally {
  await browser?.close();
  if (child) { child.kill('SIGTERM'); if (child.exitCode === null) await new Promise(resolve => child.once('exit', resolve)); }
}
