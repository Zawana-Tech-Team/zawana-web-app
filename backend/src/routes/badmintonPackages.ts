import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { auth, roles } from '../middleware/auth.js';
import { asyncRoute } from '../utils/asyncRoute.js';
import { checkInTransaction, classifyLegacyPackage } from '../services/badmintonCategory.js';
import { recordPackageMutation } from '../services/packageSecurity.js';

/** Register at the original app position so authentication and package audit middleware stay intact. */
export function registerBadmintonPackageRoutes(app: Pick<Express, 'get' | 'post' | 'patch' | 'delete'>, prisma: PrismaClient) {
  // Packages
  app.get(
    "/api/packages/badminton",
    auth,
    asyncRoute(async (req, res) =>
      res.json(
        await prisma.badmintonPackage.findMany({
          where: ["admin", "owner", "badminton_fo"].includes(req.user!.role)
            ? {}
            : { status: { in: ["active", "coming_soon"] }, category:{is:{active:true,code:{not:null}}} },
          include: { category: true },
          orderBy: { title: "asc" }
        })
      )
    )
  );
  const badmintonPackageInput = z.object({
    title: z.string().trim().min(2).max(120),
    price: z.coerce.number().int().nonnegative(),
    sessions: z.coerce.number().int().positive(),
    validity: z.coerce.number().int().positive().max(36500),
    validityUnit: z.enum(['DAYS','MONTHS']).optional(),
    description: z.string().default(""),
    status: z.enum(["active", "inactive", "coming_soon"]).default("active"),
    categoryId: z.string().min(1),
    availableDays: z.array(z.string()).optional(),
    availableFrom: z.string().nullable().optional(),
    availableUntil: z.string().nullable().optional(),
    scheduleNotes: z.string().nullable().optional(),
    courtRules: z.string().nullable().optional(),
    imageUrl: z.string().nullable().optional()
  });
  app.post('/api/packages/badminton', auth, roles('admin', 'badminton_fo'), asyncRoute(async (req, res) => {
    const data = badmintonPackageInput.parse(req.body);
    const category = await prisma.badmintonPackageCategory.findFirst({ where: { id: data.categoryId, active: true, code: { not: null } } });
    if (!category) return res.status(400).json({ code: 'CATEGORY_REQUIRED', message: 'Choose an active package category.' });
    res.status(201).json(await checkInTransaction(prisma, async tx => {
      const row = await tx.badmintonPackage.create({ data });
      await recordPackageMutation(tx, req.user!.id, 'badminton', null, row, res.locals.packageAuditId);
      return row;
    }));
  }));
  app.patch('/api/packages/badminton/:id', auth, roles('admin', 'badminton_fo'), asyncRoute(async (req, res) => {
    const data = badmintonPackageInput.partial().parse(req.body);
    if (data.categoryId && !await prisma.badmintonPackageCategory.findFirst({ where: { id: data.categoryId, active: true, code: { not: null } } }))
      return res.status(400).json({ code: 'CATEGORY_REQUIRED', message: 'Choose an active package category.' });
    res.json(await checkInTransaction(prisma, async tx => {
      await tx.$executeRaw`UPDATE "BadmintonPackage" SET "status"="status" WHERE "id"=${String(req.params.id)}`;
      const before = await tx.badmintonPackage.findUniqueOrThrow({ where: { id: String(req.params.id) } });
      const row = await tx.badmintonPackage.update({ where: { id: String(req.params.id) }, data });
      await recordPackageMutation(tx, req.user!.id, 'badminton', before, row, res.locals.packageAuditId);
      return row;
    }));
  }));
  app.post('/api/packages/badminton/:id/classify-legacy', auth, roles('admin'), asyncRoute(async (req, res) => {
    z.object({ reviewed: z.literal(true) }).strict().parse(req.body);
    res.json(await checkInTransaction(prisma, async tx => {
      const before = await tx.badmintonPackage.findUniqueOrThrow({ where: { id: String(req.params.id) } });
      const result = await classifyLegacyPackage(tx, before.id, req.user!.id);
      await recordPackageMutation(tx, req.user!.id, 'badminton', before, before, res.locals.packageAuditId);
      return result;
    }));
  }));
  app.delete(
    "/api/packages/badminton/:id",
    auth,
    roles("admin", "badminton_fo"),
    asyncRoute(async (req, res) => {
      await checkInTransaction(prisma, async tx => {
        const before = await tx.badmintonPackage.findUniqueOrThrow({ where: { id: String(req.params.id) } });
        const row = await tx.badmintonPackage.update({ where: { id: before.id }, data: { status: 'inactive' } });
        await recordPackageMutation(tx, req.user!.id, 'badminton', before, row, res.locals.packageAuditId);
      });
      res.status(204).end()
    })
  );
}
