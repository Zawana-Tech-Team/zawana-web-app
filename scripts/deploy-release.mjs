import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  realpathSync,
  chmodSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

class DeploymentError extends Error {}

/** Fill public Firebase runtime settings without rotating existing credentials or projects. */
export function releaseFirebaseConfig(config, inherited, provided) {
  const result = { ...config };
  const project = config.FIREBASE_PROJECT_ID || inherited.FIREBASE_PROJECT_ID || config.GOOGLE_CLOUD_PROJECT || inherited.GOOGLE_CLOUD_PROJECT || provided.FIREBASE_PROJECT_ID;
  if (provided.FIREBASE_PROJECT_ID && project !== provided.FIREBASE_PROJECT_ID)
    throw new DeploymentError("Firebase deployment project does not match the existing runtime project.");
  if (provided.FIREBASE_WEB_API_KEY && (!/^AIza[0-9A-Za-z_-]{30,}$/.test(provided.FIREBASE_WEB_API_KEY) || !project))
    throw new DeploymentError("Supply a valid public Firebase Web API key and matching project for password authentication.");
  const key = config.FIREBASE_WEB_API_KEY || inherited.FIREBASE_WEB_API_KEY || provided.FIREBASE_WEB_API_KEY;
  if (project) result.FIREBASE_PROJECT_ID = project;
  if (key) result.FIREBASE_WEB_API_KEY = key;
  return result;
}

// Run only over the protected CD SSH connection, under flock. Never execute on import.
export async function deployRelease(sha, root, options = {}) {
  if (!/^[a-f0-9]{40}$/.test(sha || ""))
    throw new DeploymentError("An exact verified commit SHA is required.");
  root = realpathSync(resolve(root));
  const env = options.env || process.env;
  const execute = options.execute || execFileSync;
  const run = (command, args, settings = {}) =>
    execute(command, args, {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      ...settings,
    });
  const log = (message) => console.log(message); // Never log command arguments, env or subprocess stderr containing credentials.
  const require = createRequire(join(root, "backend/package.json"));
  const config = require("dotenv").parse(
    readFileSync(join(root, "backend/.env")),
  );
  if (Number(process.versions.node.split(".")[0]) !== 22)
    throw new DeploymentError("Deploy with the CI-supported Node 22 runtime.");
  if (run("pnpm", ["--version"]).toString().trim() !== "10.30.3")
    throw new DeploymentError("Install pnpm 10.30.3 before deploying.");
  const processes = JSON.parse(run("pm2", ["jlist"]).toString()).filter(
    (row) => row.name === "zawana-backend",
  );
  if (processes.length !== 1 || processes[0].pm2_env.exec_mode !== "fork_mode")
    throw new DeploymentError(
      "Expected one existing fork-mode zawana-backend process; review cluster configuration before deployment.",
    );
  const previous = processes[0].pm2_env;
  const runtimeUploads = resolve(dirname(previous.pm_exec_path), "../uploads");
  const sharedUploads = existsSync(runtimeUploads)
    ? realpathSync(runtimeUploads)
    : realpathSync(join(root, "backend/uploads"));
  const runtimeConfig = releaseFirebaseConfig(config, previous.env || {}, env);
  const credentialFile =
    config.GOOGLE_APPLICATION_CREDENTIALS ||
    previous.env?.GOOGLE_APPLICATION_CREDENTIALS;
  if (credentialFile)
    runtimeConfig.GOOGLE_APPLICATION_CREDENTIALS = realpathSync(
      resolve(previous.pm_cwd, credentialFile),
    );
  const preserved = Object.fromEntries(
    [
      "restart_delay",
      "exp_backoff_restart_delay",
      "min_uptime",
      "max_restarts",
      "autorestart",
      "wait_ready",
      "listen_timeout",
      "time",
      "log_date_format",
      "error_file",
      "out_file",
      "merge_logs",
      "namespace",
    ]
      .filter((key) => previous[key] !== undefined)
      .map((key) => [key, previous[key]]),
  );
  const base = {
    ...preserved,
    name: "zawana-backend",
    script: previous.pm_exec_path,
    cwd: previous.pm_cwd,
    interpreter: previous.exec_interpreter,
    exec_mode: "fork",
    instances: 1,
    args: previous.args,
    node_args: previous.node_args,
    kill_timeout: previous.kill_timeout,
    max_memory_restart: previous.max_memory_restart,
    error_file: previous.pm_err_log_path,
    out_file: previous.pm_out_log_path,
    env: { ...previous.env },
  };
  const releases = join(root, ".releases");
  mkdirSync(releases, { recursive: true });
  const release = join(releases, `${sha}-${Date.now()}`);
  mkdirSync(release);
  const backups = join(root, ".deploy-backups");
  mkdirSync(backups, { recursive: true, mode: 0o700 });
  chmodSync(backups, 0o700);
  const rollbackConfig = join(backups, `pm2-${Date.now()}.config.cjs`);
  writeFileSync(
    rollbackConfig,
    `module.exports=${JSON.stringify({ apps: [base] })};\n`,
    { mode: 0o600 },
  );
  let switched = false,
    previousDist;
  const dist = join(root, "dist");
  const pm2Start = (file, script, cwd) => {
    // Reloading an existing name can retain its old script/cwd while updating env.
    // Fork-mode activation explicitly replaces the process so the tested code runs.
    const running = JSON.parse(run("pm2", ["jlist"]).toString());
    if (running.some((row) => row.name === "zawana-backend"))
      run("pm2", ["delete", "zawana-backend"]);
    run("pm2", ["start", file, "--only", "zawana-backend", "--update-env"]);
    const started = JSON.parse(run("pm2", ["jlist"]).toString()).filter(
      (row) => row.name === "zawana-backend",
    );
    if (
      started.length !== 1 ||
      started[0].pm2_env.pm_exec_path !== script ||
      started[0].pm2_env.pm_cwd !== cwd
    )
      throw new DeploymentError(
        "PM2 did not activate the expected script and working directory.",
      );
  };
  const probe = async (
    expectedRelease,
    legacy = false,
    port = config.PORT || "8000",
  ) => {
    const attempts = Number(env.DEPLOY_HEALTH_ATTEMPTS || 15),
      delay = Number(env.DEPLOY_HEALTH_DELAY_MS || 2000);
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const value = JSON.parse(
          run("curl", [
            "--fail",
            "--silent",
            "--show-error",
            "--max-time",
            "5",
            `http://127.0.0.1:${port}/api/${legacy ? "health" : "ready"}`,
          ]).toString(),
        );
        if (
          (legacy ? value.ok === true : value.status === "ok") &&
          (!expectedRelease || value.release === expectedRelease)
        )
          return;
      } catch {
        /* Retry startup without exposing database/environment errors. */
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));
    }
    throw new DeploymentError(
      "Database readiness or expected release identity did not become healthy.",
    );
  };
  try {
    log("Preparing the exact CI-verified revision in an isolated release.");
    run("git", ["fetch", "origin", "main"]);
    if (run("git", ["rev-parse", "origin/main"]).toString().trim() !== sha)
      throw new DeploymentError(
        "A newer main revision exists; wait for its successful CI instead of deploying a stale revision.",
      );
    run("git", ["fetch", "origin", sha]);
    const archive = run("git", ["archive", "--format=tar", sha], {
      maxBuffer: 256 * 1024 * 1024,
    });
    run("tar", ["-xf", "-", "-C", release], {
      input: archive,
      stdio: ["pipe", "pipe", "pipe"],
    });
    for (const item of [
      "backend/.env",
      ".env",
      ".env.local",
      ".env.production",
      ".env.production.local",
      "backend/uploads",
    ]) {
      const source =
        item === "backend/uploads" ? sharedUploads : join(root, item);
      if (!existsSync(source)) {
        if (!item.startsWith("backend/")) continue;
        throw new DeploymentError(`Required shared path is missing: ${item}`);
      }
      rmSync(join(release, item), { recursive: true, force: true });
      symlinkSync(realpathSync(source), join(release, item));
    }
    const backend = join(release, "backend"),
      buildEnv = { ...env, ...config };
    run("pnpm", ["install", "--frozen-lockfile", "--prod=false"], {
      cwd: release,
    });
    run("pnpm", ["install", "--frozen-lockfile", "--prod=false"], {
      cwd: backend,
      env: buildEnv,
    });
    run("pnpm", ["run", "prisma:generate:postgres"], {
      cwd: backend,
      env: buildEnv,
    });
    run("pnpm", ["run", "build"], { cwd: backend, env: buildEnv });
    run("pnpm", ["run", "build"], { cwd: release });
    if (
      !existsSync(join(release, "dist/index.html")) ||
      !existsSync(join(backend, "dist/src/server.js"))
    )
      throw new DeploymentError("Built release artifacts are missing.");
    // Compiled modules resolve ../uploads under dist, while tsx resolves under backend.
    // Both paths must retain the existing runtime upload store across releases.
    rmSync(join(backend, "dist/uploads"), { recursive: true, force: true });
    symlinkSync(sharedUploads, join(backend, "dist/uploads"));
    if (env.FIREBASE_WEB_API_KEY) {
      log("Verifying Firebase production configuration and outbound credentials.");
      let diagnostic = "", failed = false;
      try {
        diagnostic = run(process.execPath, ["--import", "tsx", "scripts/auth-diagnostics.ts"], {
          cwd: backend,
          env: { ...env, ...base.env, ...runtimeConfig, NODE_ENV: "production" },
        }).toString();
      } catch (error) {
        failed = true;
        diagnostic = error.stdout?.toString() || "";
      }
      for (const line of diagnostic.split("\n").filter(Boolean)) {
        try {
          const row = JSON.parse(line);
          log(JSON.stringify(Object.fromEntries(["check", "ok", "credentialMode", "host", "status", "code", "configurationReason", "configuration", "transient"].filter(key => row[key] !== undefined).map(key => [key, row[key]]))));
          if (row.ok === false) failed = true;
        } catch { failed = true; }
      }
      if (failed || !diagnostic.trim()) {
        log("Firebase authentication preflight failed; activation and migrations were not started.");
        throw new DeploymentError("Firebase production authentication preflight failed.");
      }
    }
    log("Creating and validating a database backup before migrations.");
    const database = new URL(config.DIRECT_URL || config.DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(database.protocol))
      throw new DeploymentError("Production deployment requires PostgreSQL.");
    const pgEnv = {
      ...env,
      PGHOST: database.hostname,
      PGPORT: database.port || "5432",
      PGUSER: decodeURIComponent(database.username),
      PGPASSWORD: decodeURIComponent(database.password),
      PGDATABASE: decodeURIComponent(database.pathname.slice(1)),
      ...(database.searchParams.get("sslmode")
        ? { PGSSLMODE: database.searchParams.get("sslmode") }
        : {}),
    };
    const backup = join(backups, `${sha}-${Date.now()}.dump`);
    run("pg_dump", ["--format=custom", "--file", backup], { env: pgEnv });
    chmodSync(backup, 0o600);
    run("pg_restore", ["--list", backup], { env: pgEnv });
    run("pnpm", ["run", "prisma:migrate:postgres"], {
      cwd: backend,
      env: buildEnv,
    });
    // Database migrations are forward-only; application rollback never restores old data.
    previousDist = existsSync(dist) ? realpathSync(dist) : null;
    if (!previousDist)
      throw new DeploymentError(
        "Existing frontend release is required for rollback.",
      );
    const currentConfig = join(release, "ecosystem.config.cjs");
    writeFileSync(
      currentConfig,
      `module.exports=${JSON.stringify({ apps: [{ ...base, interpreter: process.execPath, cwd: backend, script: join(backend, "dist/src/server.js"), env: { ...base.env, ...runtimeConfig, RELEASE_SHA: sha, NODE_ENV: "production" } }] })};\n`,
      { mode: 0o600 },
    );
    // Keep a physical legacy dist intact for first-deploy rollback.
    if (previousDist === dist) {
      const savedDist = join(releases, `legacy-frontend-${Date.now()}`);
      renameSync(dist, savedDist);
      previousDist = savedDist;
      switched = true;
    }
    switched = true;
    const pending = join(root, ".dist-next");
    rmSync(pending, { force: true });
    symlinkSync(join(release, "dist"), pending);
    renameSync(pending, dist);
    pm2Start(currentConfig, join(backend, "dist/src/server.js"), backend);
    await probe(sha);
    const publicOrigin = env.DEPLOY_PUBLIC_ORIGIN || "https://thezawana.com";
    const publicReady = JSON.parse(
      run("curl", [
        "--fail",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        `${publicOrigin}/api/ready`,
      ]).toString(),
    );
    if (publicReady.status !== "ok" || publicReady.release !== sha)
      throw new DeploymentError(
        "Public API did not serve the expected ready release.",
      );
    const html = run("curl", [
      "--fail",
      "--silent",
      "--show-error",
      "--max-time",
      "20",
      publicOrigin,
    ]).toString();
    const expected = readFileSync(
      join(release, "dist/index.html"),
      "utf8",
    ).match(/src="([^\"]*\/assets\/[^\"]+\.js)"/)?.[1];
    if (!expected || !html.includes(expected))
      throw new DeploymentError(
        "Public frontend did not serve the expected release assets.",
      );
    run("pm2", ["save"]);
    log(`Release ${sha} is ready; frontend and database checks passed.`);
  } catch (error) {
    writeFileSync(
      join(backups, `failure-${Date.now()}.log`),
      String(error?.stack || error) + "\n" + String(error?.stderr || ""),
      { mode: 0o600 },
    );
    if (switched) {
      log(
        "Activation failed. Restoring the previous application and frontend; database changes remain forward-only.",
      );
      try {
        const pending = join(root, ".dist-next");
        rmSync(pending, { force: true });
        symlinkSync(previousDist, pending);
        renameSync(pending, dist);
        pm2Start(rollbackConfig, base.script, base.cwd);
        await probe(
          previous.env?.RELEASE_SHA || undefined,
          !previous.env?.RELEASE_SHA,
          previous.env?.PORT || previous.PORT || config.PORT || "8000",
        );
        run("pm2", ["save"]);
      } catch {
        throw new DeploymentError(
          "Deployment failed and application rollback did not become healthy. Operator intervention is required; backup and previous release are retained.",
        );
      }
    }
    throw new DeploymentError(
      "Deployment failed. Existing/previous application artifacts and database backup were retained. Review restricted server logs.",
    );
  }
}
const entry = process.argv[1];
const ownPath = fileURLToPath(import.meta.url);
const directEntry = entry === "-"
  ? ownPath === resolve("[eval1]")
  : !!entry && ownPath === resolve(entry);
if (directEntry) {
  deployRelease(
    process.argv[2],
    process.argv[3] || "/var/www/zawana-app",
  ).catch((error) => {
    console.error(
      error instanceof DeploymentError
        ? error.message
        : "Deployment preflight failed. Verify runtime, shared paths and PM2 configuration.",
    );
    process.exitCode = 1;
  });
}
