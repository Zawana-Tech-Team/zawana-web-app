import test from 'node:test';
import assert from 'node:assert/strict';
import { ConnectivityMonitor } from '../../src/pwa/connectivityMonitor.ts';
import { probeBackend } from '../../src/pwa/healthProbe.ts';
import { resolveApiBase } from '../../src/config/api.ts';

function fixture(hint = true) {
  let reachable = false, refreshes = 0, calls = 0;
  const delays: number[] = [];
  const monitor = new ConnectivityMonitor({
    probe: async () => { calls++; return reachable; }, onlineHint: () => hint,
    sleep: async delay => { delays.push(delay); }, reconnected: () => refreshes++,
  });
  return { monitor, delays, up: () => { reachable = true; }, calls: () => calls, refreshes: () => refreshes };
}
test('only repeated health failures confirm backend unavailability, with exponential delays', async () => {
  const f = fixture(); const flight = f.monitor.check();
  assert.equal(f.monitor.snapshot(), 'reconnecting');
  assert.equal(await flight, false); assert.equal(f.monitor.snapshot(), 'backend-unavailable');
  assert.equal(f.calls(), 3); assert.deepEqual(f.delays, [500, 1000]);
  f.up(); assert.equal(await f.monitor.check(), true); assert.equal(f.monitor.snapshot(), 'online'); assert.equal(f.refreshes(), 1);
});
test('a false offline browser hint does not prevent probing or restoring operations', async () => {
  const f = fixture(false); f.up();
  f.monitor.offlineHint(); assert.equal(await f.monitor.check(), true); assert.equal(f.monitor.snapshot(), 'online');
  assert.equal(f.calls(), 1);
});
test('offline requires corroborating failures, and recovers even while the hint remains false', async () => {
  const f = fixture(false); assert.equal(await f.monitor.check(), false); assert.equal(f.monitor.snapshot(), 'offline');
  f.up(); await f.monitor.check(); assert.equal(f.monitor.snapshot(), 'online'); assert.equal(f.refreshes(), 1);
});
test('an isolated failed request does not trigger a global outage or refresh loop', async () => {
  const f = fixture(); f.up(); f.monitor.failed(); await f.monitor.check();
  assert.equal(f.monitor.snapshot(), 'online'); assert.equal(f.refreshes(), 0); assert.equal(f.calls(), 1);
});
test('concurrent retries share one health flight, and a successful API response wins a racing failed probe', async () => {
  let finish: (value: boolean) => void = () => {};
  const monitor = new ConnectivityMonitor({ probe: () => new Promise(resolve => { finish = resolve; }), onlineHint: () => true, reconnected: () => {}, sleep: async () => {} });
  const first = monitor.check(), second = monitor.check(); assert.equal(first, second);
  monitor.succeeded(); finish(false); assert.equal(await first, true); assert.equal(monitor.snapshot(), 'online');
});
test('health is anonymous and uncached, and HTML, redirects, wrong JSON or backend errors cannot claim success', async () => {
  const payloads = [new Response('<html>Sign in</html>', {headers:{'content-type':'text/html'}}), new Response('{}', {headers:{'content-type':'application/json'}}), new Response('{"ok":true,"service":"other"}', {headers:{'content-type':'application/json'}}), new Response('{}',{status:503,headers:{'content-type':'application/json'}}),new Response('{"ok":true,"service":"zawana-api"}',{headers:{'content-type':'application/json'}})];
  for (let i = 0; i < payloads.length; i++) {
    const fetcher = (async (_url, options) => {
      assert.equal(options?.cache, 'no-store'); assert.equal(options?.credentials, 'omit'); assert.equal(options?.redirect, 'error');
      assert.equal(new Headers(options?.headers).has('Authorization'), false); return payloads[i];
    }) as typeof fetch;
    assert.equal(await probeBackend('https://thezawana.com/api/health', fetcher), i === payloads.length - 1 ? true : 'backend-unavailable');
  }
});
test('health timeout uses AbortController rather than requiring AbortSignal.timeout', async () => {
  const fetcher = ((_url, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new Error('timeout')), {once:true});
  })) as typeof fetch;
  const previous = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout');
  Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: undefined });
  try { await assert.rejects(probeBackend('https://thezawana.com/api/health', fetcher, 15), /timeout/); }
  finally { if (previous) Object.defineProperty(AbortSignal, 'timeout', previous); }

});
test('public production origins reject loopback and mixed-content development targets, and default to same-origin API', () => {
  for (const configured of [undefined,'http://localhost:8000/api','http://127.0.0.1:8000/api','http://[::1]:8000/api','http://api.example.com/api']) assert.equal(resolveApiBase(configured,'https://thezawana.com',true),'/api');
  assert.equal(resolveApiBase('https://thezawana.com/api/','https://thezawana.com',true),'https://thezawana.com/api');
  assert.equal(resolveApiBase('/api','https://thezawana.com',true),'/api');
  assert.equal(resolveApiBase('http://127.0.0.1:4321/api','http://127.0.0.1:4322',true),'http://127.0.0.1:4321/api');
});

test('an HTTP server error is backend unavailability even with a false device hint', async () => {
 const monitor = new ConnectivityMonitor({probe:async()=> 'backend-unavailable' as const, onlineHint:()=>false, reconnected:()=>{}, sleep:async()=>{}});
 await monitor.check(); assert.equal(monitor.snapshot(),'backend-unavailable');
});

test('responses from before a disconnect cannot overwrite newer offline evidence', async () => {
 let finish: (value:boolean)=>void=()=>{};let calls=0;
 const monitor=new ConnectivityMonitor({probe:()=>++calls===1?new Promise(resolve=>{finish=resolve;}):Promise.resolve(false),onlineHint:()=>false,reconnected:()=>{},sleep:async()=>{}});
 const stale=monitor.requestEpoch();const flight=monitor.check();monitor.offlineHint();monitor.succeeded(stale);finish(true);
 assert.equal(await flight,false);assert.equal(monitor.snapshot(),'offline');assert.equal(calls,4);
});

test('a confirmed outage rejects old in-flight successes but accepts fresh successful reads', async () => {
 const f=fixture();const stale=f.monitor.requestEpoch();await f.monitor.check();
 f.monitor.succeeded(stale);assert.equal(f.monitor.snapshot(),'backend-unavailable');
 f.monitor.succeeded(f.monitor.requestEpoch());assert.equal(f.monitor.snapshot(),'online');assert.equal(f.refreshes(),1);
});

test('a worker transport fallback cannot count as a reachable backend', async () => {
 const fetcher=(async()=>new Response('{}',{status:503,headers:{'content-type':'application/json','X-Zawana-Transport-Error':'1'}})) as typeof fetch;
 await assert.rejects(probeBackend('https://thezawana.com/api/health',fetcher),/No network response/);
});

test('background request failures cannot bypass confirmed-outage backoff', async () => {
 const f=fixture();await f.monitor.check();assert.equal(f.calls(),3);
 f.monitor.failed();f.monitor.failed();f.monitor.failed();assert.equal(f.calls(),3);
 f.up();await f.monitor.check();assert.equal(f.calls(),4);assert.equal(f.monitor.snapshot(),'online');
});

test('www/bare production aliases use their same-origin API without redirecting or relaxing authentication', () => {
 assert.equal(resolveApiBase('https://thezawana.com/api','https://www.thezawana.com',true),'/api');
 assert.equal(resolveApiBase('https://www.thezawana.com/api','https://thezawana.com',true),'/api');
 assert.equal(resolveApiBase('https://api.thezawana.com/api','https://thezawana.com',true),'https://api.thezawana.com/api');
});
