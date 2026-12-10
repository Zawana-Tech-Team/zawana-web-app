import { createRegressionContext } from "./browser-context.mjs";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  mkdirSync,
  existsSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { createServer } from "node:net";

const require = createRequire(
  new URL("../tooling/gym/package.json", import.meta.url),
);
const { chromium } = require("playwright");
const root = resolve(new URL("..", import.meta.url).pathname);
const temp = mkdtempSync(join(tmpdir(), "zawana-private-browser-"));
const artifacts =
  process.env.PRIVATE_QA_ARTIFACT_DIR || join(temp, "artifacts");
mkdirSync(artifacts, { recursive: true });
const freePort = async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
};
const apiPort = await freePort(),
  uiPort = await freePort();
const ui = `http://127.0.0.1:${uiPort}`,
  api = `http://127.0.0.1:${apiPort}/api`;
const fixture = join(temp, "fixture.json"),
  database = join(temp, "qa.db");
writeFileSync(database, "");
const env = {
  ...process.env,
  DATABASE_URL: `file:${database}`,
  NODE_ENV: "test",
  AUTH_MODE: "database",
  JWT_SECRET: "content-qa-session-key-more-than-thirty-two-characters",
  PORT: String(apiPort),
  CLIENT_URL: ui,
  PUBLIC_API_URL: `http://127.0.0.1:${apiPort}`,
  VITE_API_URL: api,
  VITE_AUTH_MODE: "database",
  PRIVATE_QA_FIXTURE_PATH: fixture,
};
const children = [],
  errors = [],
  uploadedFiles = [];
let logs = "",
  browser;
const start = (bin, args, cwd) => {
  const child = spawn(bin, args, {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (data) => (logs += data));
  child.stderr.on("data", (data) => (logs += data));
  children.push(child);
};
const ready = async (url) => {
  for (let i = 0; i < 120; i++) {
    if (children.some((child) => child.exitCode !== null))
      throw new Error(logs);
    if (
      await fetch(url)
        .then((response) => response.ok)
        .catch(() => false)
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not become ready: ${logs}`);
};
try {
  execFileSync(
    join(root, "backend/node_modules/.bin/prisma"),
    ["migrate", "deploy"],
    { cwd: join(root, "backend"), env, stdio: "pipe" },
  );
  execFileSync(
    join(root, "backend/node_modules/.bin/tsx"),
    ["tests/private-course-browser-fixture.ts"],
    { cwd: join(root, "backend"), env, stdio: "pipe" },
  );
  const data = JSON.parse(readFileSync(fixture, "utf8"));
  start(
    join(root, "backend/node_modules/.bin/tsx"),
    ["src/server.ts"],
    join(root, "backend"),
  );
  start(
    join(root, "node_modules/.bin/vite"),
    ["--host", "127.0.0.1", "--port", String(uiPort), "--strictPort"],
    root,
  );
  await Promise.all([ready(`${api}/health`), ready(ui)]);
  const request = async (path, { token, body, method = "GET" } = {}) =>
    fetch(`${api}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({
    headless: true,
    ...(existsSync(chrome) ? { executablePath: chrome } : {}),
  });
  const context = await createRegressionContext(browser, {
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript(
    (token) => localStorage.setItem("zawana_access_token", token),
    data.coachToken,
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${ui}/coach/schedule`);
  await page
    .getByRole("heading", {
      name: "Coach schedule & availability",
      exact: true,
    })
    .waitFor();
  assert.equal(await page.getByRole('group',{name:'Filter activities',exact:true}).getByRole('button',{name:'Gym training',exact:true}).count(),0);
  await page.getByLabel("Calendar date", { exact: true }).fill(data.dates[0]);
  await page.getByRole("button", { name: "Week view", exact: true }).click();
  const slots = [840, 900].map(
    (start) =>
      `${data.dates[0]}, ${String(start / 60).padStart(2, "0")}:00–${String(start / 60 + 1).padStart(2, "0")}:00, available`,
  );
  for (const label of slots)
    await page.getByRole("button", { name: label, exact: true }).click();
  await page
    .getByRole("button", { name: "Block selected slots", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Block unavailable time",
    exact: true,
  });
  await dialog
    .getByLabel("Reason (optional)", { exact: true })
    .fill("Recovery break");
  await dialog
    .getByRole("button", { name: "Save availability", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Edit Blocked: Recovery break", exact: true })
    .first()
    .waitFor();
  const availability = await request(
    `/private-courses/availability?${new URLSearchParams({ courseId: data.course.id, coachId: data.coach.id, courtId: data.courts[0].id, date: data.dates[0], durationMinutes: "90" })}`,
    { token: data.token },
  );
  assert.equal(
    (await availability.json()).slots.find((s) => s.startMinute === 840)
      .available,
    false,
  );
  const memberContext = await createRegressionContext(browser, {
    viewport: { width: 1280, height: 900 },
  });
  await memberContext.addInitScript(
    (token) => localStorage.setItem("zawana_access_token", token),
    data.token,
  );
  const memberPage = await memberContext.newPage();
  memberPage.on("pageerror", (error) => errors.push(error.message));
  await memberPage.goto(`${ui}/private-course`);
  await memberPage
    .getByRole("button", { name: `Select ${data.course.title}`, exact: true })
    .click();
  await memberPage
    .getByRole("button", {
      name: `Select coach ${data.coach.name}`,
      exact: true,
    })
    .click();
  await memberPage
    .getByRole("button", { name: "Choose a date", exact: true })
    .click();
  const dateLabel = new Date(`${data.dates[0]}T12:00:00`).toLocaleDateString(
    "en-US",
    { month: "long", day: "numeric", year: "numeric" },
  );
  await memberPage
    .getByRole("button", { name: dateLabel, exact: true })
    .click();
  await memberPage
    .getByRole("button", { name: "Choose a court", exact: true })
    .click();
  await memberPage
    .getByRole("button", { name: /Court 1/ })
    .first()
    .click();
  const blockedSlot = memberPage.getByRole("button", {
    name: "Court 1, 2:00 PM — 3:30 PM, Coach unavailable",
    exact: true,
  });
  await blockedSlot.waitFor();
  assert.equal(await blockedSlot.isDisabled(), true);
  await memberPage.screenshot({
    path: join(artifacts, "member-blocked-coach.png"),
    fullPage: true,
  });
  await memberContext.close();
  await page.screenshot({
    path: join(artifacts, "coach-week-blocks.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Edit Blocked: Recovery break", exact: true })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove period", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Block unavailable time", exact: true })
    .click();
  const dayOff = page.getByRole("dialog");
  await dayOff.getByLabel("From date", { exact: true }).fill(data.dates[1]);
  await dayOff.getByLabel("Through date", { exact: true }).fill(data.dates[1]);
  await dayOff.getByLabel("Entire day · 06:00–22:00", { exact: true }).check();
  await dayOff.getByLabel("Reason (optional)", { exact: true }).fill("Day off");
  await dayOff
    .getByRole("button", { name: "Save availability", exact: true })
    .click();
  await dayOff.waitFor({ state: "hidden" });
  const blockedContext=await createRegressionContext(browser,{viewport:{width:1280,height:900}});
  await blockedContext.addInitScript(token=>localStorage.setItem('zawana_access_token',token),data.token);
  const datePage=await blockedContext.newPage();
  await datePage.goto(`${ui}/private-course`);
  await datePage.getByRole('button',{name:`Select ${data.course.title}`,exact:true}).click();
  await datePage.getByRole('button',{name:`Select coach ${data.coach.name}`,exact:true}).click();
  await datePage.getByRole('button',{name:'Choose a date',exact:true}).click();
  const offDayLabel=new Date(`${data.dates[1]}T12:00:00`).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
  await datePage.getByRole('group',{name:'Session dates',exact:true}).getByText('Unavailable',{exact:true}).first().waitFor();
  assert.equal(await datePage.getByRole('button',{name:offDayLabel,exact:true}).isDisabled(),true,'Off-duty date is disabled before court selection');
  await datePage.screenshot({path:join(artifacts,'member-off-duty-date.png'),fullPage:true});
  await blockedContext.close();

  await page
    .getByRole("button", { name: "Edit Off-duty: Day off", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  assert.equal(
    await page.locator(".coach-slot").count(),
    0,
    "Today has activities only, no empty time slots",
  );
  await page
    .getByRole("heading", { name: "No activities scheduled", exact: true })
    .waitFor();
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    // Responsive navigation can still be transitioning after the viewport event.
    // Persistent overflow still fails; inspect the settled layout as users see it.
    await page.waitForFunction(
      () => document.documentElement.scrollWidth <= innerWidth,
      null,
      { timeout: 5000 },
    );
    await page.screenshot({
      path: join(artifacts, `coach-today-${width}.png`),
      fullPage: true,
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      JSON.stringify(
        await page.evaluate(() =>
          [...document.querySelectorAll("main *")]
            .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
            .map((e) => ({
              tag: e.tagName,
              cls: e.className,
              right: e.getBoundingClientRect().right,
            }))
            .slice(0, 12),
        ),
      ),
    );
    await page.screenshot({
      path: join(artifacts, `coach-today-${width}.png`),
      fullPage: true,
    });
  }
  assert.deepEqual(errors, []);
  console.log(
    `PASS Coach multi-slot blocking, protected member availability, removal, full-day off-duty, Today activity list and responsive layouts. Artifacts: ${artifacts}`,
  );
} catch (error) {
  console.error(logs.slice(-5000));
  throw error;
} finally {
  await browser?.close();
  for (const child of children) child.kill("SIGTERM");
  rmSync(temp, { recursive: true, force: true });
}
