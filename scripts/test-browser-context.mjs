import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createRegressionContext } from './browser-context.mjs';
const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const context = await createRegressionContext(browser);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.setContent(`<aside role="complementary" aria-label="Enable notifications"><button onclick="this.parentElement.remove()">Not now</button></aside>
    <div role="dialog" aria-label="Booking review" style="position:fixed;inset:0;background:white;z-index:2"><button onclick="this.parentElement.remove()">Close booking</button></div>
    <button id="continue">Continue</button>`);
  await page.getByRole('button', { name: 'Close booking', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  assert.equal(await page.getByRole('complementary').count(), 0);
  await page.setContent(`<div role="dialog" aria-label="Notice: Website Under Testing"><button onclick="this.parentElement.remove()">I understand</button></div><button>Continue</button>`);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  console.log('PASS notice acknowledgement and deferred notification dismissal preserve booking dialogs');
} finally { await browser.close(); }
