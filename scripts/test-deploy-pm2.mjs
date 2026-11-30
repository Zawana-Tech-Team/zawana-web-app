import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { deployRelease } from "./deploy-release.mjs";
const workspace = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.DEPLOY_PM2_CLI)
  throw new Error(
    "Set DEPLOY_PM2_CLI to an installed PM2 CLI. The test uses a separate temporary PM2_HOME.",
  );
const root = realpathSync(mkdtempSync(join(tmpdir(), "zawana-pm2-release-"))),
  pm2 = resolve(process.env.DEPLOY_PM2_CLI);
const socket = createServer();
await new Promise((r) => socket.listen(0, "127.0.0.1", r));
const port = socket.address().port;
await new Promise((r) => socket.close(r));
const env = {
  ...process.env,
  PM2_HOME: join(root, "pm2-home"),
  PATH:
    process.execPath.slice(0, process.execPath.lastIndexOf("/")) +
    ":" +
    process.env.PATH,
  DEPLOY_HEALTH_ATTEMPTS: "20",
  DEPLOY_HEALTH_DELAY_MS: "100",
};
const pm = (...args) =>
  execFileSync(process.execPath, [pm2, ...args], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
const script =
  "import http from 'node:http';http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:'ok',release:process.env.RELEASE_SHA,cwd:process.cwd()}));}).listen(Number(process.env.PORT),'127.0.0.1');";
mkdirSync(join(root, "backend/dist/src"), { recursive: true });
mkdirSync(join(root, "backend/dist/uploads"), { recursive: true });
mkdirSync(join(root, "dist"));
writeFileSync(join(root, "backend/package.json"), '{"type":"module"}');
symlinkSync(
  join(workspace, "backend/node_modules"),
  join(root, "backend/node_modules"),
);
writeFileSync(
  join(root, "backend/.env"),
  `DATABASE_URL=postgresql://test:synthetic@127.0.0.1:5432/qa\nPORT=${port}\n`,
);
writeFileSync(join(root, "backend/dist/src/server.js"), script);
writeFileSync(join(root, "dist/index.html"), "old frontend");
writeFileSync(
  join(root, "old.config.cjs"),
  "module.exports=" +
    JSON.stringify({
      apps: [
        {
          name: "zawana-backend",
          script: join(root, "backend/dist/src/server.js"),
          cwd: join(root, "backend"),
          interpreter: process.execPath,
          exec_mode: "fork",
          env: { PORT: String(port), RELEASE_SHA: "b".repeat(40) },
        },
      ],
    }),
);
let expected = "a".repeat(40),
  rejectFrontend = false;
const execute = (command, args, settings) => {
  if (command === "pm2")
    return execFileSync(process.execPath, [pm2, ...args], settings);
  if (command === "pnpm" && args[0] === "--version")
    return Buffer.from("10.30.3");
  if (command === "git" && args[0] === "rev-parse")
    return Buffer.from(expected);
  if (command === "tar") {
    const release = args[3];
    mkdirSync(join(release, "backend"), { recursive: true });
    writeFileSync(join(release, "backend/package.json"), '{"type":"module"}');
  }
  if (command === "pnpm" && args[1] === "build") {
    const backend = settings.cwd.endsWith("/backend"),
      output = join(settings.cwd, backend ? "dist/src" : "dist");
    mkdirSync(output, { recursive: true });
    writeFileSync(
      join(output, backend ? "server.js" : "index.html"),
      backend ? script : '<script src="/assets/new.js"></script>',
    );
  }
  if (command === "pg_dump") writeFileSync(args[2], "synthetic archive");
  if (command === "curl") {
    if (args.at(-1).startsWith("http://127.0.0.1"))
      return execFileSync(command, args, settings);
    return Buffer.from(
      args.at(-1).endsWith("/api/ready")
        ? JSON.stringify({ status: "ok", release: expected })
        : rejectFrontend
          ? "old frontend"
          : '<script src="/assets/new.js"></script>',
    );
  }
  return Buffer.alloc(0);
};
try {
  pm("start", join(root, "old.config.cjs"));
  await deployRelease(expected, root, { env, execute });
  let current = await fetch(`http://127.0.0.1:${port}/api/ready`).then((r) =>
    r.json(),
  );
  assert.equal(current.release, expected);
  assert.match(current.cwd, /\.releases/);
  const firstRelease = expected,
    firstCwd = current.cwd;
  expected = "c".repeat(40);
  rejectFrontend = true;
  await assert.rejects(
    deployRelease(expected, root, { env, execute }),
    /Deployment failed/,
  );
  current = await fetch(`http://127.0.0.1:${port}/api/ready`).then((r) =>
    r.json(),
  );
  assert.equal(current.release, firstRelease);
  assert.equal(current.cwd, firstCwd);
  assert.equal(
    readFileSync(join(root, "dist/index.html"), "utf8"),
    '<script src="/assets/new.js"></script>',
  );
  console.log(
    "PASS real isolated PM2: switches script/cwd/release and restores the prior release after failed activation.",
  );
} finally {
  try {
    pm("kill");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
