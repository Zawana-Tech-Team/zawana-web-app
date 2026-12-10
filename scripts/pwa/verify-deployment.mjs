import assert from 'node:assert/strict';
const origin = new URL(process.argv[2] || 'https://thezawana.com');
assert.equal(origin.protocol, 'https:', 'A production PWA requires HTTPS.');
async function read(path) {
  const response = await fetch(new URL(path, origin), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, `${path} must resolve directly without authentication or SPA fallback.`);
  return response;
}
const html = await read('/login');
assert.match(html.headers.get('content-type'), /text\/html/);
assert.match(html.headers.get('cache-control') || '', /no-store|no-cache/);
assert.match(await html.text(), /manifest\.webmanifest/);
const manifestResponse = await read('/manifest.webmanifest');
assert.match(manifestResponse.headers.get('content-type') || '', /application\/manifest\+json/);
assert.match(manifestResponse.headers.get('cache-control') || '', /no-cache|no-store/);
const manifest = await manifestResponse.json();
assert.equal(manifest.scope, '/'); assert.equal(manifest.display, 'standalone');
const worker = await read('/zawana-notifications-sw.js');
assert.match(worker.headers.get('content-type') || '', /(?:java|ecma)script/);
assert.match(worker.headers.get('cache-control') || '', /no-cache|no-store/);
assert.equal(worker.headers.get('service-worker-allowed'), '/');
assert.match(await worker.text(), /ZAWANA_UPDATE_REQUEST/);
const health = await read('/api/health');
assert.match(health.headers.get('content-type') || '', /application\/json/);
assert.match(health.headers.get('cache-control') || '', /no-store/);
const status = await health.json();
assert.equal(status.ok, true); assert.equal(status.service, 'zawana-api', 'Health must be the public API JSON, not a SPA, redirect or captive portal.');
for (const icon of manifest.icons) { const response = await read(icon.src); assert.match(response.headers.get('content-type') || '', /image\/png/); }
const shell = await (await read('/login')).text();
const asset = shell.match(/src="(\/assets\/[^" ]+\.js)"/)?.[1];
assert.ok(asset, 'The app entry must be a hashed asset.');
assert.match((await read(asset)).headers.get('cache-control') || '', /immutable/);
const missing = await fetch(new URL('/pwa/does-not-exist.png', origin), { redirect: 'error' });
assert.equal(missing.status, 404, 'Missing PWA assets must not return the SPA shell.');
console.log(`HTTPS, scope, SPA/API isolation and cache policies passed for ${origin.origin}.`);
