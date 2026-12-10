/// <reference lib="webworker" />
import { setCacheNameDetails } from 'workbox-core';
import { precache, matchPrecache } from 'workbox-precaching';
import { registerRoute, setCatchHandler } from 'workbox-routing';
import { NetworkOnly } from 'workbox-strategies';
import { UPDATE_PREPARE, UPDATE_CANCEL, UPDATE_COMMIT, UPDATE_REQUEST } from './pwa/protocol';
import './pwa/push-handlers';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };
setCacheNameDetails({ prefix: 'zawana', precache: 'static', suffix: __PWA_VERSION__ });
const manifest = self.__WB_MANIFEST;
const approved = new Set(manifest.map(entry => new URL(typeof entry === 'string' ? entry : entry.url, self.location.origin).pathname));
precache(manifest);
const network = new NetworkOnly({ fetchOptions: { cache: 'no-store' } });
// WebKit reports Response.error() as a page error even when fetch is caught.
// An uncached, explicitly tagged transport error preserves failure semantics;
// the API wrapper still treats mutation outcomes as unknown and never retries.
setCatchHandler(async ({ request }) => {
  const mutation = !['GET', 'HEAD'].includes(request.method);
  return new Response(JSON.stringify({
    code: mutation ? 'CONNECTION_UNCERTAIN' : 'CONNECTION_UNAVAILABLE',
    message: mutation ? 'The action may have completed. Check its history before trying again; it will not be resent automatically.' : 'The network request did not receive a response.',
  }), { status: 503, headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store, max-age=0',
    'X-Zawana-Transport-Error': '1',
  } });
});
// Exact build-time allowlist only. Queries, authenticated requests, uploaded images,
// API URLs and external providers can never match this cache route.
registerRoute(({ request, url }) => url.origin === self.location.origin && !url.search &&
  !request.headers.has('Authorization') && request.mode !== 'navigate' && approved.has(url.pathname),
async ({ url }) => (await matchPrecache(url.pathname)) || fetch(url, { cache: 'no-store' }));
// An older idle tab may still request its own hashed lazy chunks during a
// rollout. Only existing allowlisted static caches are searched; never write
// arbitrary URLs into Cache Storage.
registerRoute(({ request, url }) => url.origin === self.location.origin && !url.search &&
  !request.headers.has('Authorization') && /^\/assets\/[^/]+-[\w-]+\.(?:js|css|woff2)$/.test(url.pathname), async ({ request }) => {
  for (const name of await caches.keys()) {
    if (!name.startsWith('zawana-static-')) continue;
    const response = await (await caches.open(name)).match(request, { ignoreSearch: false });
    if (response) return response;
  }
  return fetch(request, { cache: 'no-store' });
});
registerRoute(({ request, url }) => request.mode === 'navigate' && url.origin === self.location.origin &&
  !/^\/(?:api|uploads)(?:\/|$)/.test(url.pathname), async ({ event }) => {
  try { return await network.handle({ event, request: (event as FetchEvent).request }); }
  catch { return (await matchPrecache('/offline.html')) || Response.error(); }
});
for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] as const) registerRoute(() => true, network, method);

// No automatic skipWaiting, client reloads or background replay. Every live tab
// must acknowledge a safe, frozen UI. Old/unresponsive tabs fail closed.
let updating = false;
async function coordinateUpdate() {
  if (updating) return false;
  updating = true;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const send = (client: Client, type: string) => client.postMessage({ type });
  try {
    const answers = await Promise.all(windows.map(client => new Promise<boolean>(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 3000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data?.ready === true); };
      client.postMessage({ type: UPDATE_PREPARE }, [channel.port2]);
    })));
    const current = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!answers.every(Boolean) || current.some(client => !windows.some(before => before.id === client.id))) {
      windows.forEach(client => send(client, UPDATE_CANCEL));
      return false;
    }
    // Acknowledge commitment before activation: message delivery and
    // controllerchange can otherwise race across browser processes.
    const commitments = await Promise.all(windows.map(client => new Promise<boolean>(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 3000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data?.ready === true); };
      client.postMessage({ type: UPDATE_COMMIT }, [channel.port2]);
    })));
    if (!commitments.every(Boolean)) {
      windows.forEach(client => send(client, UPDATE_CANCEL));
      return false;
    }
    await self.skipWaiting();
    return true;
  } finally { updating = false; }
}
self.addEventListener('message', event => {
  if (event.data?.type !== UPDATE_REQUEST || !event.source || !('url' in event.source) ||
      new URL(event.source.url).origin !== self.location.origin) return;
  event.waitUntil(coordinateUpdate().then(ready => event.ports[0]?.postMessage({ ready })));
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// Workbox maintains its own allowlist cache; no runtime/customer caches exist.
// Do not delete old version caches during install, while old tabs may still run.

// Garbage collection fails closed if any tab is on an older or unknown build.
// This also protects a newly opened tab racing with an update preparation.
self.addEventListener('message', event => {
  if (event.data?.type !== 'ZAWANA_CACHE_CLEANUP') return;
  event.waitUntil((async () => {
    if (self.registration.waiting || self.registration.installing) return;
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const versions = await Promise.all(pages.map(page => new Promise<string | null>(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(null); }, 3000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data?.version || null); };
      page.postMessage({ type: 'ZAWANA_PWA_VERSION' }, [channel.port2]);
    })));
    if (!versions.every(version => version === __PWA_VERSION__)) return;
    // Recheck the client set before deleting old static assets.
    const current = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (current.some(page => !pages.some(before => before.id === page.id))) return;
    if (self.registration.waiting || self.registration.installing) return;
    for (const name of await caches.keys()) {
      if (name.startsWith('zawana-static-') && !name.endsWith(__PWA_VERSION__)) await caches.delete(name);
    }
  })());
});
