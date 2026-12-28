import { createHash, timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { changeError } from './courtChanges.js';
import { notificationLifecycle, NOTIFICATION_LIFETIME_MS } from './notificationLifecycle.js';

export const nativeDeviceInput = z.object({
 id: z.string().uuid(), binding: z.string().uuid(), secret: z.string().regex(/^[a-f0-9]{64}$/),
 token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$/),
 platform: z.enum(['android','ios']), language: z.enum(['en','my']).default('en'), projectId: z.string().uuid(), sound: z.boolean(),
}).strict();
export const nativeDeviceProof = nativeDeviceInput.pick({ id: true, secret: true, binding: true });
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const equal = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(b));
export function nativePushConfiguration() {
 const projectId = process.env.EXPO_PUSH_PROJECT_ID;
 return process.env.NATIVE_PUSH_ENABLED === 'true' && z.string().uuid().safeParse(projectId).success ? { projectId: projectId!, accessToken: process.env.EXPO_PUSH_ACCESS_TOKEN || '' } : null;
}
export async function registerNativeDevice(db: PrismaClient, actor: { id: string; role: string }, sessionId: string, raw: unknown) {
 const config = nativePushConfiguration();
 if (!config) throw changeError('PUSH_UNAVAILABLE', 'Mobile alerts are not available right now.', 503);
 if (!['member','coach'].includes(actor.role)) throw changeError('PUSH_FORBIDDEN', 'This account cannot register mobile alerts.', 403);
 const input = nativeDeviceInput.parse(raw);
 if (input.projectId !== config.projectId) throw changeError('PUSH_PROJECT_MISMATCH', 'This app build cannot register alerts on this server.', 409);
 return db.$transaction(async tx => {
  await tx.$executeRaw`UPDATE "User" SET "active"="active" WHERE "id"=${actor.id}`;
  const session = await tx.authSession.findFirst({ where: { id: sessionId, userId: actor.id, revokedAt: null, expiresAt: { gt: new Date() }, user: { active: true, deletedAt: null } } });
  if (!session) throw changeError('PUSH_SESSION_EXPIRED', 'Sign in again to enable mobile alerts.', 401);
  const existing = await tx.nativePushDevice.findUnique({ where: { id: input.id }, include: { session: true } });
  const tokenOwner = await tx.nativePushDevice.findUnique({ where: { token: input.token } });
  if (existing && !equal(input.secret, existing.secretHash) || tokenOwner && tokenOwner.id !== input.id) throw changeError('PUSH_DEVICE_CONFLICT', 'This device registration needs to be reset.', 409);
  if (existing && existing.session.authenticatedAt > session.authenticatedAt) throw changeError('PUSH_SESSION_EXPIRED', 'A newer account session owns mobile alerts on this device.', 409);
  if ((!existing || existing.userId !== actor.id) && await tx.nativePushDevice.count({ where: { userId: actor.id, enabled: true } }) >= 20) throw changeError('PUSH_DEVICE_LIMIT', 'Disable mobile alerts on another device before adding this one.', 409);
  const changed = !existing || !existing.enabled || existing.userId !== actor.id || existing.sessionId !== sessionId || existing.token !== input.token || existing.binding !== input.binding;
  const row = await tx.nativePushDevice.upsert({ where: { id: input.id }, create: { id: input.id, secretHash: digest(input.secret), binding: input.binding, token: input.token, platform: input.platform, projectId: input.projectId, language: input.language, sound: input.sound, userId: actor.id, sessionId }, update: { binding: input.binding, token: input.token, platform: input.platform, projectId: input.projectId, language: input.language, sound: input.sound, userId: actor.id, sessionId, enabled: true, ...(changed ? { enabledAt: new Date() } : {}) } });
  return { enabled: row.enabled, id: row.id };
 });
}
export async function revokeNativeDevice(db: PrismaClient, raw: unknown) {
 const input = nativeDeviceProof.parse(raw), device = await db.nativePushDevice.findUnique({ where: { id: input.id } });
 // Installation capability permits revocation even after offline sign-out has removed the session.
 if (device && equal(input.secret, device.secretHash)) await db.nativePushDevice.updateMany({ where: { id: input.id, secretHash: device.secretHash, binding: input.binding }, data: { enabled: false } });
 return { enabled: false };
}
type Ticket = { status: 'ok' | 'error'; id?: string; details?: { error?: string } };
export type NativePushMessage = { to: string; title: string; body: string; data: { notificationId: string; userId: string }; sound: 'default' | null; channelId: string; ttl: number; collapseId: string; tag: string };
export type NativePushTransport = { send: (message: NativePushMessage) => Promise<Ticket>; receipts: (ids: string[]) => Promise<Record<string, Ticket>> };
const knownPushErrors=new Set(['DeviceNotRegistered','InvalidCredentials','SenderIdMismatch','MessageTooBig','MessageRateExceeded','InvalidPushToken','UNAUTHORIZED']);
export function pushFailureCode(value:unknown){return typeof value==='string'&&knownPushErrors.has(value)?value:'PROVIDER_REJECTED'};
function reportPushFailure(stage:'ticket'|'receipt'|'transport',deliveryId:string,error:unknown){
 const value=error as {details?:{error?:string};status?:number};
 console.warn(JSON.stringify({event:'native_push_failure',stage,deliveryId,code:pushFailureCode(value?.details?.error),...(typeof value?.status==='number'?{httpStatus:value.status}:{})}));
}
export function expoPushTransport(accessToken: string): NativePushTransport {
 const post = async (path: string, body: unknown) => {
  const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Object.assign(new Error('Push transport unavailable'), { status: response.status });
  const value = await response.json() as { data?: unknown; errors?: unknown[] };
  if (value.errors?.length || !value.data) throw new Error('Push transport rejected the request');
  return value.data;
 };
 return { send: async message => await post('send', message) as Ticket, receipts: async ids => await post('getReceipts', { ids }) as Record<string, Ticket> };
}
/** Durable outbox: session/ownership is rechecked immediately before sending; provider tickets are not delivery receipts. */
export async function dispatchNativePush(db: PrismaClient, transport?: NativePushTransport, config = nativePushConfiguration()) {
 if (!config) return { accepted: 0, delivered: 0 };
 await db.nativePushDelivery.updateMany({ where: { status: 'SENDING', leaseUntil: { lt: new Date() } }, data: { status: 'UNCERTAIN', leaseUntil: null } });
 const sender = transport ?? expoPushTransport(config.accessToken), now = new Date(), cutoff = new Date(now.getTime() - NOTIFICATION_LIFETIME_MS);
 let cursor: string | undefined;
 do {
  const devices = await db.nativePushDevice.findMany({ where: { enabled: true, projectId: config.projectId, user: { active: true, deletedAt: null, role: { in: ['member','coach'] } }, session: { revokedAt: null, expiresAt: { gt: now } } }, include: { user: { select: { role: true } } }, orderBy: { id: 'asc' }, take: 100, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
  for (const device of devices) {
   const rows = await db.notification.findMany({ where: { createdAt: { gte: device.enabledAt > cutoff ? device.enabledAt : cutoff }, activeInInbox: true, recipientReads: { none: { userId: device.userId } }, OR: [{ userId: device.userId, read: false }, { userId: null, audience: { in: ['all',device.user.role] } }], nativePushDeliveries: { none: { deviceId: device.id } } }, orderBy: { createdAt: 'asc' }, take: 50 });
   for (const row of rows) await db.nativePushDelivery.upsert({ where: { deviceId_notificationId: { deviceId: device.id, notificationId: row.id } }, create: { deviceId: device.id, notificationId: row.id, userId: device.userId, sessionId: device.sessionId, tokenHash: digest(device.token) }, update: {} });
  }
  cursor = devices.length === 100 ? devices.at(-1)!.id : undefined;
 } while (cursor);
 let accepted = 0, delivered = 0;
 const pending = await db.nativePushDelivery.findMany({ where: { status: 'PENDING', availableAt: { lte: new Date() }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] }, select: { id: true }, take: 25, orderBy: { createdAt: 'asc' } });
 for (const item of pending) {
  const claimed = await db.nativePushDelivery.updateMany({ where: { id: item.id, status: 'PENDING', availableAt: { lte: new Date() }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] }, data: { leaseUntil: new Date(Date.now() + 90000), attempts: { increment: 1 } } });
  if (!claimed.count) continue;
  const delivery = await db.nativePushDelivery.findUniqueOrThrow({ where: { id: item.id }, include: { device: { include: { user: true, session: true } }, notification: { include: { recipientReads: true } } } });
  const d = delivery.device, n = delivery.notification;
  const skip = async () => db.nativePushDelivery.update({ where: { id: item.id }, data: { status: 'SKIPPED', leaseUntil: null } });
  if (!d.enabled || !d.user.active || d.user.deletedAt || !['member','coach'].includes(d.user.role) || d.projectId !== config.projectId || d.userId !== delivery.userId || d.sessionId !== delivery.sessionId || d.session.userId !== d.userId || d.session.revokedAt || d.session.expiresAt <= new Date() || n.createdAt < d.enabledAt || n.createdAt < cutoff || n.userId === d.userId && n.read || n.recipientReads.some(r => r.userId === d.userId) || !(n.userId === d.userId || n.userId === null && ['all',d.user.role].includes(n.audience || ''))) { await skip(); continue; }
  const [current] = await notificationLifecycle(db, [n]);
  if (!current.activeInInbox) { await skip(); continue; }
  // Claim as SENDING before network I/O. A crashed/ambiguous send is never blindly replayed.
  await db.nativePushDelivery.update({ where: { id: item.id }, data: { status: 'SENDING' } });
  try {
   const tag = digest(`${d.id}:${n.id}`).slice(0, 32);
   const ticket = await sender.send({ to: d.token, title: 'ZAWANA', body: d.language === 'my' ? 'အသိပေးချက်အသစ်ရှိပါသည်။ ကြည့်ရှုရန် ZAWANA ကိုဖွင့်ပါ။' : 'You have a new update. Open ZAWANA to view it.', data: { notificationId: n.id, userId: d.userId }, sound: d.sound ? 'default' : null, channelId: d.sound ? 'zawana-alerts' : 'zawana-silent', ttl: 3600, collapseId: tag, tag });
   if (ticket.status === 'ok' && typeof ticket.id === 'string') { await db.nativePushDelivery.update({ where: { id: item.id }, data: { status: 'ACCEPTED', ticketId: ticket.id, leaseUntil: null, availableAt: new Date(Date.now() + 15 * 60000) } }); accepted++; }
   else {
    reportPushFailure('ticket',item.id,ticket);
    if (ticket.details?.error === 'DeviceNotRegistered') await db.nativePushDevice.updateMany({ where: { id: d.id, userId: d.userId, token: d.token }, data: { enabled: false } });
    await db.nativePushDelivery.update({ where: { id: item.id }, data: { status: ticket.details?.error === 'MessageRateExceeded' && delivery.attempts < 6 ? 'PENDING' : 'FAILED', leaseUntil: null, availableAt: new Date(Date.now() + 60000) } });
   }
  } catch (error) {
   reportPushFailure('transport',item.id,error);
   await db.nativePushDelivery.update({ where: { id: item.id }, data: { status: (error as { status?: number }).status === 429 && delivery.attempts < 6 ? 'PENDING' : 'UNCERTAIN', leaseUntil: null, availableAt: new Date(Date.now() + 60000) } });
  }
 }
 const tickets = await db.nativePushDelivery.findMany({ where: { status: 'ACCEPTED', availableAt: { lte: new Date() } }, take: 100 });
 if (tickets.length) {
  const receipts = await sender.receipts(tickets.flatMap(t => t.ticketId ? [t.ticketId] : []));
  for (const ticket of tickets) {
   const receipt = ticket.ticketId ? receipts[ticket.ticketId] : undefined;
   if (receipt?.details?.error === 'DeviceNotRegistered') { const device = await db.nativePushDevice.findUnique({ where: { id: ticket.deviceId } }); if (device?.userId === ticket.userId && device.sessionId === ticket.sessionId && digest(device.token) === ticket.tokenHash) await db.nativePushDevice.updateMany({ where: { id: device.id, userId: ticket.userId, sessionId: ticket.sessionId }, data: { enabled: false } }); }
   if (receipt) { const ok = receipt.status === 'ok'; if(!ok)reportPushFailure('receipt',ticket.id,receipt); await db.nativePushDelivery.update({ where: { id: ticket.id }, data: { status: ok ? 'DELIVERED' : 'FAILED', ...(ok ? { deliveredAt: new Date() } : {}) } }); if (ok) delivered++; }
   else await db.nativePushDelivery.update({ where: { id: ticket.id }, data: { status: ticket.createdAt.getTime() < Date.now() - 24 * 3600000 ? 'UNCERTAIN' : 'ACCEPTED', availableAt: new Date(Date.now() + 15 * 60000) } });
  }
 }
 return { accepted, delivered };
}
export function startNativePushWorker(db: PrismaClient) {
 let busy = false;
 const run = async () => { if (busy || !nativePushConfiguration()) return; busy = true; try { await dispatchNativePush(db); } catch { console.error('Native push dispatch unavailable; receipts remain pending.'); } finally { busy = false; } };
 const timer = setInterval(() => void run(), 10000); timer.unref(); void run(); return () => clearInterval(timer);
}
