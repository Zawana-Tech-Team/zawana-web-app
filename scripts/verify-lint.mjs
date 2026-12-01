import { spawnSync } from 'node:child_process';

// Keep every existing domain gate; report all failures rather than hiding later checks.
export const lintDomains = ['application', 'stabilization', 'rescheduling', 'attendance', 'packages', 'gym', 'cinematic', 'private-course'];
let failed = false;
for (const domain of lintDomains) {
  console.log(`\nLint: ${domain}`);
  const result = spawnSync(process.execPath, [
    'tooling/gym/node_modules/eslint/bin/eslint.js', '--config', `eslint.${domain}.config.mjs`,
    '--ignore-pattern', 'dist/**', '--ignore-pattern', 'backend/dist/**',
    '--ignore-pattern', '.pnpm-store/**', '--ignore-pattern', 'artifacts/**', '.'
  ], { stdio: 'inherit' });
  if (result.status !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
