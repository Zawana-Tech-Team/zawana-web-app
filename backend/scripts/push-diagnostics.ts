import { PrismaClient } from '@prisma/client';
import { pushConfiguration } from '../src/services/browserPush.js';

// Read-only. Never print credentials, endpoints, token values, customers or message bodies.
const db = new PrismaClient();
try {
  const [staffSubscriptions, deliveries] = await Promise.all([
    db.browserPushSubscription.count({ where: { enabled: true, user: { role: 'badminton_fo', active: true, deletedAt: null } } }),
    db.browserPushDelivery.groupBy({ by: ['status'], _count: true }),
  ]);
  console.log(JSON.stringify({ configured: !!pushConfiguration(), activeBadmintonStaffSubscriptions: staffSubscriptions, deliveries }, null, 2));
} finally { await db.$disconnect(); }
