import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { registerNativeDevice, revokeNativeDevice, dispatchNativePush, type NativePushTransport, type NativePushMessage } from '../src/services/nativePush.js';

test('native push uses authenticated sessions, durable delivery and privacy-safe payloads', { skip: !process.env.NATIVE_PUSH_TEST_CLIENT }, async t => {
 const { PrismaClient } = await import(pathToFileURL(join(process.env.NATIVE_PUSH_TEST_CLIENT!, 'index.js')).href);
 const work = mkdtempSync(join(tmpdir(), 'zawana-native-push-db-')), file = join(work, 'test.db'), sql = new DatabaseSync(file), migrations = new URL('../prisma/migrations/', import.meta.url);
 for (const name of readdirSync(migrations).filter(n => /^\d/.test(n)).sort()) sql.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'));
 sql.close();
 const db = new PrismaClient({ datasources: { db: { url: `file:${file}` } } });
 const previous = { enabled: process.env.NATIVE_PUSH_ENABLED, project: process.env.EXPO_PUSH_PROJECT_ID };
 const projectId = randomUUID(); process.env.NATIVE_PUSH_ENABLED = 'true'; process.env.EXPO_PUSH_PROJECT_ID = projectId;
 try {
  const actor = async (role: string, name: string) => {
   const user = await db.user.create({ data: { role, name, email: `${name}@native.test` } });
   const session = await db.authSession.create({ data: { userId: user.id, accessHash: randomUUID(), accessExpiresAt: new Date(Date.now() + 3600000), expiresAt: new Date(Date.now() + 86400000), method: 'password', proofs: '{}', authenticatedAt: new Date(Date.now() - 10000) } });
   const device = { id: randomUUID(), secret: randomBytes(32).toString('hex'), binding: randomUUID(), token: `ExponentPushToken[${randomBytes(16).toString('hex')}]`, platform: 'android', projectId, sound: false };
   await registerNativeDevice(db, user, session.id, device); return { user, session, device };
  };
  const member = await actor('member', 'member'), coach = await actor('coach','coach'), other = await actor('member', 'other');
  const sent: NativePushMessage[] = [];
  const transport: NativePushTransport = { send: async message => { sent.push(message); return { status: 'ok', id: `ticket-${sent.length}` }; }, receipts: async ids => Object.fromEntries(ids.map(id => [id, { status: 'ok' as const }])) };
  const notice = (userId: string, title: string) => db.notification.create({ data: { userId, title, body: 'Private member details must never appear on a lock screen.', type: 'announcement', link: '/bookings' } });
  await t.test('rejects token hijacking, project mismatch, invalid installation proof and revoked sessions', async () => {
   await assert.rejects(registerNativeDevice(db, other.user, other.session.id, { ...member.device, secret: other.device.secret }), /registration needs/);
   await assert.rejects(registerNativeDevice(db, member.user, member.session.id, { ...member.device, projectId: randomUUID() }), /build cannot/);
   await assert.rejects(registerNativeDevice(db, member.user, member.session.id, { ...member.device, id: randomUUID() }), /registration needs/);
   await assert.rejects(registerNativeDevice(db, member.user, member.session.id, { ...member.device, token: 'https://example.test/token' }));
   const state = await db.nativePushDevice.findUniqueOrThrow({ where: { id: member.device.id } }); assert.equal(state.userId, member.user.id);
  });
  await t.test('sends only owned notifications and uses generic content with stable dedupe keys', async () => {
   await notice(member.user.id,'Member private update'); await notice(coach.user.id,'Coach private update');
   await dispatchNativePush(db, transport); assert.equal(sent.length, 2);
   assert.equal(sent[0].title, 'ZAWANA'); assert(!JSON.stringify(sent).includes('Private member details'));
   assert.equal(sent.find(s => s.data.userId === member.user.id)?.to, member.device.token);
   assert.equal(sent.find(s => s.data.userId === coach.user.id)?.to, coach.device.token);
   assert.equal(sent[0].sound, null); assert.equal(sent[0].channelId, 'zawana-silent'); assert.equal(sent[0].tag, sent[0].collapseId);
   await dispatchNativePush(db, transport); assert.equal(sent.length, 2); assert.equal(await db.notification.count(), 2);
   assert.equal(await db.nativePushDelivery.count({ where: { status: 'ACCEPTED' } }), 2);
   await db.nativePushDelivery.updateMany({ where: { status: 'ACCEPTED' }, data: { availableAt: new Date(0) } });
   await dispatchNativePush(db, transport); assert.equal(await db.nativePushDelivery.count({ where: { status: 'DELIVERED' } }), 2);
  });
  await t.test('concurrent workers claim each notification once', async () => {
   const n = await notice(other.user.id,'One decision'); const before = sent.length;
   const slow = { ...transport, send: async (message: NativePushMessage) => { await new Promise(resolve => setTimeout(resolve, 30)); return transport.send(message); } };
   await Promise.all([dispatchNativePush(db, slow), dispatchNativePush(db, slow)]);
   assert.equal(sent.length, before + 1); assert.equal(await db.nativePushDelivery.count({ where: { notificationId: n.id } }), 1);
  });
  await t.test('ambiguous transport failures are never blindly replayed', async () => {
   const n = await notice(member.user.id,'Ambiguous send'); let attempts = 0;
   await dispatchNativePush(db, { ...transport, send: async () => { attempts++; throw new Error('lost acknowledgement'); } });
   assert.equal((await db.nativePushDelivery.findFirstOrThrow({ where: { notificationId: n.id } })).status, 'UNCERTAIN');
   await dispatchNativePush(db, transport); assert.equal(attempts, 1);
  });
  await t.test('mute changes affect future payloads and read messages are not pushed', async () => {
   await registerNativeDevice(db, member.user, member.session.id, { ...member.device, sound: true });
   const read = await notice(member.user.id,'Already read'); await db.notificationRead.create({ data: { notificationId: read.id, userId: member.user.id } });
   const n = await notice(member.user.id,'Audible update'), before = sent.length;
   await dispatchNativePush(db, transport); assert.equal(sent.length, before + 1); assert.equal(sent.at(-1)?.data.notificationId, n.id); assert.equal(sent.at(-1)?.sound, 'default');
  });
  await t.test('sign-out session revocation suppresses later alerts without needing a device callback', async () => {
   await db.authSession.update({ where: { id: coach.session.id }, data: { revokedAt: new Date() } });
   const before = sent.length; await notice(coach.user.id,'After sign-out'); await dispatchNativePush(db, transport); assert.equal(sent.length, before);
   await assert.rejects(registerNativeDevice(db, coach.user, coach.session.id, coach.device), /Sign in again/);
  });
  await t.test('installation capabilities revoke safely and stale account revocations cannot disable a new binding', async () => {
   const proof = { id: member.device.id, secret: member.device.secret, binding: member.device.binding };
   await revokeNativeDevice(db, { ...proof, secret: 'f'.repeat(64) }); assert.equal((await db.nativePushDevice.findUniqueOrThrow({ where: { id: proof.id } })).enabled, true);
   const newer = await db.authSession.create({ data: { userId: other.user.id, accessHash: randomUUID(), accessExpiresAt: new Date(Date.now()+3600000), expiresAt: new Date(Date.now()+86400000), method:'password',proofs:'{}', authenticatedAt:new Date() } });
   const changed = { ...member.device, binding: randomUUID() }; await registerNativeDevice(db, other.user, newer.id, changed);
   await revokeNativeDevice(db, proof); assert.equal((await db.nativePushDevice.findUniqueOrThrow({ where: { id: proof.id } })).enabled, true);
   await assert.rejects(registerNativeDevice(db, member.user, member.session.id, member.device), /newer account session/);
   await revokeNativeDevice(db, { ...proof, binding: changed.binding }); assert.equal((await db.nativePushDevice.findUniqueOrThrow({ where: { id: proof.id } })).enabled, false);
  });
  await t.test('device-not-registered receipts disable only the matching token generation', async () => {
   await notice(other.user.id, 'Rotated token'); await dispatchNativePush(db, transport);
   const delivery = await db.nativePushDelivery.findFirstOrThrow({ where: { deviceId: other.device.id, status: 'ACCEPTED' } });
   await registerNativeDevice(db, other.user, other.session.id, { ...other.device, token: `ExpoPushToken[${'new_token_'.repeat(3)}]` });
   await db.nativePushDelivery.update({ where: { id: delivery.id }, data: { availableAt: new Date(0) } });
   await dispatchNativePush(db, { ...transport, receipts: async ids => Object.fromEntries(ids.map(id => [id, { status:'error' as const, details:{error:'DeviceNotRegistered'} }])) });
   assert.equal((await db.nativePushDevice.findUniqueOrThrow({ where: { id: other.device.id } })).enabled, true);
  });
 } finally {
  if (previous.enabled === undefined) delete process.env.NATIVE_PUSH_ENABLED; else process.env.NATIVE_PUSH_ENABLED = previous.enabled;
  if (previous.project === undefined) delete process.env.EXPO_PUSH_PROJECT_ID; else process.env.EXPO_PUSH_PROJECT_ID = previous.project;
  await db.$disconnect(); rmSync(work, { recursive: true, force: true });
 }
});
