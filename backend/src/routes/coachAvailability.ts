import { coachSlotSelection } from '../services/coachAvailability.js';
import { addDateKeyDays, isDateKey } from "../utils/dateKeys.js";
import { bookingFailure } from "../services/courtBooking.js";
import { today, timeZone } from "../services/courtPolicy.js";
import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { auth, roles } from "../middleware/auth.js";
import type { AuthRequest } from "../types/auth.js";
import { asyncRoute } from "../utils/asyncRoute.js";
import {
  coachSlots,
  saveCoachBlocks,
  removeCoachBlock,
} from "../services/coachAvailability.js";
const selectionInput = z.object({
  coachId: z.string().min(1),
  durationMinutes: z.coerce.number().int().min(30).max(900),
  bookingId: z.string().min(1).optional(),
});
async function coachSelection(
  db: PrismaClient,
  input: z.infer<typeof selectionInput>,
  actor: NonNullable<AuthRequest["user"]>,
) {
  const coach = await db.coach.findFirst({
    where: {
      id: input.coachId,
      status: "active",
      user: { is: { active: true, role: "coach" } },
    },
  });
  if (!coach) throw bookingFailure(409, "The selected coach is unavailable.");
  const ignore: string[] = [];
  if (input.bookingId) {
    const booking = await db.booking.findUnique({
      where: { id: input.bookingId },
    });
    if (
      !booking ||
      booking.kind !== "private_course" ||
      booking.coachId !== coach.id ||
      (actor.role === "member" && booking.userId !== actor.id) ||
      (actor.role === "coach" && coach.userId !== actor.id)
    )
      throw bookingFailure(404, "Private course booking not found.");
    ignore.push(booking.id);
  }
  return { coach, ignore };
}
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
      const input = selectionInput
        .extend({ date: z.string().refine(isDateKey) })
        .parse(req.query);
      if (input.date < today())
        throw bookingFailure(400, "Choose a current or future date.");
      const { coach, ignore } = await coachSelection(db, input, req.user!);
      await expire();
      const selection = await coachSlotSelection(
        db,
        coach.id,
        input.date,
        input.durationMinutes,
        ignore,
      );
      res.json({ ...input, ...selection, timeZone });
    }),
  );
  r.get(
    "/days",
    roles("member", "coach", "admin", "badminton_fo"),
    asyncRoute(async (req: AuthRequest, res) => {
      const input = selectionInput
        .extend({
          start: z.string().refine(isDateKey),
          end: z.string().refine(isDateKey),
        })
        .parse(req.query);
      if (
        input.end < input.start ||
        input.start < today() ||
        Date.parse(input.end) - Date.parse(input.start) > 41 * 86400000
      )
        throw bookingFailure(
          400,
          "Choose a current or future range of at most 42 days.",
        );
      const { coach, ignore } = await coachSelection(db, input, req.user!);
      await expire();
      const days = [];
      // Bound each request and avoid an unbounded burst of database reads.
      for (
        let date = input.start;
        date <= input.end;
        date = addDateKeyDays(date, 1)
      ) {
        const slots = await coachSlots(
          db,
          coach.id,
          date,
          input.durationMinutes,
          ignore,
        );
        const availableSlotCount = slots.filter(
          (slot) => slot.available,
        ).length;
        days.push({
          date,
          available: availableSlotCount > 0,
          availableSlotCount,
        });
      }
      res.json({
        coachId: coach.id,
        durationMinutes: input.durationMinutes,
        days,
        timeZone,
      });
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
