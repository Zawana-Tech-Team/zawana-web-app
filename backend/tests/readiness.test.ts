import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { PrismaClient } from "@prisma/client";
import { registerReadinessRoute } from "../src/routes/readiness.js";

for (const healthy of [true, false])
  test(`readiness reports database ${healthy ? "availability and release identity" : "unavailability without secrets"}`, async () => {
    let queried = false;
    const app = express();
    const db = {
      $queryRaw: async (sql: TemplateStringsArray) => {
        queried = true;
        assert.equal(sql[0], "SELECT 1");
        if (!healthy) throw new Error("postgresql://private:secret@database");
        return [{ "?column?": 1 }];
      },
    } as unknown as Pick<PrismaClient, "$queryRaw">;
    registerReadinessRoute(app, db, "verified-release");
    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise<void>((resolve) => server.once("listening", resolve));
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const response = await fetch(
        `http://127.0.0.1:${address.port}/api/ready`,
      );
      assert.equal(response.status, healthy ? 200 : 503);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(
        await response.json(),
        healthy
          ? { status: "ok", release: "verified-release" }
          : { status: "unavailable" },
      );
      assert.ok(queried);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
