import test from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assertEmptyManualPaymentPostgres, createManualPaymentTestTarget } from './helpers/manualPaymentDatabase.js';

test('manual payment SQLite databases are fresh, private and never caller-selected', () => {
  const first = createManualPaymentTestTarget(), second = createManualPaymentTestTarget();
  try {
    assert.equal(first.postgres, false);
    assert.notEqual(first.directory, second.directory);
    assert.equal(lstatSync(first.url.slice(5)).isFile(), true);
    assert.equal(lstatSync(first.url.slice(5)).isSymbolicLink(), false);
    assert.equal(lstatSync(first.url.slice(5)).mode & 0o777, 0o600);
    writeFileSync(first.url.slice(5), 'synthetic existing data');
    assert.throws(() => createManualPaymentTestTarget(first.url), /fresh loopback/);
    assert.equal(readFileSync(first.url.slice(5), 'utf8'), 'synthetic existing data');
    assert.equal(readFileSync(second.url.slice(5), 'utf8'), '');
  } finally {
    rmSync(first.directory!, { recursive: true, force: true });
    rmSync(second.directory!, { recursive: true, force: true });
  }
});

test('manual payment file overrides cannot follow a symlink or create a selected file', () => {
  const directory = mkdtempSync(join(tmpdir(), 'zawana-manual-guard-'));
  try {
    const existing = join(directory, 'existing.db'), link = join(directory, 'link.db'), missing = join(directory, 'missing.db');
    writeFileSync(existing, 'synthetic protected bytes');
    symlinkSync(existing, link);
    for (const file of [existing, link, missing]) assert.throws(() => createManualPaymentTestTarget(`file:${file}`), /fresh loopback/);
    assert.equal(readFileSync(existing, 'utf8'), 'synthetic protected bytes');
    assert.throws(() => lstatSync(missing), { code: 'ENOENT' });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('manual payment PostgreSQL overrides reject remote, ambiguous and rerouted targets before connecting', () => {
  const rejected = [
    '', 'not-a-url', 'https://localhost/manual_qa_guard',
    'postgresql://qa@production.example/manual_qa_guard',
    'postgresql://qa@127.0.0.2/manual_qa_guard',
    'postgresql://qa@localhost/production', 'postgresql://qa@localhost/manual_qa_',
    'postgresql://qa@localhost/manual_qa_%67uard',
    'postgresql://qa@localhost/manual_qa_guard?schema=clinical',
    'postgresql://qa@localhost/manual_qa_guard?schema=public&schema=clinical',
    'postgresql://qa@localhost/manual_qa_guard?host=production.example',
    'postgresql://qa@localhost/manual_qa_guard?options=-csearch_path%3Dclinical',
    'postgresql://qa@localhost/manual_qa_guard?sslmode=disable&sslmode=require',
    'postgresql://qa@localhost/manual_qa_guard#production',
  ];
  for (const value of rejected) assert.throws(() => createManualPaymentTestTarget(value), /fresh (local|loopback)/);
  for (const value of [
    'postgresql://qa@127.0.0.1:5432/manual_qa_guard',
    'postgres://qa@localhost/manual_qa_guard?schema=public&sslmode=disable',
    'postgresql://qa@[::1]/manual_qa_guard_2026',
  ]) assert.deepEqual(createManualPaymentTestTarget(value), { url: value, postgres: true });
});

test('manual payment PostgreSQL metadata inspection fails closed before migration on occupied or unknown results', async () => {
  for (const result of [[{ inUse: true }], [], [{ inUse: null }], [{ inUse: 'false' }], [{ inUse: false }, { inUse: false }], undefined]) {
    let migrations = 0;
    await assert.rejects(async () => {
      await assertEmptyManualPaymentPostgres(async () => result);
      migrations++;
    }, /requires an empty PostgreSQL/);
    assert.equal(migrations, 0);
  }
  await assert.rejects(assertEmptyManualPaymentPostgres(async () => { throw new Error('synthetic catalog unavailable'); }), /synthetic catalog unavailable/);
  await assertEmptyManualPaymentPostgres(async () => [{ inUse: false }]);
});
