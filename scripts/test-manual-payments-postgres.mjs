import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync, cpSync, mkdirSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

// Optional QA tooling, kept outside application/production dependencies.
const tools = process.env.MANUAL_PG_TOOLS || join(tmpdir(), 'zawana-manual-pg-tools');
const require = createRequire(join(tools, 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(require.resolve('embedded-postgres')).href);
const temp = mkdtempSync(join(tmpdir(), 'zawana-manual-pg-qa-'));
const root = fileURLToPath(new URL('../backend/', import.meta.url));
const net = createServer(); await new Promise(resolve => net.listen(0, '127.0.0.1', resolve));
const port = net.address().port; await new Promise(resolve => net.close(resolve));
const password = randomUUID(), name = `manual_qa_${randomUUID().replaceAll('-', '')}`;
const pg = new EmbeddedPostgres({ databaseDir: join(temp, 'data'), port, user: 'postgres', password, persistent: true, autoRehydrateSymlinks: true, postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: () => {} });
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase(name);
  // Generate into a disposable backend copy. Never replace the running app's
  // SQLite client or depend on Node-version-specific module interception hooks.
  const workspace = join(temp, 'backend'), modules = join(workspace, 'node_modules');
  mkdirSync(modules, { recursive: true });
  for (const directory of ['src', 'tests', 'scripts', 'prisma']) {
    cpSync(join(root, directory), join(workspace, directory), {
      recursive: true, filter: path => !/\.db(?:-journal|-wal|-shm)?$/.test(path)
    });
  }
  cpSync(join(root, 'package.json'), join(workspace, 'package.json'));
  for (const entry of readdirSync(join(root, 'node_modules'))) {
    if (entry === '@prisma' || entry === '.prisma') continue;
    symlinkSync(join(root, 'node_modules', entry), join(modules, entry), 'junction');
  }
  mkdirSync(join(modules, '@prisma'));
  for (const entry of readdirSync(join(root, 'node_modules/@prisma'))) {
    if (entry !== 'client') symlinkSync(join(root, 'node_modules/@prisma', entry), join(modules, '@prisma', entry), 'junction');
  }
  const generator = `node ${JSON.stringify(join(root, 'node_modules/@prisma/client/generator-build/index.js'))}`;
  const schemaPath = join(workspace, 'prisma/postgresql/schema.prisma');
  const schema = readFileSync(schemaPath, 'utf8')
    .replace(/binaryTargets\s*=\s*\[[^\]]+\]/, 'binaryTargets = ["native"]')
    .replace('provider = "prisma-client-js"', `provider = ${JSON.stringify(generator)}\n  output = ${JSON.stringify(join(modules, '@prisma/client').replaceAll('\\', '/'))}`);
  writeFileSync(schemaPath, schema);
  const env = { ...process.env, AUTH_MODE: 'firebase', DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/${name}`, DIRECT_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/${name}`, MANUAL_QA_DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/${name}` };
  execFileSync(process.execPath, [join(root, 'node_modules/prisma/build/index.js'), 'generate', '--schema', schemaPath], { cwd: workspace, env, stdio: 'pipe', timeout: 45000 });
  const status = await new Promise(resolve => {
    const child = spawn(process.execPath, ['--import', 'tsx', '--test', 'tests/manual-payments.integration.test.ts'], { cwd: workspace, env, stdio: 'inherit' });
    child.on('exit', resolve);
  });
  if (status !== 0) process.exitCode = 1;
} finally { await pg.stop(); }
