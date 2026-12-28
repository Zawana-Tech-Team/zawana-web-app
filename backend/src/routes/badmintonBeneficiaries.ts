import { badmintonPurchasers } from '../services/badmintonPurchasers.js';
import { saveAttendee, removeAttendee } from '../services/savedAttendees.js';
import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { auth, roles } from '../middleware/auth.js';
import type { AuthRequest } from '../types/auth.js';
import { asyncRoute } from '../utils/asyncRoute.js';
import { bookingFailure as fail } from '../services/courtBooking.js';
import { checkoutBadmintonCart, quoteBadmintonCart } from '../services/badmintonCheckout.js';

const relationship = z.enum(['Brother', 'Sister', 'Father', 'Mother', 'Son', 'Daughter']);

export function createBadmintonBeneficiariesRouter(db: PrismaClient, authenticate = auth) {
  const router = Router();
  router.use(authenticate, roles('member', 'admin', 'badminton_fo'), (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  async function purchaser(req: AuthRequest, requested: unknown) {
    const id = req.user!.role === 'member' ? req.user!.id : z.string().min(1).parse(requested);
    if (req.user!.role === 'member' && requested && requested !== id) throw fail(403, 'Choose your own purchasing account.');
    if (!await db.user.findFirst({ where: { id, role: 'member', active: true, deletedAt: null } })) throw fail(404, 'Purchasing account not found.');
    return id;
  }
  router.get('/', asyncRoute(async (req: AuthRequest, res) => {
    res.json(await db.badmintonBeneficiary.findMany({ where: { purchaserId: await purchaser(req, req.query.purchaserId), removedAt: null }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }));
  }));
  router.post('/', asyncRoute(async (req: AuthRequest, res) => {
    const input = z.object({ name: z.string().trim().min(2).max(120), relationship, purchaserId: z.string().optional() }).strict().parse(req.body);
    res.status(201).json(await saveAttendee(db, await purchaser(req, input.purchaserId), input));
  }));
  router.patch('/:id', asyncRoute(async (req: AuthRequest, res) => {
    const input = z.object({ name: z.string().trim().min(2).max(120), relationship: relationship.optional() }).strict().parse(req.body);
    const person = await db.badmintonBeneficiary.findUnique({ where: { id: String(req.params.id) } });
    if (!person || person.removedAt || req.user!.role === 'member' && person.purchaserId !== req.user!.id) throw fail(404, 'Attendee not found.');
    res.json(await saveAttendee(db, person.purchaserId, input, person.id));
  }));
  router.delete('/:id', asyncRoute(async (req: AuthRequest, res) => {
    const person = await db.badmintonBeneficiary.findUnique({ where: { id: String(req.params.id) } });
    if (!person || req.user!.role === 'member' && person.purchaserId !== req.user!.id) throw fail(404, 'Attendee not found.');
    await removeAttendee(db, person.purchaserId, person.id);
    res.status(204).end();
  }));
  router.get('/people/:id', asyncRoute(async (req: AuthRequest, res) => {
    const id = String(req.params.id), actor = req.user!;
    const dependent = await db.badmintonBeneficiary.findUnique({ where: { id }, include: { purchaser: { select: { id: true, name: true, phone: true } } } });
    const scope = dependent ? { beneficiaryId: id } : { beneficiaryId: null, OR: [{ userId: id }, { userId: null, studentId: id }] };
    if (actor.role === 'member' && (dependent ? dependent.purchaserId !== actor.id : id !== actor.id)) throw fail(404, 'Customer not found.');
    const packages = await db.badmintonEnrollment.findMany({ where: scope, include: { purchase: true, renewal: { select: { id: true } } }, orderBy: { createdAt: 'desc' } });
    const account = dependent?.purchaser || await db.user.findFirst({ where: { id, ...(packages.length ? {} : { role: 'member' as const }) }, select: { id: true, name: true, phone: true } });
    if (!dependent && !account && !packages.length) throw fail(404, 'Customer not found.');
    const purchasedBy = await badmintonPurchasers(db, packages.map(row => row.id));
    const purchasers = [...new Map([...purchasedBy.values()].filter(value => value !== null).map(value => [value.id, value])).values()];
    const attendance = await db.badmintonCheckIn.findMany({ where: { enrollmentId: { in: packages.map(row => row.id) } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
    const payments = await db.transaction.findMany({ where: { OR: [
      { resourceType: 'badminton_enrollment', resourceId: { in: packages.map(row => row.id) } },
      { resourceType: 'badminton_package', resourceId: { in: packages.flatMap(row => row.purchaseId ? [row.purchaseId] : []) } },
      { resourceType: 'badminton_order', resourceId: { in: packages.flatMap(row => row.purchase?.orderId ? [row.purchase.orderId] : []) } },
    ] }, orderBy: { createdAt: 'desc' } });
    res.json({ id, relationship: dependent?.relationship || null, removedAt: dependent?.removedAt || null, name: dependent?.name || account?.name || packages[0].studentName, purchaser: account, purchasers, packages: packages.map(row => ({...row,purchasedBy:purchasedBy.get(row.id)||null})), attendance, payments });
  }));
  router.post('/quote', asyncRoute(async (req: AuthRequest, res) => { res.json(await quoteBadmintonCart(db, req.user!, req.body)); }));
  router.post('/checkout', asyncRoute(async (req: AuthRequest, res) => { res.status(201).json(await checkoutBadmintonCart(db, req.user!, req.body)); }));
  return router;
}
