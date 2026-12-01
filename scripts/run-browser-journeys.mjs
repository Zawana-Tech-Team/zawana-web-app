import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserJourneys } from './browser-journeys.mjs';

if (process.argv.includes('--list')) {
  console.log(browserJourneys.map(args => args.join(' ')).join('\n'));
} else {
  const results = [];
  let interrupted = false;
  const grouped = process.platform !== 'win32';
  for (const args of browserJourneys) {
    console.log(`\nBrowser journey: ${args.join(' ')}`);
    const started = Date.now();
    const cacheDir = mkdtempSync(join(tmpdir(), 'zawana-vite-journey-'));
    const child = spawn(process.execPath, args, { stdio: 'inherit', detached: grouped, env: { ...process.env, ZAWANA_VITE_CACHE_DIR: cacheDir } });
    let timedOut = false;
    const stop = signal => {
      try { if (grouped) process.kill(-child.pid, signal); else child.kill(signal); } catch { /* Already exited. */ }
    };
    let forceTimer;
    const timer = setTimeout(() => {
      timedOut = true;
      stop('SIGTERM');
      forceTimer = setTimeout(() => stop('SIGKILL'), 5000);
    }, 300000);
    const interrupt = () => {
      interrupted = true;
      clearTimeout(timer);
      stop('SIGTERM');
      forceTimer = setTimeout(() => stop('SIGKILL'), 5000);
    };
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', interrupt);
    const outcome = await new Promise(resolve => {
      child.once('error', error => resolve({ status: null, error: error.message }));
      child.once('exit', (status, signal) => resolve({ status, signal }));
    });
    clearTimeout(timer);
    clearTimeout(forceTimer);
    try { rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* A closing browser fixture may still hold a cache file on Windows. */ }
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
    results.push({ command: args, ...outcome, timedOut, durationMs: Date.now() - started });
    mkdirSync('artifacts', { recursive: true });
    writeFileSync('artifacts/browser-journeys.json', JSON.stringify(results, null, 2) + '\n');
    if (interrupted) break;
  }
  const failed = results.filter(result => result.status !== 0 || result.timedOut);
  console.log(`\nBrowser journeys: ${results.length - failed.length}/${results.length} passed.`);
  for (const result of failed) console.error(`FAILED: ${result.command.join(' ')}`);
  process.exitCode = interrupted ? 130 : failed.length ? 1 : 0;
}
