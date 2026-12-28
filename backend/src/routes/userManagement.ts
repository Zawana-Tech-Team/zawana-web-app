import { userActivity } from '../services/userActivity.js';
import { adminPhonePattern, adminPhoneMessage } from '../domain/customerPhone.js';
import { prepareManagedEmailChange } from '../services/managedEmail.js';
import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Role } from "@prisma/client";
import { hybrid } from "../modules/auth/hybrid.service.js";
import { requireRecentSession } from "../modules/auth/hybrid.policy.js";
import { releaseDeletedAccountEmail } from "../services/deletedAccount.js";
import { auth, roles } from "../middleware/auth.js";
import type { AuthRequest } from "../types/auth.js";
import { env } from "../config/env.js";
import { asyncRoute } from "../utils/asyncRoute.js";
import { firebaseAdminAuth } from "../services/firebaseAdmin.js";

/** Retain app-level registration order, authorization and identity transaction contracts. */
export function registerUserManagementRoutes(app: Pick<Express, 'get' | 'post' | 'patch' | 'delete'>, prisma: PrismaClient, identityProvider = firebaseAdminAuth) {
  // Users / members
  async function syncManagedFirebaseIdentity(input: {
    userId: string;
    email: string;
    password?: string;
    name: string;
    firebaseUid?: string | null;
    disabled?: boolean
  }) {
    const auth = identityProvider();
    const changes = {
      displayName: input.name,
      emailVerified: true,
      ...(input.password ? { password: input.password } : {}),
      ...(typeof input.disabled === "boolean" ? { disabled: input.disabled } : {}),
    };
    if (input.firebaseUid) return { identity: await auth.updateUser(input.firebaseUid, changes), created: false };
    try {
      const existing = await auth.getUserByEmail(input.email);
      const linkedUser = await hybrid.resolve(existing.uid);
      if (!linkedUser || linkedUser.id !== input.userId)
        throw Object.assign(
          new Error("This Firebase account is already linked to a different Zawana user."),
          { statusCode: 409 }
        );
      return { identity: await auth.updateUser(existing.uid, changes), created: false };
    } catch (error: any) {
      if (error?.code !== "auth/user-not-found") throw error;
      return { identity: await auth.createUser({ email: input.email, ...changes }), created: true };
    }
  }

  app.get(
    "/api/users",
    auth,
    roles("admin", "owner"),
    asyncRoute(async (req, res) => {
      const hasPage = typeof req.query.page !== "undefined",
        page = Math.max(1, Number(req.query.page) || 1),
        limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const role = String(req.query.role || "all"),
        search = String(req.query.search || "").trim();
      if (role !== "all" && !Object.values(Role).includes(role as Role))
        return res.status(400).json({ message: "Choose a valid role filter." });
      const where: any = {
        deletedAt: req.query.status === 'deleted' ? { not: null } : null,
        ...(role !== "all" ? { role: Role[role as keyof typeof Role] || "__invalid__" } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { email: { contains: search } },
                { phone: { contains: search } }
              ]
            }
          : {})
      };
      const select = {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        membership: true,
        avatar: true,
        active: true,
        deletedAt: true,
        createdAt: true,
        lastLoginAt: true,
        coachProfile: { select: { id: true, department: true, imageUrl: true } },
        _count: {
          select: {
            bookings: true,
            notifications: true,
            badmintonEnrollments: true,
            appointments: true,
            transactions: true
          }
        }
      };
      if (!hasPage)
        return res.json(
          await prisma.user.findMany({ where, select, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 })
        );
      const [total, data, members, staff, active] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({
          where,
          select,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit
        }),
        prisma.user.count({ where: { AND: [where, { role: "member" }] } }),
        prisma.user.count({ where: { AND: [where, { role: { not: "member" } }] } }),
        prisma.user.count({ where: { AND: [where, { active: true }] } })
      ]);
      const totalPages = Math.ceil(total / limit);
      res.json({
        data,
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1 && total > 0
        },
        summary: { members, staff, active }
      });
    })
  );
  app.post(
    "/api/users",
    auth,
    roles("admin"),
    asyncRoute(async (req, res) => {
      const b = z
        .object({
          name: z.string().min(2),
          email: z.string().trim().email().transform(value=>value.toLowerCase()),
          password: z.string().min(8),
          phone: z.string().trim().regex(adminPhonePattern, adminPhoneMessage),
          role: z.nativeEnum(Role),
          coachDepartment: z.enum(["Badminton", "Gym"]).optional()
        })
        .parse(req.body);
      const email = b.email.toLowerCase();
      if ((await prisma.$queryRaw<{id:string}[]>`SELECT "id" FROM "User" WHERE LOWER("email")=${email} LIMIT 1`).length || await prisma.authIdentity.findUnique({where:{kind_value:{kind:'email',value:email}},select:{id:true}}))
        return res.status(409).json({ message: "A Zawana account with this email already exists." });
      requireRecentSession((req as AuthRequest).authSession);
      const passwordHash = env.databaseAuthEnabled ? await bcrypt.hash(b.password, 12) : null;
      const firebaseMode = !env.databaseAuthEnabled;
      let identity: null | Awaited<ReturnType<ReturnType<typeof firebaseAdminAuth>["createUser"]>> =
        null;
      if (firebaseMode) {
        try {
          identity = await identityProvider().createUser({
            email,
            password: b.password,
            displayName: b.name,
            emailVerified: true
          });
        } catch (error: any) {
          if (error?.code === "auth/email-already-exists")
            throw Object.assign(
              new Error(
                "This email already has a Firebase sign-in account. Link that account to its existing Zawana user or choose another email."
              ),
              { statusCode: 409 }
            );
          throw error;
        }
      }
      let created;
      try {
        created = await prisma.$transaction(async tx => {
          const user = await tx.user.create({
            data: {
              name: b.name,
              email,
              passwordHash,
              phone: b.phone || null,
              role: b.role,
              ...(identity ? { firebaseUid: identity.uid, emailVerified: true } : {})
            }
          });
          const coach =
            b.role === "coach"
              ? await tx.coach.create({
                  data: {
                    name: b.name,
                    email,
                    specialty: b.coachDepartment || "Badminton",
                    department: b.coachDepartment || "Badminton",
                    phone: b.phone || "",
                    userId: user.id
                  }
                })
              : null;
          if (b.role === "doctor")
            await tx.doctor.create({ data: { userId: user.id, phone: b.phone || "" } });
          return { user, coach };
        });
      } catch (error) {
        if (identity)
          await identityProvider()
            .deleteUser(identity.uid)
            .catch(() => undefined);
        throw error;
      }
      res
        .status(201)
        .json({
          id: created.user.id,
          name: created.user.name,
          email: created.user.email,
          role: created.user.role,
          phone: created.user.phone,
          active: created.user.active,
          createdAt: created.user.createdAt,
          coachId: created.coach?.id || null
        });
    })
  );
  app.patch(
    "/api/users/:id",
    auth,
    roles("admin"),
    asyncRoute(async (req, res) => {
      const body = z
        .object({
          name: z.string().min(2).optional(),
          email: z.string().trim().email().transform(value=>value.toLowerCase()).optional(),
          phone: z.string().trim().regex(adminPhonePattern, adminPhoneMessage).optional(),
          role: z.nativeEnum(Role).optional(),
          membership: z.string().nullable().optional(),
          active: z.boolean().optional(),
          password: z.string().min(8).optional(),
          coachDepartment: z.enum(["Badminton", "Gym"]).optional()
        })
        .parse(req.body);
      if (req.params.id === req.user!.id && body.active === false)
        return res.status(400).json({ message: "You cannot deactivate your own admin account." });
      const current = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
      if (!current || current.deletedAt) return res.status(404).json({ message: "User not found." });
      const emailChanged = body.email !== undefined && body.email !== current.email.toLowerCase();
      if ((body.name !== undefined || body.email !== undefined || body.role !== undefined) && !adminPhonePattern.test(body.phone ?? current.phone ?? ''))
        return res.status(400).json({message: adminPhoneMessage});
      if (emailChanged || body.password || typeof body.active === "boolean") requireRecentSession((req as AuthRequest).authSession);
      let linkedFirebaseUid = current.firebaseUid;
      let newlyCreatedFirebaseUid: string | undefined;
      const data: any = { ...body };
      delete data.coachDepartment;
      if (body.password) {
        data.passwordHash = env.databaseAuthEnabled ? await bcrypt.hash(body.password, 12) : null;
        delete data.password;
      }
      let updated;
      let rollbackEmail: (()=>Promise<void>) | undefined;
      try {
        updated = await prisma.$transaction(async tx => {
          await tx.$executeRaw`UPDATE "User" SET "id"="id" WHERE "id"=${current.id}`;
          const latest=await tx.user.findUniqueOrThrow({where:{id:current.id}});
          if(latest.deletedAt || emailChanged && latest.email!==current.email)throw Object.assign(new Error('The account changed. Refresh and try again.'),{statusCode:409});
          linkedFirebaseUid = latest.firebaseUid;
          if (!env.databaseAuthEnabled && (body.password || typeof body.active === "boolean")) {
            const auth = identityProvider();
            if (linkedFirebaseUid) {
              await auth.updateUser(linkedFirebaseUid, {
                ...(body.password ? { password: body.password } : {}),
                ...(typeof body.active === "boolean" ? { disabled: !body.active } : {})
              });
            } else if (body.password) {
              const { identity, created } = await syncManagedFirebaseIdentity({
                userId: latest.id,
                email: latest.email,
                password: body.password,
                name: body.name || latest.name,
                disabled: body.active === undefined ? !latest.active : !body.active
              });
              linkedFirebaseUid = identity.uid;
              if (created) newlyCreatedFirebaseUid = identity.uid;
            }
          }
          if (linkedFirebaseUid) data.firebaseUid = linkedFirebaseUid;
          if (linkedFirebaseUid && !env.databaseAuthEnabled) data.emailVerified = true;
          if(emailChanged){
            const change=await prepareManagedEmailChange(tx,{...latest,firebaseUid:linkedFirebaseUid},body.email!,env.databaseAuthEnabled?undefined:identityProvider());
            rollbackEmail=change.rollback;
            if(change.uid)data.firebaseUid=change.uid;
            data.emailVerified=false;
            await change.record();
          }
          const user = await tx.user.update({
            where: { id: req.params.id, deletedAt: null },
            data,
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              phone: true,
              membership: true,
              active: true,
              createdAt: true,
              lastLoginAt: true
            }
          });
          if (user.role === "coach") {
            const existing = await tx.coach.findFirst({
              where: { OR: [{ userId: user.id }, { userId: null, email: current.email }] }
            });
            if (
              body.coachDepartment === "Gym" &&
              existing &&await tx.privateCourse.count({
                where: { status: "active", coaches: { some: { id: existing.id } } }
              })
            )
              throw Object.assign(
                new Error(
                  "Remove this coach from active badminton courses before changing the department."
                ),
                { statusCode: 409 }
              );
            if (existing)
              await tx.coach.update({
                where: { id: existing.id },
                data: {
                  userId: user.id,
                  name: user.name,
                  email: user.email,
                  phone: user.phone || "",
                  status: user.active ? "active" : "inactive",
                  ...(body.coachDepartment
                    ? { department: body.coachDepartment, specialty: body.coachDepartment }
                    : {})
                }
              });
            else
              await tx.coach.create({
                data: {
                  userId: user.id,
                  name: user.name,
                  email: user.email,
                  phone: user.phone || "",
                  specialty: body.coachDepartment || "Badminton",
                  department: body.coachDepartment || "Badminton",
                  status: user.active ? "active" : "inactive"
                }
              });
          } else if (body.role)
            await tx.coach.updateMany({ where: { userId: user.id }, data: { status: "inactive" } });
          if (user.role === "doctor") {
            const existing = await tx.doctor.findUnique({ where: { userId: user.id } });
            if (existing)
              await tx.doctor.update({
                where: { userId: user.id },
                data: { phone: user.phone || "", status: user.active ? "active" : "inactive" }
              });
            else
              await tx.doctor.create({
                data: {
                  userId: user.id,
                  phone: user.phone || "",
                  status: user.active ? "active" : "inactive"
                }
              });
          } else if (body.role)
            await tx.doctor.updateMany({ where: { userId: user.id }, data: { status: "inactive" } });
          return user;
        }, { maxWait:10000, timeout:20000 });
      } catch (error) {
        if(rollbackEmail)await rollbackEmail().catch(()=>console.error('Could not restore the previous Firebase email after a failed account update',{userId:current.id}));
        if (newlyCreatedFirebaseUid)
          await identityProvider()
            .deleteUser(newlyCreatedFirebaseUid)
            .catch(() => undefined);
        throw error;
      }
      res.json(updated);
    })
  );
  app.post(
    '/api/users/:id/release-email',
    auth,
    roles('admin'),
    asyncRoute(async (req: AuthRequest, res) => {
      requireRecentSession(req.authSession);
      const { confirmationName } = z.object({ confirmationName: z.string().min(1) }).parse(req.body);
      res.json(await releaseDeletedAccountEmail(prisma, String(req.params.id), confirmationName));
    })
  );
  app.delete(
    "/api/users/:id",
    auth,
    roles("admin"),
    asyncRoute(async (req: AuthRequest, res) => {
      const id = String(req.params.id);
      const body = z
        .object({ confirmationName: z.string().min(1, "Type the account name to confirm deletion.") })
        .parse(req.body);
      if (id === req.user!.id)
        return res.status(400).json({ message: "You cannot delete your own admin account." });
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user || user.deletedAt) return res.status(404).json({ message: "User not found." });
      if (body.confirmationName !== user.name)
        return res
          .status(400)
          .json({
            message: "The name does not match this account. Check the spelling and try again."
          });
      let firebaseStateChanged = false;
      if (user.firebaseUid && !env.databaseAuthEnabled) {
        try {
          const firebaseAuth = identityProvider();
          const identity = await firebaseAuth.getUser(user.firebaseUid);
          if (!identity.disabled) {
            await firebaseAuth.updateUser(user.firebaseUid, { disabled: true });
            firebaseStateChanged = true;
          }
        } catch (error: any) {
          if (error?.code !== "auth/user-not-found") {
            console.error("Could not disable Firebase identity during user deletion", {
              userId: id,
              code: error?.code || "unknown"
            });
            throw Object.assign(
              new Error(
                "The linked Firebase account could not be disabled. The Zawana account was not deleted. Check the Firebase Admin credentials and permissions."
              ),
              { statusCode: 503 }
            );
          }
        }
      }
      try {
        await prisma.$transaction(async tx => {
          const deleted = await tx.user.updateMany({
            where: { id, deletedAt: null },
            data: { active: false, deletedAt: new Date() }
          });
          if (!deleted.count)
            throw Object.assign(new Error("This account has already been deleted."), {
              statusCode: 409
            });
          await tx.coach.updateMany({ where: { userId: id }, data: { status: "inactive" } });
          await tx.doctor.updateMany({ where: { userId: id }, data: { status: "inactive" } });
        });
      } catch (error) {
        if (firebaseStateChanged && user.active && user.firebaseUid) {
          const current = await prisma.user
            .findUnique({ where: { id }, select: { deletedAt: true } })
            .catch(() => null);
          if (current && !current.deletedAt)
            await identityProvider()
              .updateUser(user.firebaseUid, { disabled: false })
              .catch(rollbackError =>
                console.error("Failed to restore Firebase identity after user deletion rollback", {
                  userId: id,
                  code: (rollbackError as any)?.code || "unknown"
                })
              );
        }
        throw error;
      }
      res.status(204).end();
    })
  );
  app.get('/api/users/:id/activity/history', auth, roles('admin'), asyncRoute(async (req, res) => {
    if (!await prisma.user.findUnique({ where: { id: String(req.params.id) }, select: { id: true } })) return res.status(404).json({ message: 'User not found' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(await userActivity(prisma, String(req.params.id), req.query));
  }));
  app.get(
    "/api/users/:id/activity",
    auth,
    roles("admin"),
    asyncRoute(async (req, res) => {
      const user = await prisma.user.findUnique({
        where: { id: String(req.params.id) },
        include: {
          bookings: {
            include: { court: true, coach: true },
            orderBy: { createdAt: "desc" },
            take: 50
          },
          badmintonEnrollments: {
            include: { checkIns: { orderBy: { createdAt: "desc" }, take: 30 } },
            orderBy: { createdAt: "desc" },
            take: 30
          },
          appointments: { orderBy: { date: "desc" }, take: 30 },
          transactions: { orderBy: { createdAt: "desc" }, take: 50 },
          memberships: { take: 30 },
          storeOrders: { take: 30 }
        }
      });
      if (!user) return res.status(404).json({ message: "User not found" });
      const { passwordHash, ...safe } = user;
      void passwordHash; // Never expose credentials in the user-detail response.
      res.json(safe);
    })
  );


}
