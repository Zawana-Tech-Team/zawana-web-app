import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { createRegressionContext } from './browser-context.mjs';

const require = createRequire(new URL('../tooling/gym/package.json', import.meta.url));
const { chromium } = require('playwright');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const origin = process.env.APP_SHOWCASE_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ headless: true, ...(existsSync(chrome) ? { executablePath: chrome } : {}) });
try {
  const context = await createRegressionContext(browser, { viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.addInitScript(() => {
    localStorage.setItem('zawana_access_token', 'showcase-demo-token');
    localStorage.setItem('zawana_language', 'en');
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-15T06:00:00Z'));
  // Development-module override only: no source change, real identity or live API.
  await page.route('**/src/services/authMode.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const databaseAuthMode = true;' }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const demo = { id: 'showcase-demo', name: 'Demo Member', email: 'demo@example.invalid', role: 'member', emailVerified: true, active: true, phone: null, avatar: null };
    const booking = { id: 'demo-booking', title: 'Court 02', kind: 'court', date: '2099-12-16', time: '6:00 PM — 7:00 PM', status: 'CONFIRMED', location: '2nd floor', court: { name: 'Court 02' } };
    const dashboard = { todayBookings: [], upcomingBookings: [booking], enrollments: [{ id: 'demo-package', studentName: 'Demo Member', categoryCode: 'SOCIAL', packageName: 'Social · 10 visits', status: 'active', startDate: '2026-01-01', expiryDate: '2099-12-31', sessionsRemaining: 8, sessionsTotal: 10 }], requestCount: 0, requestLink: null, notifications: [] };
    dashboard.packages = ['Foundation', 'Social', 'Pathway'].map((name, i) => ({ id: `demo-offer-${i}`, title: `${name} · 10 visits`, status: 'active', sessions: 10, validity: 30, price: 100000, description: 'A little more time for your game.', category: { name, code: name.toUpperCase(), active: true } }));
    dashboard.purchases = [];
    const courts = Array.from({ length: 7 }, (_, i) => ({ id: `demo-court-${i + 1}`, name: `Court ${i + 1}`, floor: i < 4 ? '2nd floor' : '6th floor', surface: i < 4 ? 'Green' : 'Red', status: 'available', price: 20000 }));
    const privateCoach = { id: 'demo-coach', name: 'Demo Coach', specialty: 'Footwork & technique', status: 'active', user: { name: 'Demo Coach', active: true, role: 'coach' } };
    const privateCourses = [{ id: 'demo-private', title: 'Individual footwork', description: 'Personal badminton coaching, built around your game.', price: 50000, duration: 60, status: 'active', coaches: [privateCoach] }, { id: 'demo-private-two', title: 'Technique foundations', description: 'Build confidence in every rally.', price: 50000, duration: 60, status: 'active', coaches: [privateCoach] }];
    const attendance = { records: [2, 5, 9, 12, 15].map(day => ({ id: `demo-visit-${day}`, kind: 'badminton', name: 'Demo Member', memberId: 'showcase-demo', date: `2026-12-${String(day).padStart(2, '0')}`, time: '8:00 AM — 9:00 AM', title: 'Social · 10 visits', status: 'present', categoryCode: 'SOCIAL', checkedInAt: `2026-12-${String(day).padStart(2, '0')}T01:30:00Z`, package: { name: 'Social · 10 visits' } })) };
    const body = path.endsWith('/auth/me') || path.endsWith('/profile') ? demo
      : path.endsWith('/member/dashboard') ? dashboard
      : path.endsWith('/month-availability') ? { courts, bookings: [], blocks: [], holidays: [], overrides: [] }
      : path.endsWith('/attendance') ? attendance
      : path.endsWith('/private-courses') ? privateCourses
      : path.endsWith('/courts') ? courts
      : path.endsWith('/notifications/push/config') ? { configured: false }
      : path.endsWith('/health') ? { ok: true, service: 'zawana-api' } : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(`${origin}/member`);
  await page.getByRole('heading', { name: 'Hello, Demo' }).waitFor();
  await page.locator('.member-home-packages').waitFor();
  const notice = page.getByRole('dialog', { name: 'Notice: Website Under Testing', exact: true });
  if (await notice.isVisible()) await notice.getByRole('button', { name: 'I understand', exact: true }).click();
  await page.evaluate(() => document.fonts.ready);
  const screenshot = await page.screenshot();
  mkdirSync(resolve('public/apps'), { recursive: true });
  await sharp(screenshot).webp({ quality: 88 }).toFile(resolve('public/apps/web-dashboard.webp'));
  const capture = async (name) => {
    const notice = page.getByRole('dialog', { name: 'Notice: Website Under Testing', exact: true });
    if (await notice.isVisible()) await notice.getByRole('button', { name: 'I understand', exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sharp(await page.screenshot()).webp({ quality: 88 }).toFile(resolve(`public/apps/${name}.webp`));
  };
  await page.goto(`${origin}/book/court`);
  await page.getByRole('heading', { name: 'Make time to play.' }).waitFor();
  await page.getByRole('button', { name: /16.*Dec|Dec.*16/ }).click();
  await page.getByRole('button', { name: 'Choose courts', exact: true }).click();
  await page.getByRole('button', { name: /Court 2/ }).first().click();
  await capture('web-courts');
  await page.goto(`${origin}/membership`);
  await page.getByRole('button', { name: 'Package Store', exact: true }).click();
  await page.getByRole('heading', { name: 'Foundation · 10 visits', exact: true }).waitFor();
  await capture('web-packages');
  await page.goto(`${origin}/attendance`);
  await page.getByRole('heading', { name: 'Check-in history', exact: true }).waitFor();
  await page.locator('.member-attendance-visit').waitFor();
  await capture('web-attendance');
  await page.goto(`${origin}/private-course`);
  await page.getByRole('button', { name: 'Select coach Demo Coach', exact: true }).click();
  await page.getByRole('button', { name: 'Select Individual footwork', exact: true }).click();
  await capture('web-private-course');
  const mobileScreens = {
    'mobile-times': 'member-premium/booking-regression/rental-time.png',
    'mobile-court-plan': 'private-course-premium/court-390.png',
    'mobile-packages': 'membership/premium/active-390.png',
    'mobile-attendance': 'member-premium/booking-regression/attendance-calendar.png',
    'mobile-private-course': 'private-course-premium/review-390.png',
    'mobile-check-in': 'membership/android/check-in.png',
  };
  for (const [name, source] of Object.entries(mobileScreens)) {
    await sharp(resolve('../zawana-mobile-app/artifacts', source)).resize({ width: 390, withoutEnlargement: true }).webp({ quality: 88 }).toFile(resolve(`public/apps/${name}.webp`));
  }
  console.log('Captured five actual web feature screens with synthetic demonstration data; no live account used.');
} finally { await browser.close(); }
