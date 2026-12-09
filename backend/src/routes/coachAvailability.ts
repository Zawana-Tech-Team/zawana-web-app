import { isDateKey } from "../utils/dateKeys.js";
import { bookingFailure } from "../services/courtBooking.js";
import {
  businessNow,
  today,
  openingMinute,
  closingMinute,
  formatRange,
  timeZone,
} from "../services/courtPolicy.js";
import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { auth, roles } from "../middleware/auth.js";
import type { AuthRequest } from "../types/auth.js";
import { asyncRoute } from "../utils/asyncRoute.js";
import {
  readCoachAvailability,
  coachUnavailable,
  saveCoachBlocks,
  removeCoachBlock,
} from "../services/coachAvailability.js";
export function createCoachAvailabilityRouter(
  db: PrismaClient,
  expire: () => Promise<unknown>,
) {
  const r = Router();
  r.use(auth);
  r.get(
    "/revision",
    roles("member", "coach", "admin", "badminton_fo", "gym_fo"),
    asyncRoute(async (_req, res) => {
      const value = await db.coachAvailabilityRevision.findUnique({
        where: { id: 1 },
      });
      res.json({ revision: value?.revision ?? 0 });
    }),
  );
  r.get(
    "/slots",
    roles("member", "coach", "admin", "badminton_fo"),
    asyncRoute(async (req: AuthRequest, res) => {
      const input = z
        .object({
          coachId: z.string().min(1),
          date: z.string().refine(isDateKey),
          durationMinutes: z.coerce.number().int().min(30).max(900),
          bookingId: z.string().min(1).optional(),
        })
        .parse(req.query);
      if (input.date < today())
        throw bookingFailure(400, "Choose a current or future date.");
      const coach = await db.coach.findFirst({
        where: {
          id: input.coachId,
          status: "active",
          user: { is: { active: true, role: "coach" } },
        },
      });
      if (!coach)
        throw bookingFailure(409, "The selected coach is unavailable.");
      const ignore: string[] = [];
      if (input.bookingId) {
        const booking = await db.booking.findUnique({
          where: { id: input.bookingId },
        });
        if (
          !booking ||
          booking.kind !== "private_course" ||
          booking.coachId !== coach.id ||
          (req.user!.role === "member" && booking.userId !== req.user!.id) ||
          (req.user!.role === "coach" && coach.userId !== req.user!.id)
        )
          throw bookingFailure(404, "Private course booking not found.");
        ignore.push(booking.id);
      }
      await expire();
      const calendar = await readCoachAvailability(
          db,
          coach.id,
          input.date,
          ignore,
        ),
        now = businessNow();
      const slots = [];
      for (
        let start = openingMinute;
        start + input.durationMinutes <= closingMinute;
        start += 60
      ) {
        const end = start + input.durationMinutes;
        const reason =
          input.date === today() && start <= now.hour * 60 + now.minute
            ? "Time has passed"
            : coachUnavailable(calendar, start, end);
        slots.push({
          time: formatRange(start, end),
          startMinute: start,
          endMinute: end,
          available: !reason,
          reason,
        });
      }
      res.json({ ...input, slots, timeZone });
    }),
  );
  r.use(roles("coach"));
  r.post(
    "/blocks",
    asyncRoute(async (req: AuthRequest, res) => {
      await expire();
      res.status(201).json(await saveCoachBlocks(db, req.user!.id, req.body));
    }),
  );
  r.patch(
    "/blocks/:id",
    asyncRoute(async (req: AuthRequest, res) => {
      const { revision, ...input } = z
        .object({ revision: z.number().int().positive() })
        .passthrough()
        .parse(req.body);
      await expire();
      res.json(
        await saveCoachBlocks(db, req.user!.id, input, {
          id: String(req.params.id),
          revision,
        }),
      );
    }),
  );
  r.delete(
    "/blocks/:id",
    asyncRoute(async (req: AuthRequest, res) => {
      const { revision } = z
        .object({ revision: z.number().int().positive() })
        .parse(req.body);
      await removeCoachBlock(db, req.user!.id, String(req.params.id), revision);
      res.status(204).end();
    }),
  );
  return r;
}
