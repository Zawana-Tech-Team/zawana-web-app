import test from 'node:test';
import assert from 'node:assert/strict';
import { clientOrigins } from '../src/config/clientOrigins.js';

const bare = 'https://thezawana.com', www = 'https://www.thezawana.com';
test('production accepts both official origins when either is explicitly configured', () => {
  for (const configured of [bare, www, `${bare}/`, ` ${bare}/,${www} `]) {
    const origins = clientOrigins(configured, true);
    assert.ok(origins.includes(bare)); assert.ok(origins.includes(www));
    assert.equal(origins.length, 2);
  }
});
test('origin policy does not infer arbitrary aliases, subdomains or insecure production hosts', () => {
  for (const configured of ['https://preview.example', 'https://thezawana.com.evil.test', 'https://thezawana.com/private', 'https://thezawana.com?x=1', 'https://user@thezawana.com', 'http://thezawana.com']) {
    const origins = clientOrigins(configured, true);
    assert.ok(!origins.includes(bare)); assert.ok(!origins.includes(www));
  }
  const origins = clientOrigins(bare, true);
  for (const rejected of ['null', 'https://evil.test', 'http://thezawana.com', 'https://staff.thezawana.com', 'https://www.thezawana.com:444', 'https://www.thezawana.com.evil.test']) assert.ok(!origins.includes(rejected));
  assert.deepEqual(clientOrigins(undefined, true), ['http://localhost:5173']);
  assert.deepEqual(clientOrigins('', true), []);
});
test('development origins and configured ordering remain intact', () => {
  assert.deepEqual(clientOrigins(`${bare},http://localhost:5173`, false), [bare, 'http://localhost:5173', 'http://localhost:8081', 'http://127.0.0.1:8081']);
  assert.deepEqual(clientOrigins(`${www},${bare}`, true), [www, bare]);
});
