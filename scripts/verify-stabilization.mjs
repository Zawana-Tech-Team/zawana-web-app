import { spawnSync } from 'node:child_process';

// Browser fixtures never target configured application data.
const commands = process.argv.includes('--browser-only') ? [] : [
  [process.execPath, ['scripts/verify-lint.mjs']],
  [process.execPath, ['--test', 'scripts/test-deploy-release.mjs']],
  ['npm', ['--prefix', 'backend', 'run', 'build']],
  ['npm', ['run', 'build']],
  ['npm', ['--prefix', 'backend', 'test']],
];
if (process.argv.includes('--browser') || process.argv.includes('--browser-only')) {
  commands.push([process.execPath, ['scripts/run-browser-journeys.mjs']]);
}
let failed = false;
for (const [command, args] of commands) {
  process.stdout.write(`\n${command} ${args.join(' ')}\n`);
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
