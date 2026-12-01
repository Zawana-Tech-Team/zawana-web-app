# Production stabilization audit — 30 November 2026

The follow-up section below records the subsequently authorized CI/CD hardening and source refactoring. Its results supersede the initial audit findings where stated.

## Scope and preservation

Audited the React/Vite frontend, Express API, shared helpers, Prisma SQLite/PostgreSQL configurations and migration history, role/authentication boundaries, package manifests and locks, verification scripts, GitHub Actions, deployment workflow, and operational documentation. There is no mobile application inside this repository; a separate sibling repository was not changed or certified by this audit.

The working tree already contained authorized notification, navigation and coach UI work at the start. Those changes were preserved. This report describes additional audit work, not a redesign. No API endpoints, roles, financial rules, booking rules, schema fields, migration files, application dependencies or product features were removed. No configured application database was used as a regression fixture.

The read-only transaction handler was moved from `backend/src/server.ts` into `backend/src/routes/transactionQueries.ts` using `registerTransactionQueryRoutes(app, prisma)`. Its authentication middleware, route registration position, role/business scopes, category/date/payment filters, legacy unpaginated response, pagination, ordering and aggregate calculations remain identical. A source comparison confirmed the handler was copied unchanged apart from indentation. Its unchanged app-level registration still exposes `GET /api/transactions`.

## Baseline

| Check | Initial result |
| --- | --- |
| Frontend production build | Pass |
| Backend production build | Pass |
| Backend tests, Node 26.11.1 | 325 passed, 3 PostgreSQL-only skipped, 0 failed |
| Backend tests, CI Node 22.23.5 | 325 passed, 3 PostgreSQL-only skipped, 0 failed |
| Stabilization, rescheduling, attendance, package and cinematic lint | Pass |
| Gym lint | Four unused-binding errors |
| Private-course lint, previously absent from verification script | One unnecessary callback dependency |
| Broad diagnostic lint outside existing configured gates | 135 errors and one unused-directive warning |
| Initial 32 CI browser command variants | 11 passed, 21 failed; investigated rather than disabled |
| Root and backend frozen pnpm lockfile validation | Pass, pnpm 10.30.3 |
| npm manifest/package-lock dependency equality | Root, backend and verification tooling match |

The initial browser failures included obsolete coach headings, an expectation that resolved notifications are deleted, selectors for the old staff table, a manually seeded incomplete request snapshot, interaction with the login notification opt-in, and one local Chrome code-signature launch failure. Subsequent runs distinguish test repairs from transient host failures. A failed assertion is never replaced with an unconditional pass.

The latest existing hosted execution inspected was [CI run 46369421717](https://github.com/Zawana-Tech-Team/zawana-web-app/actions/runs/46369421717), commit `0c20f59cdcd5616b9f3763610fd00ea9c57d9a18`. Its `verify`, `postgres-courts` and `postgres-badminton` jobs passed. Its browser job failed because the test expected a resolved notification to disappear. Later browser steps were skipped by Actions after that failure. This is evidence for the existing remote commit, not a claim that unpushed audit changes have run remotely.

## Implemented changes

### Verified cleanup

Removed 76 unused import bindings across 12 files. For imports with remaining bindings, module evaluation is preserved. Whole external import declarations were removed only for unused React types or packages verified to declare `sideEffects: false` (Lucide, Recharts, React Router). Local modules whose initialization might matter were retained when their entire import was unused.

| File | Removed bindings |
| --- | --- |
| `src/context/AuthContext.tsx` | `GoogleAuthProvider` |
| `src/pages/AdminManagement.tsx` | `Clock3`, `MoreHorizontal` |
| `src/pages/AdminTable.tsx` | `ArrowRight`, `Check`, `ShoppingBag`, `Badge`, `Stat`, `Logo`, `Empty` |
| `src/pages/Classes.tsx` | `ReactNode`, `FormEvent`, `Link`, `useNavigate`, `ArrowRight`, `Check`, `ShoppingBag`, `Search`, `Stat`, `Logo`, `Empty`, `courts`, `memberships`, `products`, `revenue`, `performance`, `LineChart`, `Line`, `ResponsiveContainer`, `CartesianGrid`, `XAxis`, `YAxis`, `Tooltip`, `BarChart`, `Bar` |
| `src/pages/Community.tsx` | `ReactNode`, `FormEvent`, `useState`, `Link`, `useNavigate`, `ArrowRight`, `Check`, `ShoppingBag`, `Search`, `Button`, `Badge`, `Stat`, `Logo`, `Empty`, `LineChart`, `Line`, `ResponsiveContainer`, `CartesianGrid`, `XAxis`, `YAxis`, `Tooltip`, `BarChart`, `Bar` |
| `src/pages/GymCheckIn.tsx` | `Check` |
| `src/pages/GymEnrollments.tsx` | `Check` |
| `src/pages/Operations.tsx` | `DeskBlock`, `useNavigate`, `Printer`, `Clock3`, `MoreHorizontal`, `XCircle`, `LockKeyhole`, `Ban`, `put`, `del` |
| `src/pages/ReviveClinicFO.tsx` | `Stethoscope`, `UsersRound` |
| `backend/src/routes/bookings.ts` | `roles` |
| `backend/src/routes/gymManagement.ts` | `lockEnrollment`, `activateGymEnrollment` |
| `backend/src/services/bookingRefunds.ts` | `Booking` |

Also removed the never-read, uninitialized test variable `attempt` in `backend/tests/gym-management.test.ts` and the tracked root `.DS_Store` (OS metadata). Added ignore rules for future OS files, local pnpm caches and generated audit artifacts. No source module, existing application asset, application dependency, business helper or data file was deleted. Three uploads created during isolated browser tests were moved out of the workspace to `/tmp/zawana-audit-upload-backup`; copies remain available there. In particular, the tracked `.pnpm-store` directory contains a historical database copy and is retained for explicit data review.

### Maintainability and lifecycle

- Separated transaction queries from the large API entrypoint without changing the handler or its registration order.
- Captured the opening navigation trigger inside its effect so cleanup restores focus to the same element; keyboard trapping, scroll restoration and inert handling remain intact.
- Removed the module-level constant `base` from a private-course callback dependency list; the request URL and changing query dependency remain identical.
- Corrected documentation for Firebase-default authentication, development-only database auth, production PostgreSQL, the compiled backend entrypoint `backend/dist/src/server.js`, and the actual provider order.

### Correctness repairs within existing workflows

- Admin dashboard request/refund attention links now open their existing corresponding tabs rather than the generic booking-history tab. Counts, API shape, financial records and processing rules are unchanged.
- A private-course affected notice retains its visible Admin Handle control but disables it to match the existing server restriction. A regression verifies both the disabled control and HTTP 400 rejection. Rental Admin assistance remains actionable; private self-rescheduling and refund review remain actionable.
- Corrected chapter overlap on short phone, tablet and landscape viewports. The existing text, booking links, chapter navigation, 3D experience and touch targets remain present; only responsive spacing/type sizing and landscape booking-card placement change. This is a bounded fit correction, not a product redesign.

### Regression harness and CI

- Added `scripts/browser-journeys.mjs`, a shared inventory of all 40 command variants previously distributed across CI and local stabilization verification, plus 20 additional unique journeys found in the repository. This includes four browser-push roles and the navigation badge journey. No prior journey was removed. The three-line court-desk alias is represented by its identical reviewed-rescheduling target, avoiding duplicate execution. The final shared inventory has 60 command variants.
- Added a runner which executes the full inventory, records per-command status/duration/timeouts, saves `artifacts/browser-journeys.json`, and exits nonzero if any journey fails. Earlier failures no longer conceal later browser results. Each journey retains its own isolated fixture/database and assertions.
- Added a shared seven-domain lint runner, including the previously omitted gym, attendance, packages, cinematic and private-course gates. Generated build/cache directories are excluded from filesystem enumeration; application source rules are unchanged.
- Added a browser context helper for journeys unrelated to notification permission. It clicks the real **Not now** control when the opt-in would intercept an action. Dedicated notification/push journeys continue testing opt-in themselves. It does not mock authorization, payments, request decisions, or API results.
- Updated obsolete UI assertions to current approved headings, history cards/detail dialogs and persistent resolved notifications. Repaired an admin dashboard test fixture to include the full original booking snapshot so normal stale-request cleanup does not invalidate fabricated data.
- Updated CI actions to verified Node 24 runtime releases: checkout/setup-node/upload-artifact v7 and pnpm/action-setup v6. The application/test runtime remains Node 22; pnpm remains 10.30.3. [Checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node), [upload-artifact](https://github.com/actions/upload-artifact), [pnpm action](https://github.com/pnpm/action-setup).
- Added npm cache keys covering all three npm lockfiles; retained pnpm frozen installs, both real PostgreSQL service jobs, schema validation, client generation, type checking and production builds. Retained `contents: read` and push/pull-request triggers.
- Added PostgreSQL manual-payment/receipt-idempotency checks against a separate `manual_qa_ci` database in CI. The optional local PostgreSQL harness now generates a client inside a disposable backend copy, avoiding replacement of the app client and unsupported Node 22 module-hook/test-isolation options.
- Regression updates exercise package password verification, the member private-course review step, pending-request count labels, real calendar month navigation and completed modal dismissal. The older customer test now checks the approved member self-payment rule; financial assertions remain explicit. Private-course API cash/handover checks are retained alongside current booking-page redirects, rather than restoring removed finance screens.
- The initial audit left CD unchanged. The user subsequently authorized the remaining safeguards; the follow-up below records the implemented pipeline changes. No deployment was triggered.

## Architecture, performance and security findings

The application already lazy-loads route modules, batches independent dashboard queries, handles stale fetches in several booking/payment views, keeps operational action counts separate from notification read state, and protects payments/refunds with server validation, transactional writes and idempotency. These behaviors were retained. Removing unused bindings is a maintenance improvement; no unmeasured render, latency or bundle reduction is claimed. The main production bundle remains approximately 497 kB before gzip (150.83 kB gzip in the final build).

Areas retained for review:

1. The follow-up extracted court/history, package activation, coach bookings, shared operations primitives, both POS components, user management and package routes. The entrypoints still span several domains; further splits can be incremental. Legacy gym functionality and uncertain helpers remain intact.
2. The follow-up corrected the reported hook dependencies with stable callbacks, functional state updates and primitive selection snapshots. The broader application source lint gate now reports zero errors or warnings. Browser journeys verify selections and lifecycle behavior.
3. Transaction category filtering currently materializes matching booking IDs. Replacing it with relation queries requires verifying legacy receipt fallbacks and pagination totals on both providers. It was retained.
4. There are two package manager lock families, rolling `latest` manifest ranges, explicit root pnpm build-approval values (corrected from placeholders during the follow-up), and backend architecture restrictions for Windows/Linux x64. Existing frozen installations succeed; standardizing installers/architectures should be a separate compatibility change.
5. Authentication rate limits are process-local. Multi-process/global limits, shutdown/draining of background workers, and deployment readiness are operational follow-ups, not changed business behavior in this audit.
6. The follow-up replaced direct-push CD with successful-CI gating, exact revisions, frozen installs, pre-migration builds/backups, readiness checks and application rollback. Server prerequisites and the new trusted-host secret still require host configuration; see [deployment runbook](deployment-runbook.md). No live deployment is certified.
7. The repository tracks 80 `.pnpm-store` files, including stale source, migrations and a historical `dev.db`. There are no current application/CI references or file-link dependencies to that cache. It is now ignored for future additions, and `.gitattributes` excludes it from deployment archives. Its existing tracked database was not deleted; historical repository exposure still requires a separate data-retention review.
8. The follow-up pins the Prisma config dependency `deepmerge-ts` to patched 8.0.2 through targeted npm and pnpm overrides, retaining Prisma 6.19.3. Root and backend full dependency audits now report zero advisories. Both lockfiles agree, both schema validators run, and SQLite/PostgreSQL tests and client generation exercise compatibility. The upstream major changes affect merge semantics, so retain these CLI checks when updating Prisma; do not blindly remove the pin. [Advisory](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), [upstream compatibility notes](https://github.com/RebeccaStevens/deepmerge-ts/releases/tag/v8.0.0).

The initial broad diagnostic lint improved from 135 errors to 58 errors and one warning. The follow-up resolves the remaining findings without rule suppressions. `eslint.application.config.mjs` now applies the established rules to all frontend/backend application source and Prisma seed code, alongside the seven original domain configurations. Protected-field destructuring still removes refresh tokens, passwords and enrollment snapshots; awaited writes remain awaited. Unused legacy helpers with uncertain business purpose are retained in named modules/exports rather than discarded.

## Initial audit verification results

| Final check | Verified result |
| --- | --- |
| Seven configured ESLint domains | All pass, unchanged source rules |
| Frontend strict TypeScript + production build | Pass |
| Backend strict TypeScript + production build | Pass |
| Isolated PostgreSQL-generated client + backend typecheck | Pass |
| Backend Node 22 suite | 325 passed, 3 provider-conditional skips, zero failures |
| Real PostgreSQL 16 court API/concurrency suite | 4 passed, zero failures |
| Real PostgreSQL 16 badminton category/migration suite | 12 passed; 2 SQLite-only cases excluded in this provider run |
| Real PostgreSQL 16 manual-payment suite | 12 passed, zero failures |
| Shared browser inventory | 60/60 passed after repairs and targeted reruns |
| Responsive production-preview sweep | All 22 viewports pass, including 320×568, 768×650 and landscape; low-power/reduced-motion/orientation checks pass |
| SQLite and PostgreSQL schema validation | Pass |
| Schema/migration SHA-256 preservation | All 91 initially recorded hashes unchanged |
| Workflow syntax/static checks | actionlint passes for CI and unchanged CD |
| Final diff whitespace checks | Pass |
| Dependency and lockfile changes | None |
| Production CD changes/deployment | None |

Browser coverage includes sign-in/expired sessions and role isolation; booking/history pagination; memberships and early renewal; attendance/QR/session deductions; user/coach/package/category CRUD and password verification; ordinary court/private booking; grouped requests and independent responses; lower-price acknowledgement and additional member payment; staff moves, available-only time selection and collision recovery; coach proposal approval/rejection; refunds, duplicate submission and unchanged ledger snapshots; persistent inboxes, navigation counts, sound and all four push roles; finance/content/public navigation/profile; mobile dialogs and 3D layouts.

Results combine complete per-journey runs with targeted reruns after fixing specific failures. They are local equivalents of CI, not a single new GitHub-hosted execution. Detailed local logs are under `/tmp/zawana-audit-*`; the consolidated per-command result file is `artifacts/audit-browser-results.json` (generated, ignored by Git). The checked-in runner writes its own `artifacts/browser-journeys.json` on subsequent full runs.

Reproduce standard checks with `node scripts/verify-stabilization.mjs`; add `--browser` for the complete browser inventory. Browser fixtures require installed Chromium/Chrome and verification tooling. Real PostgreSQL tests require disposable databases and the existing guarded test environment variables; CI provisions these explicitly. The optional manual-payment harness accepts `MANUAL_PG_TOOLS` pointing to separately installed embedded-postgres tooling, and was validated using PostgreSQL 16.16 locally.

## Authorized follow-up — 1 December 2026: release hardening and maintainability

Implemented locally after the user requested the remaining work:

- CI now includes a broader application lint gate, high-severity dependency audits, and deployment safeguard tests. CD runs only after the complete CI workflow passes for a same-repository main push, and deploys that exact SHA. A stale main revision is rejected on the server.
- Deployment uses isolated releases, frozen root/backend installs, complete builds before migration, restricted PostgreSQL backups, database/release readiness checks locally and publicly, frontend asset verification, and automatic application rollback after failed activation. Existing uploads and PM2 fork settings survive release changes. Database rollback is deliberately manual to preserve newer writes. See [the operational contract and host prerequisites](deployment-runbook.md).
- Reduced the operations entrypoint from 5,560 to 3,458 lines and the API entrypoint from 4,580 to 3,911 lines relative to HEAD, by moving responsibilities into named modules. No bundle-size or latency improvement is inferred from line counts.
- Extracted `CoachBookings`, `CourtDesk`, `StaffBookingWorkspace`, `BadmintonPackageActivation`, `CafePOS`, `StorePOS` and shared operations primitives. User management, badminton package CRUD and readiness now have dedicated backend route modules. Routes retain their app-level registration positions; source comparisons confirm user-management and badminton-package handlers were copied exactly apart from indentation and imports.
- Fixed the remaining lint findings with stable callbacks, complete memo inputs, functional selected-state updates, and selection snapshots which avoid a price-refresh fetch loop. Retained validation, transactional writes, credential stripping and legacy domain code.
- Replaced root pnpm build-approval placeholders with explicit booleans matching the already approved backend Firebase/protobuf installation behavior. Isolated frozen installs succeed with Node 22.
- Patched the Prisma tooling advisory using a narrowly scoped dependency override; no Prisma major upgrade, schema edit, data cleanup or migration rewrite was introduced.
- Isolated Vite dependency caches for browser fixture API ports so concurrent QA servers do not reset each other's selected dates through cache-triggered reloads. Corrected renewal dialog-dismissal synchronization, waited for calendar rendering before month navigation, and kept the active-Admin sync fixture visible while the FO session writes. Standardized optional notification prompt dismissal in the action journey.
- Preserved one verified generated browser-test upload outside the workspace at `/tmp/zawana-remaining-upload-backup`, with its checksum and matching disposable fixture recorded. Other uploads and historical data were retained.
- Added [the deployment runbook](deployment-runbook.md) and updated the developer module map. No push, production database operation or deployment was executed.

| Follow-up check | Local result |
| --- | --- |
| Broader source lint plus seven original domains | Pass; zero errors/warnings |
| Frontend and backend production builds | Pass |
| Backend tests, CI Node 22 | 327 pass; 3 provider-conditional skips |
| Readiness route tests | Healthy response and sanitized 503 both pass; actual server middleware smoke also passes |
| Deployment safeguard tests, Node 22 | 18 pass |
| Actual PM2 process replacement and rollback | Pass, isolated PM2 7.1.2 daemon |
| Real PostgreSQL court / badminton / manual payment suites | 4 / 12 / 12 pass; badminton excludes 2 SQLite-only cases |
| PostgreSQL-generated client and backend typecheck | Pass in disposable workspace |
| SQLite and PostgreSQL schema validation | Pass |
| Root/backend full dependency audits | Zero advisories |
| Root/backend frozen pnpm lock validation | Pass |
| CI/CD workflow static validation | actionlint passes |
| Full browser rerun | All 60 variants verified: 55 first-pass successes plus 5 successful targeted reruns |

The full local inventory completed with five failed cases, then all five targeted reruns passed after the test/cache/visibility corrections described above. The gym rerun also explicitly asserts that the scoped Upcoming filter is selected before reading scheduled participants. The raw `artifacts/browser-journeys.json` retains the original failures; `artifacts/remaining-browser-results.json` records both initial results and successful rerun logs. This is not a claim that one uninterrupted run or a new hosted execution was green.

The earlier hosted CI failure is still the latest inspected remote result. These changes remain local until committed and pushed. New CD also requires the trusted SSH host secret and the server prerequisites documented in the runbook; local mocked deployment tests cannot establish live host readiness.

## Limits

- New GitHub-hosted CI execution requires pushing these local changes. No push, deployment, external notification message or production database action was performed.
- Browser notification tests use isolated fixtures and controlled browser/service-worker delivery; they do not prove delivery through a live external push provider on every operating system.
- No mobile application build is certified, because this repository contains the web/API application.
- No live production load test, real payment-provider settlement, or manual production role walkthrough is claimed.

## Hosted CI follow-up — 1 December 2026

The supplied hosted browser log passed 55 of 60 variants. Failures were the private-course request retry test and all four Chrome push roles. The push assertions now inspect Chrome's actual `ServiceWorkerRegistration.getNotifications()` store instead of an injected worker-global spy, which is not durable across worker restarts. The request-error test still asserts its Retry control and nonempty error state, then recovers through the stable explicit Refresh control after removing the failure route; polling can remove the transient Retry control before a subsequent click. Financial and permission assertions remain intact.

All five affected variants pass locally on Node 22 after these corrections. These targeted results do not certify the subsequent hosted Linux execution; its new run must confirm the fix.

### Second hosted browser failure

Run 46539532997 passed the backend/build and both PostgreSQL jobs, but the browser job again passed 55/60. The private-course retry correction passed remotely. Remaining failures were the request-dialog initial bounds assertion and four push variants under Linux's default Playwright headless-shell executable. The bounds test now waits up to five seconds for the exact same geometry criteria after resizing/opening. Native push tests select `channel: chromium` when an installed Chrome path is unavailable, using full Chromium's new headless mode instead of headless shell. No notification assertions are skipped or mocked. The rescheduling journey passes locally. This Mac cannot install the current Playwright Chromium build (mac13 unsupported), so the subsequent hosted run must validate that browser-specific change.

### Third hosted browser result and synchronization corrections

Run 46565146074 passed 56/60 browser variants, with all three other CI jobs green. Full Chromium passed native push for Admin, member and FO; the coach variant exceeded the five-second notification wait. The notification wait now permits 20 seconds for a single delivery (no resending or skipped assertions), and reports worker account, permission and seen-state on failure. Private-course pagination already had a stale-response guard; its test now waits for the requested rows rather than relying on the pager label, which changes before loading finishes. Weekly removal waits for the timetable refresh, and the finance test verifies the matched category response instead of reading a shared mutable request observer. All four affected variants and the frontend build/lint pass locally. Hosted Linux confirmation remains necessary.

### Main-branch merge verification

The feature run 46569710898 passed all four CI jobs and 60/60 browser variants. The subsequent main merge run 46576924806 passed the backend and both PostgreSQL jobs but failed two browser variants (58/60). Its native-push diagnostic showed granted permission, the correct worker account and the notification ID already in `seen`: the real native display promise had completed, but the OS no longer exposed the active notification. The harness now records accepted calls in its test-only worker database after awaiting the real, unmocked `showNotification` call, retaining all title, sound, safe-URL, duplicate, disabled-device and account-isolation assertions independently of OS dismissal. The reviewed-rescheduling selector now tolerates the approved live count in the Requests tab's accessible name. Both affected journeys pass locally, including all four push roles. Production notification and booking code are unchanged.
