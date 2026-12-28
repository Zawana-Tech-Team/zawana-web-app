import { Prisma, type PrismaClient, type User } from '@prisma/client';
import type { Auth } from 'firebase-admin/auth';
import { env } from '../config/env.js';
import { firebaseAdminAuth, getFirebaseIdentity } from './firebaseAdmin.js';
import { reject } from '../modules/auth/hybrid.policy.js';

type Db = PrismaClient | Prisma.TransactionClient;
type IdentityProvider = Pick<Auth, 'getUser' | 'deleteUser'>;
const providerKinds = ['firebase', 'google', 'apple', 'phone_uid'];
const requested = 'account_deletion_requested';
const completed = 'account_deletion_completed';
export type AccountDeletionResult = { deleted: true; cleanupPending: boolean };

/** Profile removal retains a redacted User anchor linked to operational history. */
export function createAccountDeletionService(
  db: PrismaClient,
  options: { provider?: () => IdentityProvider | null } = {},
) {
  const provider = options.provider || (() => env.databaseAuthEnabled ? null : {
    getUser: getFirebaseIdentity,
    deleteUser: (uid: string) => firebaseAdminAuth().deleteUser(uid),
  });

  async function lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$executeRaw`UPDATE "User" SET "id"="id" WHERE "id"=${id}`;
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) reject('ACCOUNT_UNAVAILABLE', 404, 'Account not found.');
    return user;
  }
  function selfService(user: User) {
    if (user.role === 'admin')
      reject('ACCOUNT_DELETE_ADMIN_REVIEW', 409, 'Administrator accounts must be managed by another administrator.');
    if (!user.active || user.deletedAt)
      reject('ACCOUNT_UNAVAILABLE', 409, 'This account is already closed.');
  }
  async function ownsIdentities(database: Db, user: User) {
    const bindings = await database.authIdentity.findMany({ where: { userId: user.id }, select: { kind: true, value: true } });
    const uids = [...new Set([
      ...(user.firebaseUid ? [user.firebaseUid] : []),
      ...bindings.filter(binding => providerKinds.includes(binding.kind)).map(binding => binding.value),
    ])];
    if (uids.some(uid => !uid || uid.length > 128))
      reject('IDENTITY_CONFLICT', 409, 'Account identities need administrator review before removal.');
    if (uids.length) {
      const [otherUser, otherBinding] = await Promise.all([
        database.user.findFirst({ where: { id: { not: user.id }, firebaseUid: { in: uids } }, select: { id: true } }),
        database.authIdentity.findFirst({ where: { userId: { not: user.id }, kind: { in: providerKinds }, value: { in: uids } }, select: { id: true } }),
      ]);
      if (otherUser || otherBinding)
        reject('IDENTITY_CONFLICT', 409, 'Account identities need administrator review before removal.');
    }
    return uids;
  }
  async function hasEvent(database: Db, id: string, kind: string) {
    return Boolean(await database.authSecurityEvent.findFirst({ where: { userId: id, kind }, select: { id: true } }));
  }

  async function plan(id: string) {
    const user = await db.user.findUnique({ where: { id } });
    if (!user) reject('ACCOUNT_UNAVAILABLE', 404, 'Account not found.');
    selfService(user);
    const uids = await ownsIdentities(db, user), appleUids: string[] = [];
    const identity = provider();
    if (identity) for (const uid of uids) {
      try {
        const record = await identity.getUser(uid);
        if (record.providerData.some(item => item.providerId === 'apple.com')) appleUids.push(uid);
      } catch (error) {
        if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
      }
    }
    return { appleUids };
  }

  async function finish(id: string): Promise<AccountDeletionResult> {
    const user = await db.user.findUnique({ where: { id } });
    if (!user || user.active || !user.deletedAt || !await hasEvent(db, id, requested))
      reject('ACCOUNT_DELETION_NOT_PENDING', 409, 'This account has no requested removal to finish.');
    if (await hasEvent(db, id, completed)) return { deleted: true, cleanupPending: false };
    try {
      // Reservations remain durable until every owned external identity is removed.
      const uids = await ownsIdentities(db, user), identity = provider();
      if (identity) for (const uid of uids) {
        try { await identity.deleteUser(uid); }
        catch (error) { if ((error as { code?: string }).code !== 'auth/user-not-found') throw error; }
      }
      await db.$transaction(async tx => {
        const current = await lock(tx, id);
        if (current.active || !current.deletedAt || !await hasEvent(tx, id, requested))
          reject('ACCOUNT_DELETION_NOT_PENDING', 409, 'This account has no requested removal to finish.');
        if (await hasEvent(tx, id, completed)) return;
        const currentUids = await ownsIdentities(tx, current);
        if (currentUids.some(uid => !uids.includes(uid)))
          reject('IDENTITY_CONFLICT', 409, 'Account identities changed during removal.');
        await tx.authIdentity.deleteMany({ where: { userId: id } });
        if (currentUids.length) {
          await tx.authChallenge.deleteMany({ where: { firebaseUid: { in: currentUids } } });
        }
        await tx.pendingRegistration.deleteMany({ where: { OR: [
          { completedUserId: id },
          ...(currentUids.length ? [{ firebaseUid: { in: currentUids } }, { phoneUid: { in: currentUids } }] : []),
        ] } });
        await tx.user.update({ where: { id }, data: { firebaseUid: null } });
        await tx.authSecurityEvent.create({ data: { userId: id, kind: completed } });
      }, { maxWait: 10_000, timeout: 20_000 });
      return { deleted: true, cleanupPending: false };
    } catch {
      // Local access/profile removal has committed; never restore it after provider failure.
      console.warn('Account removal has pending identity cleanup. An administrator can retry it.');
      return { deleted: true, cleanupPending: true };
    }
  }

  async function remove(id: string): Promise<AccountDeletionResult> {
    await db.$transaction(async tx => {
      const user = await lock(tx, id);
      if (user.deletedAt) {
        if (!user.active && await hasEvent(tx, id, requested)) return;
        reject('ACCOUNT_UNAVAILABLE', 409, 'This account is already closed.');
      }
      selfService(user);
      await ownsIdentities(tx, user);
      const now = new Date();
      // Canonical UID and existing bindings reserve cleanup targets during an outage.
      await tx.user.update({ where: { id }, data: {
        name: 'Deleted account', email: `deleted-${id}@accounts.invalid`, emailVerified: false,
        passwordHash: null, phone: null, membership: null, avatar: null, lastLoginAt: null,
        active: false, deletedAt: now,
      } });
      await tx.authSession.updateMany({ where: { userId: id }, data: { revokedAt: now, proofs: '[]' } });
      await tx.authRefreshToken.deleteMany({ where: { session: { userId: id } } });
      await tx.nativePushDevice.deleteMany({ where: { userId: id } });
      await tx.browserPushSubscription.deleteMany({ where: { userId: id } });
      await tx.deskCustomerContact.deleteMany({ where: { userId: id } });
      await tx.coach.updateMany({ where: { userId: id }, data: { name: 'Deleted coach', phone: '', email: '', specialty: '', imageUrl: null, status: 'inactive' } });
      await tx.doctor.updateMany({ where: { userId: id }, data: { phone: '', specialty: '', status: 'inactive' } });
      await tx.authSecurityEvent.create({ data: { userId: id, kind: requested } });
    }, { maxWait: 10_000, timeout: 20_000 });
    try { return await finish(id); }
    catch {
      // Closure is already committed even if the first cleanup/status read is unavailable.
      console.warn('Account removal has pending identity cleanup. An administrator can retry it.');
      return { deleted: true, cleanupPending: true };
    }
  }

  async function pending(after = '') {
    // Return only IDs/role/closure time; never return reserved identity values.
    const rows = await db.$queryRaw<{ userId: string }[]>(Prisma.sql`
      SELECT u."id" AS "userId" FROM "User" u
      JOIN "AuthSecurityEvent" e ON e."userId" = u."id"
      WHERE u."active" = false AND u."deletedAt" IS NOT NULL AND u."id" > ${after}
        AND e."kind" IN (${requested}, ${completed})
      GROUP BY u."id"
      HAVING SUM(CASE WHEN e."kind" = ${completed} THEN 1 ELSE 0 END) = 0
      ORDER BY u."id" ASC LIMIT 101
    `);
    const ids = rows.slice(0, 100).map(row => row.userId);
    const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, role: true, deletedAt: true }, orderBy: { id: 'asc' } });
    return { data: users.map(user => ({ id: user.id, role: user.role, requestedAt: user.deletedAt, status: 'pending' as const })), nextCursor: rows.length > 100 ? ids.at(-1)! : null };
  }
  return { plan, remove, retry: finish, pending };
}
