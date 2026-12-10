# PWA connectivity: diagnosis, implementation and acceptance

Status: implementation and automated regression coverage prepared for review. **Production is not yet considered resolved.** The approved release, live cache-header configuration and physical-device acceptance below remain necessary. No production configuration or customer records were changed during investigation.

## Root cause and production evidence — 10 December 2026

1. The deployed API JavaScript contains the combined `networkSnapshot()` / `navigator.onLine` gate. In the previous source, any non-aborted fetch rejection immediately set one shared boolean to false. `PwaBoundary` then made the entire application and portal controls inert. A transient request failure could therefore disable otherwise usable pages and unrelated operations.
2. The retry probe returned early when `navigator.onLine` was false. This property is a device/browser hint, not proof that the Zawana backend is unreachable; a VPN/mobile false negative could prevent the very health request needed to recover. The old probe also required `AbortSignal.timeout` without a fallback: a runtime missing that method would enter the failure catch before making the request. The replacement uses AbortController and tests the missing-method case; affected users' exact browser versions were not available.
3. Service-worker checks also trusted that hint, and the hourly update timestamp advanced before a successful update check. Worker-update errors incorrectly marked backend connectivity as failed. These were additional ways to keep an old/stuck client in the wrong state.
4. A concrete production alias mismatch was reproduced: `https://www.thezawana.com` serves the site, but its configured bare-domain API rejects that browser origin at the CORS boundary. The browser reported an active connection; same-origin `/api/health` returned 200 while the configured bare-domain health fetch raised TypeError. After the normal testing notice was acknowledged, the production page displayed the reported offline/server warning and `.pwa-app.inert` was true. This is one verified trigger for the legacy failure mechanism; it does not establish that every affected phone used www.
5. In-flight successes could arrive after a disconnect and overwrite newer connection evidence. The replacement monitor now versions requests and rejects stale success signals.

Direct anonymous HTTPS observations from this environment:

| Resource | Observation |
| --- | --- |
| `https://thezawana.com/api/health` | HTTP 200; JSON `{ok:true,service:"zawana-api",...}`; `Cache-Control: private, no-store, max-age=0`; no credentials sent. |
| Production www alias | Anonymous Chromium: navigator.onLine true; same-origin health HTTP 200; configured bare-domain health fetch failed with TypeError/CORS. Bare health with Origin www returned no Access-Control-Allow-Origin header. |
| Deployed API JavaScript | Effective API origin is `https://thezawana.com`; no localhost target was found in the inspected deployed API chunk. The legacy online guard was present. |
| `/` and `/login` | HTML lacked the expected cache-control header. The deployment verifier fails this live acceptance check. |
| `/manifest.webmanifest` | HTTP 200 but `application/octet-stream`, without the intended revalidation header. |
| `/zawana-notifications-sw.js` | JavaScript returned, but the expected cache-control and Service-Worker-Allowed headers were absent. Root scope still follows the script's default scope. |

The missing headers are a deployment/configuration gap that can prolong stale clients; they do not by themselves prove the cause of each affected phone's warning. No user-specific VPN trace or physical device was available. Endpoint availability was verified at the time of investigation, not guaranteed for every region or time.

## Connectivity model

- `online`: current successful API/health evidence, or optimistic startup while a quiet initial probe runs.
- `reconnecting`: backend health is being confirmed after a failure, browser event or manual retry. One failed application request never declares a global outage.
- `backend-unavailable`: three unsuccessful health attempts with browser-online evidence or an actual HTTP response that is not a healthy API response. HTTP 503, HTML/captive-portal replies and unexpected JSON cannot be mistaken for a healthy backend.
- `offline`: repeated failed probes corroborate the browser's offline hint. The hint never prevents a probe; a successful check restores `online` even if the hint remains false.

Health attempts use an 8-second AbortController timeout, covering the response body without requiring `AbortSignal.timeout` support. Three attempts are separated by 500ms and 1000ms. Visible-tab automatic checks then back off through 5/10/20/40/60 seconds. Existing background API polling cannot bypass the confirmed-outage backoff. Online, focus and visibility events retry promptly; concurrent checks share one flight. Generation checks prevent responses started before a disconnect or confirmed outage from overwriting newer evidence.

Health fetches are anonymous, `no-store`, JSON-validated and reject redirects. Health requests are the only requests retried by this monitor. Successful reconnection dispatches the existing read-revalidation event, preserving authentication, role checks and unsaved profile fields. Isolated failed requests that recover immediately do not start an endless global refresh loop.

The API base has one shared resolver. Public production pages fall back to same-origin `/api` when configuration points to loopback, invalid URLs or mixed HTTP content. Local development/production fixtures can still use explicit local API ports. A missing production environment variable no longer defaults a public phone to localhost. Bare/www aliases resolve the configured API path on the current origin, avoiding unnecessary CORS failures; deliberately separate API subdomains remain configurable. Backend origin validation is unchanged: explicitly trust both served production origins in CLIENT_URL before enabling login on both.

## UI and business safety

Connectivity no longer makes the application or dialogs inert. The public anonymous homepage has no global offline banner. Other relevant pages show a small, polite status indicator and a functional Check connection button. Normal forms and browsing remain usable; operation-specific errors explain failures.

When backend connectivity is uncertain/unavailable, the shared API immediately rejects a new mutation with a contextual **No action was sent** error and starts a separate health-only check. It does not hold the action until reconnection: the user must explicitly submit again after connectivity is confirmed. Reads can prove recovery. A mutation whose response is lost remains an **unknown outcome**: existing idempotency keys and update locks are retained, and the user must inspect history before retrying. No booking, payment, refund or other mutation is queued or automatically resent. Existing authentication-only 401 handling and all server-side authorization/financial validation remain in place.

Only safe coordinated PWA update preparation makes controls inert. Update errors no longer change backend connectivity state. Update checks retry on recovery and only advance their hourly timestamp after success; updateViaCache remains `none`.

## Service worker and HTTP caching audit

The worker now handles expected network failures through an uncached, explicitly tagged HTTP 503 transport-error response rather than an uncaught worker exception. The shared API converts that marker into its existing failed-fetch/unknown-mutation handling, and the health probe never counts it as a reachable backend. This addresses the worker errors exposed by WebKit CI. The existing worker already uses an exact build-time static allowlist, network-only/no-store API fallthrough for all request methods, a non-sensitive offline document, and no background-sync/replay plugin. It does not cache health, authentication or transactional responses. Production tests inspect every Cache Storage entry and exercise API failures while controlled by the real worker.

Prompted updates, idle-tab commitment, dirty/uncertain-work protection and version-consensus static-cache cleanup are preserved. Old static chunks are retained while old live tabs need them; once every client confirms the new build, the existing cleanup removes older owned version caches. Do not unregister the worker or clear authentication/storage as a routine recovery step.

## Modified-file map

- `src/pwa/connectivityMonitor.ts`: testable state machine, repeated checks, races and generations.
- `src/pwa/healthProbe.ts`, `src/pwa/network.ts`: bounded anonymous health checks, single flight and event/backoff observation.
- `src/config/api.ts`, `src/config/runtime.ts`, `src/api.ts`: one production-safe API base and contextual mutation guards; existing financial behavior preserved.
- `src/components/pwa/PwaBoundary.tsx`, `pwa.css`: compact status, usable browsing and safe-update-only inert behavior.
- `src/pwa/registration.ts`, `activity.ts`: update retry and removal of navigator-only update gating.
- `src/zawana-notifications-sw.ts`: return a tagged no-store 503 transport error from the Workbox catch handler so expected disconnects do not leak uncaught worker exceptions in WebKit; no cache/queue is added.
- `src/services/authErrors.ts`: distinct unavailable/unknown-outcome presentation.
- `backend/src/server.ts`: explicit no-store header on the already-public health endpoint.
- `scripts/pwa/connectivity.test.ts`, `package.json` (unit script), `test-production.mjs`: unit and production-worker regressions.
- `scripts/pwa/verify-deployment.mjs`: validates health JSON identity as well as HTTP status/cache policy.
- `.github/workflows/ci.yml`: WebKit production-PWA coverage and artifacts in addition to Chromium; the browser job is pinned to supported Ubuntu 24.04 after an ubuntu-latest run failed to install its font dependencies.

## Verification

- Connectivity/update-policy unit tests: 18 passed, covering false offline hints, repeated failures, retry delays, HTTP-versus-device evidence, concurrency, stale responses, health payload validation, timeout and production API URL safety.
- Frontend production build with TypeScript, backend TypeScript/build and all eight existing lint domains passed locally.
- Chromium two-release production PWA suite passed: real worker, slow mobile-style network, delayed health, false navigator hint, backend 503, HTML/VPN portal response, public-home usability during downtime, contextual mutation blocking, real retry, automatic recovery, committed-response loss without replay, auth/role/logout, dirty-tab update protection and cache cleanup.
- WebKit engine verification runs in CI. This local macOS 13 host is unsupported by the installed Playwright WebKit package; installation was attempted and rejected by Playwright. CI results are recorded on the review PR. [Playwright system requirements](https://playwright.dev/docs/intro#system-requirements) list Ubuntu 24.04 as supported; physical Safari remains a separate acceptance target.
- No Android device was connected to the available adb tool, and an iOS simulator toolchain was unavailable on this host. Physical Android Chrome, iOS Safari, installed OS PWAs and actual VPN carriers remain device acceptance checks. Browser viewport/network/standalone emulation is not a physical-device certification.
- Live public health passed; live PWA deployment verification **currently fails missing HTML cache headers**, as recorded above.

## Required production release and rollback

1. Review the `fix/pwa-connectivity` PR and back up/release through the existing exact-SHA pipeline after approval. The earlier coach/brand work is already on main; this connectivity fix adds no database migration.
2. Merge the existing `deploy/nginx/pwa-static.conf` policies into the active HTTPS server block without replacing its root or `/api`/`uploads` proxy locations. Include its SPA/HTML no-store policy, worker no-store/scope headers, manifest MIME/revalidation and immutable hashed assets. Preserve/repeat inherited HSTS/CSP headers as the file instructs. Review `nginx -T`, validate with `nginx -t`, then reload only the approved configuration. A repository template alone does not configure the running server.
3. Run `node scripts/pwa/verify-deployment.mjs https://thezawana.com` and require every check to pass. Confirm the deployed API resolver targets the intended HTTPS/same-origin API and that anonymous health returns JSON without redirects/authentication. If both current production hosts are served, set `CLIENT_URL=https://thezawana.com,https://www.thezawana.com` and `VITE_API_URL=/api` in their respective production configurations. The verifier checks both exact trusted origins by default for this domain; do not replace origin validation with a wildcard. A separate API/preview setup can provide `PWA_CLIENT_ORIGINS` explicitly. The current production www allowlist check fails and must be corrected before claiming resolution.
4. On staging and then approved production test devices, exercise slow Wi-Fi/mobile data, VPN on/off, airplane mode, background/resume, temporary backend downtime and false navigator hints. Public Home must remain usable; a new mutation must not be sent while confirmation fails. Check connection and passive recovery must restore operations without duplicate transactions.
5. Test old installed clients and multiple tabs with active bookings/payments/refunds/attendance and unsaved forms. Finish/reconcile active work, then use the normal safe update prompt. A client stuck on the old implementation may need all Zawana tabs/PWA windows closed and reopened after the new HTML/header release. Do not force a reload while an operation outcome is unknown.
6. Inspect Cache Storage on representative devices: approved static assets only, no API/auth/customer records. Confirm login/logout and role isolation after reconnect.

To roll back this connectivity change, revert its commit and publish a fresh build through the existing pipeline, preserving the normal coordinated update protocol and database records. Preserve the corrected safe cache headers. Use the existing PWA rollback-worker procedure only for a confirmed worker problem and after reviewing active client/workflow impact. Do not clear all site data or replay interrupted financial actions.
