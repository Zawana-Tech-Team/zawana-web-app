import { coachBookingGroups } from '../services/coachBookingQuery.js';
import { readPagination, paginationMetadata } from '../utils/pagination.js';
import { isDateKey } from "../utils/dateKeys.js";
import { privateCourseRevenue } from "../services/privateCourseRevenue.js";
import { refundDetails, completeRefund, refundInput } from '../services/bookingRefunds.js';
import { paymentMethodMatches } from '../services/transactionPresentation.js';
import { Router } from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { auth, roles } from "../middleware/auth.js";
import type { AuthRequest } from "../types/auth.js";
import { asyncRoute } from "../utils/asyncRoute.js";
import {
  createStaffCourse,
  lockCourseBooking,
  recordCourseCash,
  submitCourseSettlement,
} from "../services/privateCourseFinance.js";
import { bookingFailure as fail } from "../services/courtBooking.js";

export function createPrivateCourseFinanceRouter(db: PrismaClient, expire: () => Promise<void> = async () => {}) {
  const r = Router();
  r.use(auth, roles("admin", "badminton_fo", "coach"));
  r.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  const bookingIncludes = {
    user: { select: { id: true, name: true, email: true, phone: true } },
    court: true,
    coach: { select: { id: true, name: true } },
    privateCoursePayment: true,
    refundRecord: {select:{amount:true,status:true}},
  } as const;
  // Cancellation responses retain the scalar booking contract, including on retries.
  const cancellationBookingSelect = {
    id: true,
    code: true,
    userId: true,
    kind: true,
    title: true,
    date: true,
    time: true,
    location: true,
    status: true,
    price: true,
    courtId: true,
    coachId: true,
    meta: true,
    paymentStatus: true,
    reservationExpiresAt: true,
    coachAcceptedAt: true,
    paymentExpiresAt: true,
    createdAt: true,
  } satisfies Prisma.BookingSelect;
  const bookingScope = (actor: { id: string; role: string }): Prisma.BookingWhereInput => ({
    kind: "private_course",
    ...(actor.role === "coach" ? { coach: { is: { userId: actor.id } } } : {}),
  });
  r.get('/summary',asyncRoute(async(req:AuthRequest,res)=>{
    await expire();const scope=bookingScope(req.user!),groups=await coachBookingGroups(db,scope);
    const [today,upcoming]=await Promise.all([db.booking.count({where:{AND:[scope,groups.today]}}),db.booking.count({where:{AND:[scope,groups.upcoming]}})]);
    res.json({today,upcoming});
  }));
  r.get('/bookings',asyncRoute(async(req:AuthRequest,res)=>{
    await expire();const p=readPagination(req.query),scope=bookingScope(req.user!);
    if(!p.hasPage)return res.json(await db.booking.findMany({where:{...scope,...(req.query.date?{date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(req.query.date)}:{})},include:bookingIncludes,orderBy:[{date:'desc'},{createdAt:'desc'}],take:300}));
    const group=z.enum(['today','upcoming','requests','history']).parse(req.query.group||'upcoming'),groups=await coachBookingGroups(db,scope),q=String(req.query.q||'').trim().slice(0,100);
    const where:Prisma.BookingWhereInput={AND:[scope,groups[group],...(req.query.date?[{date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(req.query.date)}]:[]),...(q?[{OR:[{title:{contains:q}},{code:{contains:q}},{user:{name:{contains:q}}}]}]:[])]};
    const [total,data]=await Promise.all([db.booking.count({where}),db.booking.findMany({where,include:bookingIncludes,orderBy:[{date:group==='history'?'desc':'asc'},{createdAt:'desc'},{id:'desc'}],skip:(p.page-1)*p.limit,take:p.limit})]);
    res.json({data,pagination:paginationMetadata(p.page,p.limit,total)});
  }));
  r.get("/bookings/:id", asyncRoute(async (req: AuthRequest, res) => {
    await expire();
    const booking = await db.booking.findFirst({ where: { AND: [bookingScope(req.user!), { id: String(req.params.id) }] }, include: { ...bookingIncludes, changes: { select: { id: true, action: true, reason: true, createdAt: true }, orderBy: { createdAt: "desc" } } } });
    if (!booking) throw fail(404, "Private course booking not found.");
    res.json(booking);
  }));
  r.get(
    "/members",
    asyncRoute(async (req: AuthRequest, res) => {
      const q = z.string().min(2).max(100).parse(req.query.q);
      const term = `%${q.toLowerCase().replaceAll('!', '!!').replaceAll('%', '!%').replaceAll('_', '!_')}%`;
      res.json(await db.$queryRaw(Prisma.sql`SELECT "id", "name", "email", "phone" FROM "User" WHERE "role" = 'member' AND "active" = true AND "deletedAt" IS NULL AND (LOWER("name") LIKE ${term} ESCAPE '!' OR LOWER("email") LIKE ${term} ESCAPE '!' OR "phone" LIKE ${term} ESCAPE '!') ORDER BY "name", "id" LIMIT 20`));
    }),
  );
  r.get(
    "/catalog",
    asyncRoute(async (req: AuthRequest, res) => {
      const coachWhere = {
        department: "Badminton",
        status: "active" as const,
        user: { is: { role: "coach" as const, active: true } },
        ...(req.user!.role === "coach" ? { userId: req.user!.id } : {}),
      };
      res.json({
        courses: await db.privateCourse.findMany({
          where: { status: "active", coaches: { some: coachWhere } },
          include: {
            coaches: { where: coachWhere, select: { id: true, name: true } },
          },
        }),
        courts: await db.court.findMany({
          where: { status: "available" },
          select: { id: true, name: true },
        }),
      });
    }),
  );
  r.post(
    "/bookings",
    asyncRoute(async (req: AuthRequest, res) =>
      res.status(201).json(await createStaffCourse(db, req.user!, req.body)),
    ),
  );
  r.post(
    "/bookings/:id/cancel",
    asyncRoute(async (req: AuthRequest, res) => {
      const input = z
        .object({ reason: z.string().min(10).max(2000) })
        .strict()
        .parse(req.body);
      res.json(
        await db.$transaction(async (tx) => {
          const b = await lockCourseBooking(
            tx,
            String(req.params.id),
            req.user!,
          );
          if (b.paymentStatus !== "pending")
            throw fail(
              409,
              "Paid cancellations require the audited refund workflow.",
            );
          if (b.status === "CANCELLED")
            return tx.booking.findUniqueOrThrow({ where: { id: b.id }, select: cancellationBookingSelect });
          if (
            !["PENDING_COACH_CONFIRMATION", "AWAITING_PAYMENT"].includes(
              b.status,
            )
          )
            throw fail(409, "This booking cannot be cancelled.");
          const updated = await tx.booking.update({
            where: { id: b.id },
            select: cancellationBookingSelect,
            data: {
              status: "CANCELLED",
              reservationExpiresAt: null,
              paymentExpiresAt: null,
            },
          });
          await tx.bookingChangeHistory.create({
            data: {
              bookingId: b.id,
              action: "STAFF_CANCEL",
              previous: b.status,
              current: "CANCELLED",
              requestedById: req.user!.id,
              reason: input.reason,
            },
          });
          return updated;
        }),
      );
    }),
  );
  r.post(
    "/bookings/:id/cash",
    asyncRoute(async (req: AuthRequest, res) => {
      const b = z
        .object({
          reference: z.string().max(200).optional(),
          notes: z.string().max(2000).optional(),
        })
        .strict()
        .parse(req.body);
      res.json(
        await db.$transaction((tx) =>
          recordCourseCash(
            tx,
            String(req.params.id),
            req.user!,
            b.reference,
            b.notes,
          ),
        ),
      );
    }),
  );
  r.get(
    "/bookings/:id/online",
    asyncRoute(async (req: AuthRequest, res) => {
      const b = await db.$transaction((tx) =>
        lockCourseBooking(tx, String(req.params.id), req.user!),
      );
      res.json(
        await db.paymentAttempt.findMany({
          where: {
            resourceType: "private_course",
            resourceId: b.id,
            userId: b.userId,
          },
          select: {
            id: true,
            reference: true,
            provider: true,
            providerReference: true,
            amount: true,
            status: true,
            paidAt: true,
          },
        }),
      );
    }),
  );
  r.post(
    "/bookings/:id/reconcile-online",
    roles("admin", "badminton_fo"),
    asyncRoute(async (req: AuthRequest, res) => {
      const input = z
        .object({ paymentAttemptId: z.string() })
        .strict()
        .parse(req.body);
      res.json(
        await db.$transaction(async (tx) => {
          const b = await lockCourseBooking(tx, String(req.params.id));
          const p = await tx.paymentAttempt.findUnique({
            where: { id: input.paymentAttemptId },
          });
          if (
            !p ||
            p.status !== "SUCCEEDED" ||
            p.resourceType !== "private_course" ||
            p.resourceId !== b.id ||
            p.userId !== b.userId ||
            p.amount !== b.price ||
            p.currency !== "MMK" ||
            !p.providerReference
          )
            throw fail(
              409,
              "A verified successful payment for this booking and member is required.",
            );
          if (b.privateCoursePayment) {
            if (b.privateCoursePayment.paymentAttemptId !== p.id)
              throw fail(409, "Booking already has a payment.");
            return b.privateCoursePayment;
          }
          // Existing successful callbacks already posted revenue. Never post it again.
          if (b.paymentStatus !== "paid")
            throw fail(
              409,
              "Payment and booking disagree. Admin investigation is required.",
            );
          return tx.privateCoursePayment.create({
            data: {
              bookingId: b.id,
              paymentAttemptId: p.id,
              amount: p.amount,
              paymentSource: "ONLINE",
              paymentMethod: p.provider,
              providerReference: p.providerReference,
              receivedAt: p.paidAt,
              verifiedAt: new Date(),
              verifiedByUserId: req.user!.id,
              notes:
                "Linked existing verified provider receipt; original sales transaction preserved.",
            },
          });
        }),
      );
    }),
  );
  r.post(
    "/bookings/:id/link-transaction",
    roles("admin"),
    asyncRoute(async (req: AuthRequest, res) => {
      const input = z
        .object({
          transactionId: z.string().min(1),
          reason: z.string().min(10).max(2000),
          evidence: z.string().min(10).max(2000),
        })
        .strict()
        .parse(req.body);
      res.json(
        await db.$transaction(async (tx) => {
          const b = await lockCourseBooking(tx, String(req.params.id));
          const p = b.privateCoursePayment;
          if (!p || p.status !== "PAID")
            throw fail(409, "Verify the payment receipt first.");
          if (p.transactionId) {
            if (p.transactionId !== input.transactionId)
              throw fail(409, "Original sales transaction already linked.");
            return p;
          }
          const original = await tx.transaction.findUnique({
            where: { id: input.transactionId },
            include: { privateCoursePayment: true },
          });
          if (
            !original ||
            original.privateCoursePayment ||
            original.business !== "Badminton" ||
            original.userId !== b.userId ||
            original.finalAmount !== p.amount ||
            original.status !== "paid" ||
            !original.item.startsWith("Private course")
          )
            throw fail(
              409,
              "Select an unlinked paid private-course sales transaction for the same member and amount.",
            );
          const updated = await tx.privateCoursePayment.update({
            where: { id: p.id },
            data: { transactionId: original.id },
          });
          await tx.bookingChangeHistory.create({
            data: {
              bookingId: b.id,
              action: "LINK_ORIGINAL_SALES_TRANSACTION",
              previous: JSON.stringify(p),
              current: JSON.stringify(updated),
              requestedById: req.user!.id,
              approvedById: req.user!.id,
              reason: `${input.reason}\nEvidence: ${input.evidence}`,
            },
          });
          return updated;
        }),
      );
    }),
  );
  r.post(
    "/bookings/:id/verify-legacy",
    roles("admin"),
    asyncRoute(async (req: AuthRequest, res) => {
      const input = z
        .object({
          evidence: z.string().min(10).max(2000),
          reason: z.string().min(10).max(1000),
          reference: z.string().min(3).max(200),
          method: z.string().min(2).max(50),
        })
        .strict()
        .parse(req.body);
      res.json(
        await db.$transaction(async (tx) => {
          const b = await lockCourseBooking(tx, String(req.params.id));
          if (b.privateCoursePayment)
            throw fail(409, "Payment already classified.");
          if (b.paymentStatus !== "paid")
            throw fail(
              409,
              "Manual legacy review applies only to historically paid bookings.",
            );
          const p = await tx.privateCoursePayment.create({
            data: {
              bookingId: b.id,
              amount: b.price,
              paymentSource: "ONLINE",
              paymentMethod: input.method,
              externalReceiptReference: input.reference,
              verifiedByUserId: req.user!.id,
              verifiedAt: new Date(),
              notes: `Manual historical verification: ${input.reason}\nEvidence: ${input.evidence}`,
            },
          });
          await tx.bookingChangeHistory.create({
            data: {
              bookingId: b.id,
              action: "VERIFY_LEGACY_PAYMENT",
              previous: "LEGACY_UNKNOWN",
              current: JSON.stringify(p),
              requestedById: req.user!.id,
              approvedById: req.user!.id,
              reason: input.reason,
            },
          });
          return p;
        }),
      );
    }),
  );
  r.get("/package-revenue", asyncRoute(async (req: AuthRequest, res) => {
    const input=z.object({from:z.string().refine(isDateKey).optional(),to:z.string().refine(isDateKey).optional()}).parse(req.query);
    if(input.from&&input.to&&input.from>input.to)throw fail(400,"Start date must be before end date.");
    const bookings=await db.booking.findMany({where:{...bookingScope(req.user!),...(input.from||input.to?{date:{gte:input.from,lte:input.to}}:{})},select:{title:true,meta:true,price:true,status:true,paymentStatus:true,privateCoursePayment:{select:{amount:true,paymentSource:true}},refundRecord:{select:{amount:true,status:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}]});
    res.json({packages:privateCourseRevenue(bookings.map(({privateCoursePayment,...booking})=>({...booking,payment:privateCoursePayment,source:privateCoursePayment?.paymentSource||'LEGACY_UNKNOWN'})))});
  }));
  r.get(
    "/finance",
    asyncRoute(async (req: AuthRequest, res) => {
      const f = z
        .object({
          from: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          to: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          booking: z.string().min(1).optional(),
          coachId: z.string().optional(),
          paymentSource: z.string().optional(),
          paymentMethod: z.string().optional(),
          status: z.string().optional(),
          paymentStatus: z.string().optional(),
        })
        .parse(req.query);
      if (f.from && f.to && f.from > f.to)
        throw fail(400, "Start date must be before end date.");
      const where: Prisma.BookingWhereInput = {
        kind: "private_course",
        ...(f.booking?{id:f.booking}:{}),
        ...(req.user!.role === "coach"
          ? { coach: { is: { userId: req.user!.id } } }
          : f.coachId
            ? { coachId: f.coachId }
            : {}),
        ...(f.from || f.to ? { date: { gte: f.from, lte: f.to } } : {}),
      };
      // Status strings are validated by Prisma's generated enum below.
      if (f.status)
        where.status = z
          .enum([
            "PENDING_COACH_CONFIRMATION",
            "AWAITING_PAYMENT",
            "CONFIRMED",
            "COMPLETED",
            "CANCELLED",
            "EXPIRED",
            "COACH_DECLINED",
            "confirmed",
            "completed",
            "cancelled",
            "pending",
          ])
          .parse(f.status);
      if (f.paymentStatus)
        where.paymentStatus = z
          .enum(["paid", "pending", "refunded"])
          .parse(f.paymentStatus);
      const bookings = await db.booking.findMany({
        where,
        include: {
          user: { select: { id: true, name: true } },
          coach: { select: { id: true, name: true } },
          refundRecord: {select:{amount:true,status:true}},
          privateCoursePayment: {
            include: {
              allocations: { include: { settlement: true } },
              adjustments: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      const successful = await db.paymentAttempt.findMany({
        where: {
          resourceType: "private_course",
          resourceId: {
            in: bookings
              .filter((b) => b.paymentStatus === "paid")
              .map((b) => b.id),
          },
          status: "SUCCEEDED",
        },
      });
      const rows = bookings
        .map((b) => {
          const p = b.privateCoursePayment;
          const verified = successful.find(
            (a) =>
              a.resourceId === b.id &&
              a.userId === b.userId &&
              a.amount === b.price,
          );
          const received =
            p?.allocations
              .filter((i) => i.settlement.status === "RECEIVED")
              .reduce((s, i) => s + i.amount, 0) || 0;
          const allocated =
            p?.allocations.reduce((s, i) => s + i.amount, 0) || 0;
          return {
            ...b,
            source:
              p?.paymentSource ||
              (verified
                ? "ONLINE"
                : b.paymentStatus === "pending"
                  ? "UNPAID"
                  : "LEGACY_UNKNOWN"),
            method: p?.paymentMethod || verified?.provider || null,
            verificationStatus: p?.paymentSource === "SIMULATED" ? "SIMULATED" : p?.verifiedAt
              ? "VERIFIED"
              : verified
                ? "VERIFIED_PROVIDER"
                : b.paymentStatus === "paid"
                  ? "LEGACY_UNVERIFIED"
                  : "PENDING",
            payment: p,
            received,
            availableForHandover:
              p?.status === "PAID" ? p.amount - allocated : 0,
            cashHeld:
              p?.paymentSource === "COACH" && p.status === "PAID"
                ? p.amount - received
                : 0,
          };
        })
        .filter(
          (b) =>
            (!f.paymentSource || b.source === f.paymentSource) &&
            (!f.paymentMethod || paymentMethodMatches(b.method, f.paymentMethod)),
        );
      const sum = (predicate: (b: (typeof rows)[number]) => boolean) =>
        rows.filter(predicate).reduce((s, b) => s + b.price, 0);
      const paid = (b: (typeof rows)[number]) => b.paymentStatus === "paid";
      const settlements = await db.privateCourseSettlement.findMany({
        where: req.user!.role === "coach" ? { collectorId: req.user!.id } : {},
        include: { items: true },
        orderBy: { submittedAt: "desc" },
      });
      const ids = [
        ...new Set([
          ...rows.flatMap((b) =>
            b.payment?.collectedByUserId ? [b.payment.collectedByUserId] : [],
          ),
          ...settlements.flatMap((s) => [
            s.collectorId,
            ...(s.receivedById ? [s.receivedById] : []),
          ]),
        ]),
      ];
      const actors = await db.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true },
      });
      res.json({
        rows,
        settlements,
        actors,
        summary: {
          revenue: sum(
            (b) =>
              paid(b) &&
              ["CONFIRMED", "COMPLETED", "confirmed", "completed"].includes(
                b.status,
              ),
          ) + rows.reduce((total,b)=>total+(b.refundRecord?Math.max(0,(b.payment?.amount||b.price)-b.refundRecord.amount):0),0),
          foCash: sum((b) => paid(b) && b.source === "BADMINTON_FO"),
          coachCash: sum((b) => paid(b) && b.source === "COACH"),
          online: sum((b) => paid(b) && b.source === "ONLINE"),
          unpaid: sum((b) => b.paymentStatus === "pending"),
          refunds: rows.reduce((total,b) => total + (b.refundRecord?.amount || (b.paymentStatus === "refunded" ? b.price : 0)),0),
          personallyCollected: sum(
            (b) => paid(b) && b.payment?.collectedByUserId === req.user!.id,
          ),
          cashHeld: rows.reduce((s, b) => s + b.cashHeld, 0),
          received: rows.reduce((s, b) => s + b.received, 0),
        },
      });
    }),
  );
  r.post(
    "/settlements",
    roles("coach"),
    asyncRoute(async (req: AuthRequest, res) =>
      res
        .status(201)
        .json(await submitCourseSettlement(db, req.user!, req.body)),
    ),
  );
  r.post(
    "/settlements/:id/receive",
    roles("admin", "badminton_fo"),
    asyncRoute(async (req: AuthRequest, res) => {
      z.object({}).strict().parse(req.body);
      res.json(
        await db.$transaction(async (tx) => {
          const id = String(req.params.id);
          await tx.$executeRaw`UPDATE "PrivateCourseSettlement" SET "id"="id" WHERE "id"=${id}`;
          const s = await tx.privateCourseSettlement.findUnique({
            where: { id },
          });
          if (!s) throw fail(404, "Settlement not found.");
          if (s.collectorId === req.user!.id)
            throw fail(
              403,
              "A different receiving staff member must acknowledge cash.",
            );
          if (s.status === "RECEIVED") return s;
          if (s.status !== "SUBMITTED")
            throw fail(409, "Settlement is not submitted.");
          return tx.privateCourseSettlement.update({
            where: { id },
            data: {
              status: "RECEIVED",
              receivedById: req.user!.id,
              receivedAt: new Date(),
            },
          });
        }),
      );
    }),
  );
  r.get('/bookings/:id/refund',roles('admin','badminton_fo'),asyncRoute(async(req:AuthRequest,res)=>res.json(await refundDetails(db,req.user!,String(req.params.id)))));
  r.post('/bookings/:id/refund',roles('admin','badminton_fo'),asyncRoute(async(req:AuthRequest,res)=>res.json(await completeRefund(db,req.user!,String(req.params.id),refundInput.parse(req.body)))));

  return r;
}
