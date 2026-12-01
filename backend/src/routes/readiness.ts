import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";

/** Database readiness is separate from the existing liveness contract. */
export function registerReadinessRoute(
  app: Pick<Express, "get">,
  db: Pick<PrismaClient, "$queryRaw">,
  release = process.env.RELEASE_SHA || null,
) {
  app.get("/api/ready", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: "ok", release });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
}
