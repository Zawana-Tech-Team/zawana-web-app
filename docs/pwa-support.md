# Zawana PWA support

## Architecture and scope

This feature is based on `main` at `2e292c5`. React 19, React Router 7, TypeScript 7 and Vite 8 are retained. CI and Zeus deployment use Node 22 and pnpm 10.30.3; both the existing pnpm and npm lockfiles are maintained. Production uses Firebase authentication exchanged for Zawana sessions; local fixtures use database authentication. The existing API base comes from `VITE_API_URL`. Express/Prisma, role checks, financial idempotency, business services, PostgreSQL migrations, PM2 and the release/backup deployment procedure remain in place.

`vite-plugin-pwa` 2.0.0 supports Vite 8 and is pinned with Workbox 7.4.1. `injectManifest` compiles the existing notification worker's behavior together with static asset caching and explicit update coordination. The worker remains **`/zawana-notifications-sw.js` with scope `/`** so existing browser push subscriptions are not replaced by a competing registration. Production code shares one registration helper. The public, notification-only worker remains for Vite development; the production build overwrites that path with the generated combined worker. PWA behavior is tested against built production files, never the dev server.

The manifest has a stable `/` application ID and scope, `/login` start URL, standalone display, English default language, brand theme/background colors and separate `any`/`maskable` 192 and 512 pixel PNGs. Apple metadata and a 180 pixel touch icon are included. Icons derive from the existing transparent crowned-lion branding, without redrawing it. `npm run pwa:icons` regenerates them using pinned Sharp; maskable artwork fits entirely inside the central safe circle.

## Installation and updates

`usePwaInstall` captures the native install event, detects standalone/iOS home-screen mode, and is shared by login, member Profile and all-role Settings controls. Installation is always user initiated. A dismissed native prompt is consumed; there are no automatic modals, timers or repeated permission requests. Without the native event, the control shows manual instructions (Safari Share → Add to Home Screen on iOS, browser menu or Safari Add to Dock elsewhere). It disappears on installation/standalone mode. Browser/OS support ultimately determines installation availability.

New workers wait by default. The update notice offers **Update now** and **Later**. Clicking Update now initiates a request to the waiting worker, which asks **every** open window, including uncontrolled windows, for permission. Every tab must respond within three seconds and be safe. Unsafe conditions include:

- Any in-flight API request or uncertain mutation outcome after transport failure/timeout.
- Edited input, open dialogs, busy controls, or an offline/unavailable connection.
- Any transactional route: booking, payment, refund, attendance, rescheduling, reports and other workflows. Only verified idle member/coach/admin/owner/badminton dashboards, login, profile and settings paths are eligible; POS roots stay blocked. Shared carts remain protected even after navigation.

Edited forms remain protected until the user finishes/discards work and returns to the dashboard (or manually reloads). A request with an unknown outcome requires checking history and a deliberate manual reload; the update mechanism never assumes failure or retries it. Tabs on older pre-PWA code, suspended tabs and nonresponding tabs block an update until closed. Prepared tabs become inert and the API rejects new requests during the short coordination window. If another tab refuses, all prepared tabs unfreeze. A 15-second recovery timer prevents a permanent lock if coordination fails. Only committed tabs reload on controller activation; initial installation and unsolicited controller changes do not force a reload.

Each build has a distinct static cache namespace. Older allowlisted caches can serve their exact hashed lazy chunks during a rollout. Cache cleanup asks every window for its application version; old/unknown/nonresponding windows prevent deletion. This protects tabs opened during an update race. No arbitrary requests are added to these old caches. A frozen or abandoned old tab may retain an older static cache until all windows have moved to the new version. Closing all Zawana tabs also allows a waiting worker to activate through the browser's normal lifecycle, with no active work to interrupt.

## Offline behavior and reconnect

The precache contains only compiled JS/CSS/fonts, PWA icons, generated manifest metadata and the public connection page. There is no runtime caching, authenticated shell HTML caching, API caching, uploaded-image caching, third-party caching, Background Sync or offline mutation queue. Exact static URLs must be same-origin, have no query and no Authorization header. Old-cache lookups are restricted to hashed static JS/CSS/font paths and Zawana's static cache prefix.

Navigations are network-only. When the network fails, a **static offline connection page** is served instead of a personalized dashboard or a cached login/session response. API/upload navigations explicitly bypass that fallback. All other worker requests use network-only with `cache: no-store`, including mutations and external authentication/payment endpoints. The central API wrapper also forces `cache: no-store` and rejects calls before sending when disconnected or while an update is locked.

Open pages keep their in-memory work during an outage, show a status banner, and make application controls, including dialogs rendered through portals outside the application root, inert. A separate banner control permits local sign-out. Failed mutations report that the outcome may be unknown and tell the user to check history. Nothing is automatically resent. Reconnect probes only the public health endpoint, then revalidates identity and invalidates the existing booking/payment/notification readers and shared operations data. Unsent form drafts remain in memory. Isolated screens outside these shared readers may require reopening or their existing Refresh action before reviewing new data; no cached API response is substituted.

Same-account token rotation in another tab preserves edits. Verified account or role changes remount account-scoped contexts and remove the previous user's in-memory workspace. Remote logout clears the local workspace. Database-auth startup no longer destroys a valid token merely because a network request failed; a confirmed 401 still clears it.

## Persistence and HTTP cache audit

| Store | Existing contents and disposition |
|---|---|
| Local Storage | Existing Zawana access token, language, push opt-in and sound settings. The PWA introduces no token/record persistence. Token migration to HttpOnly-only sessions is a separate authentication architecture change, not performed here. Existing token exposure to same-origin JavaScript/XSS remains. |
| Firebase persistence | Existing Firebase browser-local persistence managed by its SDK. Kept for authentication compatibility; never copied into Cache Storage. |
| Session Storage | Existing opaque financial idempotency keys, pending QR capability and dismissed UI flags. No booking/payment request payloads are queued. The QR capability and retry keys retain their existing lifecycle. |
| Notification worker IndexedDB | Existing user ID binding and bounded notification-ID deduplication list. No access token, OTP, customer record or notification body is added. Push subscription/account checks, sound, click links and logout cleanup remain intact. Existing OS notifications follow the app's existing opt-in/privacy behavior. |
| React state | Account data, unsaved forms and carts stay in memory. Account/role changes reset scoped providers. |
| Cache Storage | Only the approved public static allowlist, namespaced by build. No API, auth, OTP, upload, transaction, clinic/patient or customer responses. |

A global Express middleware before routers/static uploads now sends `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache` and `Expires: 0` for `/api` and `/uploads`. Existing stricter route-specific `no-store` headers remain valid. This covers successful, unauthorized and error responses. Static HTML/worker and hashed-asset policies belong in Nginx, as below.

## Deployment (approval required)

The existing public site was checked read-only: HTTPS is available and Nginx serves the SPA, API and notification worker. At inspection, HTML, worker and health responses lacked an explicit cache policy. This branch does **not** alter the live proxy, merge main or deploy.

1. Review and merge the PR only after CI and acceptance. Review the existing `docs/deployment-runbook.md`; use its exact-SHA release, database backup, readiness and rollback process. No database migration is added by this feature.
2. Before enabling the production release, have the operator merge `deploy/nginx/pwa-static.conf` into the existing HTTPS server block. Preserve `/api` and `/uploads` proxy locations, authentication routes, root/symlink behavior, TLS and security headers. Do not paste a second `location /` over the current one. Run `nginx -t`, review its output, then reload Nginx through the normal approved process. Existing regex/`^~` asset locations may need their cache policy merged rather than duplicated.
3. Serve `/zawana-notifications-sw.js` as JavaScript with `no-store` and `Service-Worker-Allowed: /`; `/manifest.webmanifest` as `application/manifest+json` with revalidation; HTML with `no-store`; hashed static assets with one-year immutable caching. Missing worker/manifest/icon/asset paths must return 404, never `index.html`. Preserve inherited HSTS/CSP headers in child locations. Any existing CSP must allow same-origin worker, manifest and required existing Firebase/payment origins.
4. Retain the current deployment environment's `VITE_API_URL` and Firebase configuration. HTTPS/mixed-content restrictions still apply to API origins. Do not put credentials, signed URLs or personal data in the manifest, icons or public assets.
5. Install with `pnpm install --frozen-lockfile --prod=false`; build with `pnpm run build`. The entire `dist`, including the generated worker, manifest, icons and offline page, must be published atomically through the existing release process. Do not deploy the uncompiled `public` worker in place of the generated worker.
6. On staging, run `node scripts/pwa/verify-deployment.mjs https://staging.example` to check HTTPS, types, routes, scope and headers. Repeat on production after approved activation. This read-only verifier rejects redirects and unexpected SPA fallbacks.
7. Complete physical-device checks below. Keep immutable previous hashed assets during rollout/rollback, and never delete the worker URL as a rollback technique.

## Rollback

For an application-only rollback to another PWA build, use the existing release rollback procedure and serve that release's matching generated worker and static assets at the same URLs. A different worker version is detected as another prompted update. Do not force a reload of active sessions.

For rollback to **pre-PWA** application code, first stage a notification-only retirement worker:

```sh
node scripts/pwa/create-rollback-worker.mjs /absolute/staging/zawana-notifications-sw.js
```

Review and publish this file at the **original worker URL**, with `no-store`, through an approved deployment. It preserves push registration/account binding and removes fetch interception without reloading open pages. Retain currently served hashed assets alongside the rollback release's assets while existing tabs finish; otherwise old open tabs may lose lazy chunks. Retained Cache Storage contains public static code only and is cleaned on a later healthy PWA rollout once all tabs report that version. Do not clear application Local Storage, Firebase stores, cookies or session capabilities as a PWA rollback step. Do not return 404 or SPA HTML at the worker URL: a missing worker can leave an old worker controlling clients. Verify fresh navigations, API calls, sign-in, push opt-in/logout and public readiness after rollback.

## Verification and known limitations

Commands:

```sh
npm run pwa:icons
node scripts/verify-lint.mjs
npm run test:pwa:unit
npm --prefix backend run typecheck
npm --prefix backend test
npm run build
npm run test:pwa
node scripts/run-browser-journeys.mjs
```

The production PWA test creates an isolated SQLite fixture/API, builds two distinct releases, serves real generated files, runs Chromium service workers, audits every Cache Storage request, and exercises installation-event handling, iOS instructions, authentication, cross-tab rotation/role/logout, offline reads/mutations, reconnection, waiting workers, Later, dirty tab refusal and coordinated activation/reload/cache cleanup across two idle tabs. Unit checks cover in-flight requests, transactional/POS routes, persistent carts and uncertain outcomes. It leaves screenshots and logs under `artifacts/pwa`. The dedicated `pwa` CI job runs independently of the previously disabled stabilization-browser job; the latter is intentionally left disabled per prior instructions. Existing verification and PostgreSQL jobs remain enabled.

Automated Chromium checks **do not certify actual OS installation or Safari/WebKit behavior**. Before production approval, check Android Chrome, iOS Safari/Home Screen, and desktop Chrome/Edge/Safari on real supported devices: correct icon/name, install/dismiss/standalone hiding, safe areas, login/Google/MFA/logout, each role, cold/offline launch, reconnect, two tabs, suspended tabs, pending external payments, unsaved booking/refund/attendance forms, Update now/Later and a rollback rehearsal. Google/Firebase/OTP and external payment providers are not contacted by isolated local tests. The live Nginx configuration and real device behavior need staging acceptance; no production deployment is performed by this branch.

Test results and any existing regression failures are recorded with the PR so they are not mistaken for physical-device certification.

## Recorded validation · 10 December 2026

- Node 22 two-build production PWA browser checks passed, including portal pausing, unsaved profiles across server identity refresh, two idle-tab reloads, standalone/install-event handling and no queued replay after a committed response is lost.
- Four update-policy tests passed. Frontend build, frontend/backend TypeScript, all eight lint domains and dependency audit passed (zero reported vulnerabilities).
- Backend suite: 331 passed, zero failed, four PostgreSQL-only tests skipped locally. Both PostgreSQL CI jobs passed, as did verification and the dedicated PWA job on the pushed revisions.
- All 61 existing browser journeys passed after targeted fixes/reruns; see [the command inventory](pwa-browser-validation.json). Earlier development runs included hot-reload invalidation, a Chrome startup timeout and fixture routing/locator assumptions. Public renderer/responsive fixtures now block service workers so their mocked APIs remain controlled; the dedicated production PWA suite uses a real API and generated worker.
- Physical device installation, live Nginx configuration, external provider credentials and production deployment remain subject to the staging/approval procedure above.

### Changed-file map

| Area | Files |
|---|---|
| Build and metadata | `vite.config.ts`, `index.html`, package manifests/locks, `public/pwa/*`, `public/offline.html` |
| Worker and installation | `src/zawana-notifications-sw.ts`, `src/pwa/*`, `src/components/pwa/*`, `src/services/browserPush.ts` |
| Application integration | `src/main.tsx`, `src/api.ts`, Auth/App contexts, Login/Profile/Settings |
| HTTP/deployment | `backend/src/server.ts`, `deploy/nginx/pwa-static.conf`, deployment verifier and retirement-worker generator |
| Verification | dedicated CI PWA job, `scripts/pwa/*`, browser fixture helpers, renderer/responsive fixture isolation |

Build-time glob/minimatch overrides select patched versions used by Workbox; the existing application dependency versions are retained. Implementation follows the [Vite PWA custom-worker guide](https://vite-pwa-org.netlify.app/guide/inject-manifest) and [Workbox static precaching guidance](https://developer.chrome.com/docs/workbox/precaching-dos-and-donts).
