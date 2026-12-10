import type { RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { AuthRequest } from '../types/auth.js';

/** Events contain only a refresh signal; the inbox remains the authorized source of truth. */
export function notificationStream(db: PrismaClient): RequestHandler {
  return (request, res) => {
    const req = request as AuthRequest, user = req.user!;
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-store', 'X-Accel-Buffering': 'no' }); res.flushHeaders();
    let closed = false, busy = false, previous = '', ticks = 0;
    const timer = setInterval(() => void poll(), 2000);
    const close = () => { if (closed) return; closed = true; clearInterval(timer); res.end(); };
    const poll = async () => {
      if (closed || busy) return; busy = true;
      try {
        const [account, session] = await Promise.all([db.user.findUnique({ where: { id: user.id }, select: { active: true, deletedAt: true, role: true } }), req.authSession ? db.authSession.findUnique({ where: { id: req.authSession.id } }) : Promise.resolve(null)]);
        if (!account?.active || account.deletedAt || account.role !== user.role || req.authSession && (!session || session.revokedAt || session.accessExpiresAt <= new Date() || session.expiresAt <= new Date())) { close(); return; }
        const scope = { OR: [{ userId: user.id }, { userId: null, audience: { in: ['all', user.role] } }] };
        const [notices, reads] = await Promise.all([db.notification.aggregate({ where: scope, _count: true, _max: { createdAt: true } }), db.notificationRead.count({ where: { userId: user.id, notification: scope } })]);
        const version = JSON.stringify([notices, reads]);
        if (!closed && version !== previous) { previous = version; res.write('event: refresh\ndata: {}\n\n'); }
        else if (!closed && ++ticks % 10 === 0) res.write(': heartbeat\n\n');
      } catch { close(); }
      finally { busy = false; }
    };
    res.on('close', close); void poll();
  };
}
