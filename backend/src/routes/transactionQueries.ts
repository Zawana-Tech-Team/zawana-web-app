import type { Express } from "express";
import { TransactionBusiness, type PrismaClient } from "@prisma/client";
import { auth } from "../middleware/auth.js";
import type { AuthRequest } from "../types/auth.js";
import { asyncRoute } from "../utils/asyncRoute.js";
import { badmintonCategories, categoryWhere, presentTransactions, transactionOrder, onlinePaymentMethods, transactionBusinessScope } from "../services/transactionPresentation.js";

/** Ledger reads retain role scope, presentation and the legacy unpaginated contract. */
export function registerTransactionQueryRoutes(app: Pick<Express, "get">, prisma: PrismaClient) {
  app.get(
    "/api/transactions",
    auth,
    asyncRoute(async (req: AuthRequest, res) => {
      const hasPage = typeof req.query.page !== "undefined",
        page = Math.max(1, Number(req.query.page) || 1),
        limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const where: any = req.user!.role === "member" ? {
        AND: [{ OR: [
          { userId: req.user!.id },
          { gymEnrollment: { is: { members: { some: { userId: req.user!.id } } } } },
        ] }],
      } : {};
      if (
        ![
          "admin",
          "owner",
          "gym_fo",
          "badminton_fo",
          "clinic_fo",
          "store_fo",
          "cafe_fo",
          "member"
        ].includes(req.user!.role)
      )
        return res.status(403).json({ message: "Insufficient permissions" });
      if (req.query.business) {
        if (
          !Object.values(TransactionBusiness).includes(
            String(req.query.business) as TransactionBusiness
          )
        )
          return res.status(400).json({ message: "Choose a valid business filter." });
        where.business = String(req.query.business);
      }
      const scope = transactionBusinessScope(req.user!.role);
      if (scope) {
        if (where.business && where.business !== scope) return res.status(403).json({ message: 'This business is outside your workspace.' });
        where.business = scope;
      }
      if(req.query.bookingId)where.AND=[...(where.AND||[]),{OR:[{resourceType:{in:['booking','booking_refund']},resourceId:String(req.query.bookingId)},{privateCoursePayment:{is:{bookingId:String(req.query.bookingId)}}}]}];
      const category = String(req.query.category || '');
      if (category && !badmintonCategories.includes(category as typeof badmintonCategories[number])) return res.status(400).json({ message: 'Choose a valid transaction category.' });
      if (category) {
        where.AND = [...(where.AND || []), { business: 'Badminton' }, await categoryWhere(prisma, category)];
      }
      const ledger = String(req.query.ledger || '');
      if (ledger && !['payments', 'refunds'].includes(ledger)) return res.status(400).json({ message: 'Choose payments or refunds.' });
      if (ledger) {
        const ledgerWhere = ledger === 'refunds'
          ? { OR: [{ resourceType: 'booking_refund' }, { status: { in: ['refunded', 'REFUNDED'] } }] }
          : { AND: [{ OR: [{ resourceType: null }, { resourceType: { not: 'booking_refund' } }] }, { status: { notIn: ['refunded', 'REFUNDED'] } }] };
        where.AND = [...(where.AND || []), ledgerWhere];
      }
      const sort = String(req.query.sort || 'newest');
      if (!['newest', 'oldest', 'amount_asc', 'amount_desc'].includes(sort)) return res.status(400).json({ message: 'Choose a valid transaction sort.' });
      const orderBy = transactionOrder(sort);
      for (const key of ['from', 'to']) if (req.query[key] && !/^\d{4}-\d{2}-\d{2}$/.test(String(req.query[key]))) return res.status(400).json({ message: 'Use YYYY-MM-DD dates.' });
      if (req.query.from && req.query.to && String(req.query.from) > String(req.query.to)) return res.status(400).json({ message: 'Start date must be before end date.' });
      if (req.query.from || req.query.to)
        where.date = {
          ...(req.query.from ? { gte: String(req.query.from) } : {}),
          ...(req.query.to ? { lte: String(req.query.to) } : {})
        };
      if (req.query.date) where.date = String(req.query.date);
      if (req.query.status) where.status = String(req.query.status);
      if (req.query.paymentMethod) {
        const method = String(req.query.paymentMethod);
        // Presentation aliases only. Original methods remain intact on every receipt.
        where.paymentMethod = method === 'Cash' ? { in: ['Cash', 'CASH'] }
          : method === 'Online Payment' ? { in: onlinePaymentMethods } : method;
      }
      if (req.query.item) where.item = { contains: String(req.query.item).trim() };
      const q = String(req.query.q || "").trim();
      if (q)
        where.OR = [
          { customer: { contains: q } },
          { item: { contains: q } },
          { id: { contains: q } },
          { staff: { contains: q } }, { externalReference: { contains: q.toLowerCase() } }
        ];
      if (!hasPage)
        return res.json(
          await presentTransactions(prisma, await prisma.transaction.findMany({ where, orderBy, take: 100 }))
        );
      const [total, data, summary, refundTotal] = await Promise.all([
        prisma.transaction.count({ where }),
        prisma.transaction.findMany({
          where,
          orderBy,
          skip: (page - 1) * limit,
          take: limit
        }),
        prisma.transaction.aggregate({
          where,
          _sum: { amount: true, discount: true, finalAmount: true }
        }),
        prisma.transaction.aggregate({where:{AND:[where,{resourceType:'booking_refund',status:'refunded'}]},_sum:{finalAmount:true}})
      ]);
      const totalPages = Math.ceil(total / limit);
      res.json({
        data: await presentTransactions(prisma, data),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1 && total > 0
        },
        summary: {
          gross: (summary._sum.amount || 0) - (refundTotal._sum.finalAmount || 0),
          refunds: -(refundTotal._sum.finalAmount || 0),
          discounts: summary._sum.discount || 0,
          net: summary._sum.finalAmount || 0
        }
      });
    })
  );
}
