import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  readdirSync,
  statSync,
  symlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deployRelease } from "./deploy-release.mjs";

const sha = "a".repeat(40),
  oldSha = "b".repeat(40);
function fixture(t, failure = "", legacy = false) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "zawana-deploy-test-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "backend/uploads"), { recursive: true });
  mkdirSync(join(root, "dist"));
  writeFileSync(join(root, "dist/index.html"), "previous frontend");
  writeFileSync(
    join(root, ".env.production.local"),
    "VITE_API_URL=https://example.test/api",
  );
  writeFileSync(join(root, "backend/package.json"), "{}");
  symlinkSync(
    resolve("backend/node_modules"),
    join(root, "backend/node_modules"),
  );
  writeFileSync(
    join(root, "backend/.env"),
    "DATABASE_URL=postgresql://test:secret-password@localhost:5432/qa\nPORT=8123\n",
  );
  if (failure === "compiled-uploads") {
    mkdirSync(join(root, "backend/dist/uploads"), { recursive: true });
    writeFileSync(
      join(root, "backend/dist/uploads/preserved.jpg"),
      "existing image",
    );
  }
  const previous = {
    pm_exec_path: join(root, "backend/dist/src/server.js"),
    pm_cwd: join(root, "backend"),
    exec_interpreter: "node",
    exec_mode: "fork_mode",
    restart_delay: 2000,
    env: legacy ? {} : { RELEASE_SHA: oldSha },
  };
  const calls = [];
  let active = legacy ? null : oldSha,
    currentProcess = previous;
  const execute = (command, args, settings) => {
    calls.push({ command, args, cwd: settings.cwd });
    const fail = (message) => {
      const error = new Error(message);
      error.stderr = "restricted secret-password";
      throw error;
    };
    if (command === process.execPath && args.includes("scripts/auth-diagnostics.ts")) {
      assert.equal(settings.env.FIREBASE_WEB_API_KEY, "AIza" + "a".repeat(35));
      if (failure === "firebase") {
        const error = new Error("restricted diagnostic failure");
        error.stdout = Buffer.from(JSON.stringify({check:"service_credential",ok:false,code:"AUTH_CONFIGURATION"}));
        throw error;
      }
      return Buffer.from(JSON.stringify({check:"service_credential",ok:true}));
    }
    if (command === "pnpm" && args[0] === "--version")
      return Buffer.from("10.30.3");
    if (command === "git" && args[0] === "rev-parse")
      return Buffer.from(failure === "stale" ? oldSha : sha);
    if (command === "tar") {
      mkdirSync(join(args[3], "backend"), { recursive: true });
      return Buffer.alloc(0);
    }
    if (command === "pnpm" && args[1] === "build") {
      if (failure === "build") fail("Build failed");
      const backend = settings.cwd.endsWith("/backend");
      const output = join(settings.cwd, backend ? "dist/src" : "dist");
      mkdirSync(output, { recursive: true });
      writeFileSync(
        join(output, backend ? "server.js" : "index.html"),
        backend ? "// built" : '<script src="/assets/release.js"></script>',
      );
    }
    if (command === "pg_dump") {
      if (failure === "backup") fail("Backup failed");
      writeFileSync(args[2], "archive");
    }
    if (command === "pg_restore" && failure === "backup-invalid")
      fail("Invalid backup");
    if (
      command === "pnpm" &&
      args[1] === "prisma:migrate:postgres" &&
      failure === "migration"
    )
      fail("Migration failed");
    if (command === "pm2" && args[0] === "jlist")
      return Buffer.from(
        JSON.stringify(
          currentProcess
            ? [{ name: "zawana-backend", pm2_env: currentProcess }]
            : [],
        ),
      );
    if (command === "pm2" && args[0] === "delete") currentProcess = null;
    if (command === "pm2" && args[0] === "start") {
      assert.ok(
        args[1].endsWith(".config.cjs"),
        "PM2 must recognize the ecosystem configuration, including rollback",
      );
      const text = readFileSync(args[1], "utf8");
      const app = JSON.parse(
        text.slice("module.exports=".length).trim().replace(/;$/, ""),
      ).apps[0];
      assert.equal(app.restart_delay, 2000);
      active = app.env.RELEASE_SHA || null;
      assert.equal(app.interpreter, active === sha ? process.execPath : previous.exec_interpreter, "Activation uses the tested Node runtime; rollback preserves the previous one");
      currentProcess = {
        ...previous,
        pm_exec_path:
          failure === "script-path" && active === sha
            ? previous.pm_exec_path
            : app.script,
        pm_cwd: app.cwd,
        env: app.env,
      };
      if (active === sha && failure === "restart") fail("Restart failed");
      if (active !== sha && failure === "rollback") fail("Rollback failed");
    }
    if (command === "curl") {
      const url = args.at(-1);
      if (url.includes("/api/")) {
        if (active === sha && ["readiness", "rollback"].includes(failure))
          fail("Not ready");
        if (url.startsWith("https:") && failure === "public-api")
          return Buffer.from(JSON.stringify({ status: "ok", release: oldSha }));
        return Buffer.from(
          JSON.stringify(
            url.endsWith("/health")
              ? { ok: true }
              : {
                  status: "ok",
                  release:
                    failure === "identity" && active === sha ? oldSha : active,
                },
          ),
        );
      }
      return Buffer.from(
        failure === "frontend"
          ? "previous frontend"
          : '<script src="/assets/release.js"></script>',
      );
    }
    return Buffer.alloc(0);
  };
  return {
    root,
    calls,
    execute,
    env: {
      ...process.env,
      DEPLOY_HEALTH_ATTEMPTS: "2",
      DEPLOY_HEALTH_DELAY_MS: "1",
    },
    active: () => active,
  };
}

test("verified release builds with frozen locks, backs up before migration, activates and checks both public artifacts", async (t) => {
  const f = fixture(t);
  await deployRelease(sha, f.root, f);
  assert.equal(f.active(), sha);
  const release = realpathSync(join(f.root, "dist")).replace(/\/dist$/, "");
  assert.equal(
    realpathSync(join(release, ".env.production.local")),
    realpathSync(join(f.root, ".env.production.local")),
  );
  assert.match(realpathSync(join(f.root, "dist")), new RegExp(sha));
  assert.equal(
    f.calls.filter((c) => c.args.includes("--frozen-lockfile")).length,
    2,
  );
  const commands = f.calls.map((c) => [c.command, ...c.args].join(" "));
  assert.ok(
    commands.indexOf("pm2 delete zawana-backend") <
      commands.findIndex((c) => c.startsWith("pm2 start ")),
    "replace the old process before starting the new script",
  );
  assert.ok(
    commands.findIndex((c) => c.startsWith("pg_dump")) <
      commands.findIndex((c) => c.includes("prisma:migrate:postgres")),
  );
  assert.ok(
    commands.findIndex((c) => c.includes("prisma:migrate:postgres")) <
      commands.findIndex((c) => c.includes("start")),
  );
  assert.equal(
    f.calls.filter((c) => c.command === "pm2" && c.args[0] === "save").length,
    1,
  );
  const backup = readdirSync(join(f.root, ".deploy-backups")).find((name) =>
    name.endsWith(".dump"),
  );
  assert.equal(
    statSync(join(f.root, ".deploy-backups", backup)).mode & 0o777,
    0o600,
  );
});
for (const failure of [
  "stale",
  "build",
  "backup",
  "backup-invalid",
  "migration",
])
  test(`${failure} failure preserves the existing running release`, async (t) => {
    const f = fixture(t, failure);
    await assert.rejects(deployRelease(sha, f.root, f), /Deployment failed/);
    assert.equal(
      readFileSync(join(f.root, "dist/index.html"), "utf8"),
      "previous frontend",
    );
    assert.equal(
      f.calls.filter((c) => c.command === "pm2" && c.args[0] === "start")
        .length,
      0,
    );
    assert.equal(f.active(), oldSha);
    if (failure === "stale")
      assert.equal(
        f.calls.filter((c) => c.command === "pnpm" && c.args[0] === "install")
          .length,
        0,
      );
  });
for (const failure of [
  "restart",
  "readiness",
  "identity",
  "public-api",
  "frontend",
  "script-path",
])
  test(`${failure} failure rolls back frontend and backend without restoring database data`, async (t) => {
    const f = fixture(t, failure);
    await assert.rejects(deployRelease(sha, f.root, f), /Deployment failed/);
    assert.equal(f.active(), oldSha);
    assert.equal(
      readFileSync(join(f.root, "dist/index.html"), "utf8"),
      "previous frontend",
    );
    assert.equal(
      f.calls.filter(
        (c) => c.command === "pg_restore" && c.args[0] !== "--list",
      ).length,
      0,
    );
    assert.equal(
      f.calls.filter((c) => c.command === "pm2" && c.args[0] === "start")
        .length,
      2,
    );
  });
test("initial legacy release rollback uses its existing liveness route", async (t) => {
  const f = fixture(t, "readiness", true);
  await assert.rejects(deployRelease(sha, f.root, f), /Deployment failed/);
  assert.ok(
    f.calls.some(
      (c) => c.command === "curl" && c.args.at(-1).endsWith("/api/health"),
    ),
  );
  assert.equal(
    readFileSync(join(f.root, "dist/index.html"), "utf8"),
    "previous frontend",
  );
});
test("failed rollback requires operator intervention and public errors never disclose credentials", async (t) => {
  const f = fixture(t, "rollback");
  await assert.rejects(
    deployRelease(sha, f.root, f),
    (error) =>
      /Operator intervention/.test(error.message) &&
      !error.message.includes("secret-password"),
  );
  for (const file of readdirSync(join(f.root, ".deploy-backups")))
    assert.equal(
      statSync(join(f.root, ".deploy-backups", file)).mode & 0o777,
      0o600,
    );
});
test("compiled server uploads stay shared across deployments", async (t) => {
  const f = fixture(t, "compiled-uploads");
  await deployRelease(sha, f.root, f);
  const release = realpathSync(join(f.root, "dist")).replace(/\/dist$/, "");
  assert.equal(
    readFileSync(join(release, "backend/dist/uploads/preserved.jpg"), "utf8"),
    "existing image",
  );
  assert.equal(
    realpathSync(join(release, "backend/uploads")),
    realpathSync(join(f.root, "backend/dist/uploads")),
  );
});

test("invalid revision is rejected before filesystem access", async () => {
  await assert.rejects(
    deployRelease("main;echo unsafe", "/nonexistent"),
    /exact verified commit/,
  );
});

test("importing the release module from stdin never activates a release", () => {
  const moduleUrl = new URL("./deploy-release.mjs", import.meta.url).href;
  const output = execFileSync(process.execPath, ["--input-type=module", "-"], {
    input: `import { deployRelease } from ${JSON.stringify(moduleUrl)}; console.log(typeof deployRelease);`,
    encoding: "utf8",
  });
  assert.equal(output.trim(), "function");
});

test("the CD stdin entry executes SHA validation instead of silently skipping deployment", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-"], {
    input: readFileSync(new URL("./deploy-release.mjs", import.meta.url), "utf8"),
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /An exact verified commit SHA is required/);
});

test("Firebase public configuration reaches the activated process only after authentication preflight", async t => {
 const f=fixture(t); f.env.FIREBASE_WEB_API_KEY="AIza"+"a".repeat(35); f.env.FIREBASE_PROJECT_ID="zawana-project";
 await deployRelease(sha,f.root,f);
 assert.equal(f.active(),sha);
 const diagnostic=f.calls.findIndex(c=>c.args.includes("scripts/auth-diagnostics.ts"));
 const backup=f.calls.findIndex(c=>c.command==="pg_dump");
 assert.ok(diagnostic>=0&&diagnostic<backup);
});
test("failed Firebase preflight prevents backups, migrations and process activation",async t=>{
 const f=fixture(t,"firebase");f.env.FIREBASE_WEB_API_KEY="AIza"+"a".repeat(35);f.env.FIREBASE_PROJECT_ID="zawana-project";
 await assert.rejects(deployRelease(sha,f.root,f));assert.equal(f.active(),oldSha);
 assert.equal(f.calls.some(c=>c.command==="pg_dump"||c.args.includes("prisma:migrate:postgres")||c.command==="pm2"&&c.args[0]==="delete"),false);
});
