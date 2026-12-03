import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseFirebaseConfig } from './deploy-release.mjs';
const key = 'AIza' + 'a'.repeat(35), project = 'zawana-project';
test('password auth receives the explicit public deployment key and matching project', () => {
 assert.deepEqual(releaseFirebaseConfig({}, {}, { FIREBASE_WEB_API_KEY: key, FIREBASE_PROJECT_ID: project }), { FIREBASE_WEB_API_KEY: key, FIREBASE_PROJECT_ID: project });
});
test('deployment preserves configured Firebase keys and private credential fields', () => {
 const original = { FIREBASE_PROJECT_ID: project, FIREBASE_WEB_API_KEY: 'existing-key', FIREBASE_PRIVATE_KEY: 'preserved-private-field' };
 assert.deepEqual(releaseFirebaseConfig(original, {}, { FIREBASE_WEB_API_KEY: key, FIREBASE_PROJECT_ID: project }), original);
 assert.equal(releaseFirebaseConfig({}, original, { FIREBASE_WEB_API_KEY: key, FIREBASE_PROJECT_ID: project }).FIREBASE_WEB_API_KEY, 'existing-key');
});
test('deployment refuses a different Firebase project and malformed public key', () => {
 assert.throws(() => releaseFirebaseConfig({ FIREBASE_PROJECT_ID: 'other-project' }, {}, { FIREBASE_PROJECT_ID: project }), /project/);
 assert.throws(() => releaseFirebaseConfig({}, {}, { FIREBASE_PROJECT_ID: project, FIREBASE_WEB_API_KEY: 'not-a-key' }), /valid public/);
 assert.throws(() => releaseFirebaseConfig({}, {}, { FIREBASE_WEB_API_KEY: key }), /matching project/);
});
test('an unmodified non-Firebase deployment retains its configuration', () => {
 const original = { DATABASE_URL: 'postgresql://fixture' };
 assert.deepEqual(releaseFirebaseConfig(original, {}, {}), original);
});
