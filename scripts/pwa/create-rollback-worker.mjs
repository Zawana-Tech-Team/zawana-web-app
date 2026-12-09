import { readFile, writeFile } from 'node:fs/promises';
// Stage only. The operator reviews and publishes this at the ORIGINAL worker URL.
// Keeps the existing push account binding; no fetch interception or forced reload.
const source = new URL('../../public/zawana-notifications-sw.js', import.meta.url);
const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/pwa/create-rollback-worker.mjs /absolute/staging/zawana-notifications-sw.js');
await writeFile(output, await readFile(source));
console.log(`Staged notification-only rollback worker at ${output}. No production files changed.`);
