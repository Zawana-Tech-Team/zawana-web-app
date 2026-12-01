# Verified releases on Zeus

## Release contract

`.github/workflows/cd.yml` runs only after the entire `CI` workflow succeeds for a push to this repository's `main` branch. Pull requests, forks and failed checks cannot deploy. It checks out and sends the exact tested SHA to the server. The server rejects a SHA that is no longer `origin/main`, preventing a slower, older CI run from replacing newer code.

`flock` serializes server deployments. GitHub also queues production deployments without cancelling an activation already in progress. No deployment was executed while implementing these changes.

## Server and GitHub prerequisites

Before merging this pipeline change, configure these existing repository/environment secrets: `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY`, and optionally `SERVER_PORT` (defaults to 22). Add **`SERVER_SSH_KNOWN_HOSTS`** with the server's trusted OpenSSH known-host entry, verified independently with the server operator. For a nonstandard SSH port, use the `[hostname]:port` entry. Missing trust configuration fails closed; the workflow never accepts an unknown host automatically.

The `production` GitHub environment can supply these secrets and any desired reviewer/branch protection rules. Naming the environment in YAML does not create approval protection by itself.

The SSH account needs:

- Node **22** and pnpm **10.30.3** on its noninteractive SSH `PATH`.
- Git, tar, curl, flock, PM2, and PostgreSQL `pg_dump`/`pg_restore`. Use PostgreSQL backup tools compatible with the production database server version.
- An existing checkout at `/var/www/zawana-app`, an existing frontend `dist`, and exactly one fork-mode PM2 application named `zawana-backend`. Cluster configurations deliberately require a separate reviewed migration.
- Readable `backend/.env` with PostgreSQL `DATABASE_URL`, optional `DIRECT_URL` for the direct migration/backup connection, and the existing application settings. Both URLs must identify the same application database. Keep externally injected PM2 settings consistent with this file.
- Read/write access to the existing runtime uploads and enough disk space for isolated dependency installs, built releases and database backups.
- The reverse proxy's existing frontend root `/var/www/zawana-app/dist` must follow symlinks. Public `/api/ready` must reach the backend without authentication or cached responses. The default public origin is `https://thezawana.com`.

The script reuses the running server's upload store, including the compiled `backend/dist/uploads` layout. Both source and compiled paths in new releases point to that store. It preserves `backend/.env` and optional Vite root `.env`, `.env.local`, `.env.production` and `.env.production.local` files via symlinks. Relative `GOOGLE_APPLICATION_CREDENTIALS` paths become absolute using the previous application's working directory. Other externally provisioned files must use stable absolute paths; do not place credentials inside disposable releases.

Server tooling, secret values, proxy symlink permissions and real SSH/PM2 behavior must be checked on the host before release. Local tests simulate command failures, and an optional isolated test verifies actual PM2 process replacement; neither certifies the live server configuration.

## Activation and recovery

`scripts/deploy-release.mjs`:

1. Creates `.releases/<tested-sha>-<timestamp>` from that exact Git archive; the running checkout is not overwritten. Git archive attributes exclude the retained local `.pnpm-store` cache and its historical database from release artifacts.
2. Installs both dependency trees with frozen pnpm locks, generates the PostgreSQL client, and builds backend and frontend before touching migrations or the running application.
3. Writes a restricted custom-format database backup under `.deploy-backups` and validates its archive directory with `pg_restore --list`. This validates the archive format, not a full restore rehearsal.
4. Applies existing forward migrations. Build, backup or migration failure prevents activation.
5. Retains the old frontend, switches the frontend symlink, and replaces the PM2 fork process with the new compiled backend and its release SHA. Explicit replacement matters: reloading a process name can otherwise retain its old script path despite changed environment variables. Existing PM2 runtime/restart/log settings are retained for the supported fork configuration.
6. Requires database readiness with the matching SHA locally and through the public API, then checks that the public HTML serves the expected frontend asset URL. Only then does it save PM2 state.
7. On activation failure, restores the previous frontend and PM2 configuration, checks the previous app, and fails the deployment. Previous releases exposing readiness must match their old SHA. The first rollback to a legacy app uses its existing `/api/health` contract; this only proves liveness, because that older app has no database-readiness endpoint.

Application rollback **does not restore the database**: restoring an earlier dump automatically would discard writes made since backup. Migrations must remain compatible with the previous application during rollout. An unsuccessful migration or an incompatible schema requires operator investigation; do not reset migrations or restore data blindly.

Diagnostics, rollback PM2 configurations (which can contain secrets) and database backups have restricted permissions. Consult `.deploy-backups/failure-*.log` on the server. A rollback that cannot become healthy explicitly requires operator intervention. Host/power loss or forced termination during activation also requires an operator to inspect the current symlink, PM2 process and latest retained rollback configuration before retrying. No pipeline can recover from an unreachable host by itself.

Releases/backups are retained rather than automatically deleted. Establish monitored disk space, off-host encrypted backup retention and periodic restore rehearsals. Never remove the upload store or a release still used by PM2 or the frontend symlink. Initial releases may still reference the legacy upload directory, which must be retained.

## Local verification

Use Node 22:

```sh
node --test scripts/test-deploy-release.mjs
node scripts/verify-stabilization.mjs
node scripts/run-browser-journeys.mjs
```

To verify an installed PM2 CLI against temporary fixture processes (without touching its normal PM2 daemon), run:

```sh
DEPLOY_PM2_CLI=/absolute/path/to/pm2/bin/pm2 node scripts/test-deploy-pm2.mjs
```

This uses a separate temporary `PM2_HOME`, real process activation, local HTTP readiness and rollback. Git/build/database commands are fixture substitutes; no application database is used. It was verified locally with PM2 7.1.2. Keep it separate from live host validation and provider/database regression tests.

The deployment suite covers successful activation, stale revisions, failed builds/backups/migrations/restarts, local readiness and release-identity failures, public API/frontend mismatches, legacy rollback, failed rollback, protected backup permissions and shared compiled uploads. Backend tests exercise `/api/ready` success, cache prevention and sanitized database failure responses. Existing `/api/health` remains unchanged.

The broader application lint gate uses the existing rules across all frontend/backend source and Prisma seed code, alongside all seven existing domain gates. CI remains the release authority; local passing checks do not imply an unpushed revision has passed GitHub Actions.
