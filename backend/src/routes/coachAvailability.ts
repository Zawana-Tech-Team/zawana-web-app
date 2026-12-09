import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { auth, roles } from "../middleware/auth.js";
import type { AuthRequest } from "../types/auth.js";
import { asyncRoute } from "../utils/asyncRoute.js";
import {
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
