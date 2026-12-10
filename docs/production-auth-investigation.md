# Production sign-in failure investigation

Date: 11 December 2026 (Asia/Yangon). Branch: `fix/production-auth-signin`.

## Confirmed root cause

Request `22dcb150-1f99-4347-a293-81ebd9d86840` appears in the production PM2 error log at `2026-12-10T14:42:24.936Z` with **HTTP 403 / `FORBIDDEN_ORIGIN`**. The authentication router rejects this condition before Firebase token verification, user lookup, or session issuance. The original generic client message did not identify that boundary.

The deployed runtime had `CLIENT_URL=https://thezawana.com`. Both `thezawana.com` and `www.thezawana.com` serve the application and API, but the shared origin allowlist included only the bare domain. Moving API requests to the same host does not eliminate the auth router's explicit Origin validation.

Read-only production requests, without credentials or tokens, reproduced the mismatch:

| API host | Request Origin | Result |
| --- | --- | --- |
| `https://thezawana.com` | `https://thezawana.com` | 401 `PROOF_REQUIRED`; correct CORS header |
| `https://thezawana.com` | `https://www.thezawana.com` | 403 `FORBIDDEN_ORIGIN`; no CORS allow header |
| `https://www.thezawana.com` | `https://thezawana.com` | 401 `PROOF_REQUIRED`; correct CORS header |
| `https://www.thezawana.com` | `https://www.thezawana.com` | 403 `FORBIDDEN_ORIGIN`; no CORS allow header |

A 401 here is the expected result for an allowed origin with no Firebase proof. No production login credentials were used. The historical log did not retain the original Origin value; the exact request's rejection is confirmed, and the www configuration defect is independently reproduced. We cannot recover that request's original browser address from the available structured log.

Production diagnostic runs: [request trace and Firebase checks](https://github.com/Zawana-Tech-Team/zawana-web-app/actions/runs/48620587690), [origin configuration and PostgreSQL/identity audit](https://github.com/Zawana-Tech-Team/zawana-web-app/actions/runs/48620861567). Both explicitly skipped the deployment job. Investigation occurred against release `6a748ac4560d83ddec08447b69615ed93056d8d0`.

## Investigation findings

- **Firebase Admin:** project configuration and RSA service-account configuration passed validation. Google signing certificates returned HTTP 200. DNS/TLS/HTTPS to certificate, OAuth, and Identity Toolkit hosts succeeded. HTTP 404 at the OAuth/Identity Toolkit root paths is expected; those probes test reachability. Service credentials obtained an access token without printing it. Measured clock skew was within one second.
- **Verification and sessions:** `verifyIdToken(token, true)` retains signature, project, expiry, disabled-user and revocation checks. Canonical identity, linked-method, MFA, session expiry, refresh reuse and inactive/deleted-user safeguards remain unchanged. Existing bounded Firebase reads use a shared 20-second deadline and transient-only retry. The browser exchange has a 25-second deadline. See [Firebase's verification and revocation contract](https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.baseauth).
- **PostgreSQL/Prisma:** read-only `SELECT 1`, User reads and AuthIdentity reads succeeded. The active badminton FO account has a canonical Firebase UID and no conflicting canonical binding. A final read-only Admin identity lookup confirmed that this Firebase user exists and is enabled, with no lookup failures ([identity diagnostic](https://github.com/Zawana-Tech-Team/zawana-web-app/actions/runs/48623403187)). Other existing records without Firebase UIDs were observed; this change does not invent links or grant them sign-in access. Missing credentials on unrelated legacy records are separate account-provisioning work.
- **Role mapping:** roles remain database-derived. No role policy, route permission, phone/staff restriction or business workflow was changed.
- **Environment:** production Firebase project, web API key and paired service credentials were configured. No difference was detected between configured values and PM2-injected values. The confirmed defective setting is the single allowed browser origin. Secret values, tokens, user identifiers and customer records were not printed.
- **API/network:** the origin rejection is deterministic and precedes backend auth work. Current Firebase network connectivity and PostgreSQL connectivity were healthy. These current checks do not reconstruct every historical network condition.
- **PWA:** service-worker source precaches approved static assets only and routes auth/API/health traffic through `NetworkOnly` with `cache: 'no-store'`. Browser API calls use `cache: 'no-store'`, and the public production auth probes returned no-store headers. Fresh Chromium mobile browser contexts on both public hosts were reloaded under the activated production service worker: each contained 128 static cache entries and zero API/auth/customer/patient/upload entries. Observed API requests targeted each host’s HTTPS `/api/health` and returned HTTP 200, with no localhost/development target. There is no evidence that cached authentication responses caused this incident. An older cached UI can have older error wording; the original device's worker/cache state was not available for inspection.

## Changes

1. One shared origin policy normalizes plain origin trailing slashes and includes both **exact official HTTPS origins** when either is explicitly configured in production. It preserves configured ordering and development origins. It does not infer other aliases, subdomains, ports, HTTP hosts, wildcard origins, or trust request-supplied Host/forwarding headers. CORS, sign-in, refresh and logout continue to use the same allowlist.
2. Auth database-unavailable, database/schema-error and internal-error responses have safe machine codes, appropriate 503/500 statuses and request references. Expected validation/conflict/not-found semantics remain intact. Firebase failures keep their existing machine codes; no upstream message or SQL details are returned for server failures.
3. The client distinguishes incorrect credentials, rejected website addresses, network failures, exchange timeouts, database failures, expired sessions and internal errors. Invalid-account/password messages remain identical to prevent account enumeration. Safe wording and references survive repeated normalization.
4. Structured server diagnostics retain the auth route template and origin-check phase, approved auth model names, database outage category and original error codes. They omit tokens, passwords, SQL, stack traces, arbitrary error text and customer information. Logging status matches the response status.
5. The existing manual diagnostic workflow accepts an optional validated request UUID and performs read-only log/configuration/database/Firebase checks. It prints allowlisted log fields and aggregate identity results. Manual dispatch explicitly cannot run the deployment job. Nothing automatically retries bookings, payments, refunds or other business mutations.

## Verification

- Focused auth/origin/diagnostic tests pass, including both official origins, unrelated origins, invalid proofs, anti-enumeration, revocation/MFA, UID linking and atomic session creation.
- All ten web roles are covered: member, coach, admin, gym FO, clinic FO, badminton FO, store FO, cafe FO, doctor and owner. Real local HTTP exchanges exercise the production auth router and session service with isolated verifier/identity fixtures. Role values and permissions are preserved through protected requests and refresh; inactive users remain rejected.
- Chromium browser coverage uses the actual Firebase browser SDK with synthetic Identity Toolkit responses/proofs and a real isolated local auth server. It exercises desktop and mobile layouts, per-role routing and protected `/auth/me`, invalid credentials, safe reference messages, interrupted requests and explicit retry after recovery. It does not bypass verification in application code or use real staff accounts.
- Frontend production build, backend type checking/build, all eight lint domains and 18 PWA connectivity/update policy checks passed. The final full backend suite passed **353 checks**, with **four environment-dependent skips** (357 total; zero failures). The separate PostgreSQL court and badminton CI jobs cover the PostgreSQL tests skipped by the default SQLite suite; the native-push test requires its own environment.
- The local Chromium production PWA regression passed, including worker updates, offline/reconnection behavior and sensitive-cache exclusion. [Push CI](https://github.com/Zawana-Tech-Team/zawana-web-app/actions/runs/48623403940) and [PR CI](https://github.com/Zawana-Tech-Team/zawana-web-app/actions/runs/48623627880) provide the verification record for production builds, PostgreSQL business regressions, Chromium/WebKit PWA security and all-role auth journeys. The stabilization browser job remains deliberately disabled as previously requested. WebKit on supported Ubuntu exercises Safari's browser engine. Physical Android/iOS and installed-device login are not available in this environment, and real production account login requires an approved controlled test. No claim of physical-device or live staff password testing is made.

## Modified files

| File | Purpose |
| --- | --- |
| `backend/src/config/clientOrigins.ts` | Exact official-origin policy |
| `backend/src/config/env.ts` | Shared allowlist initialization |
| `backend/src/routes/auth.ts` | No-store on denied auth requests; safe auth phase/route diagnostics |
| `backend/src/utils/authFailure.ts` | Sanitized auth server failure classification |
| `backend/src/server.ts` | Auth failure responses and consistent diagnostic status/reference |
| `backend/src/utils/apiDiagnostics.ts` | Origin/database categories and auth model allowlist |
| `src/services/authErrors.ts` | Safe actionable client errors and references |
| `backend/tests/client-origins.test.ts` | Origin normalization and rejection regressions |
| `backend/tests/auth-failure.test.ts` | Failure classification, secrecy and client messages |
| `backend/tests/api-diagnostics.test.ts` | Safe diagnostic categories/model coverage |
| `backend/tests/hybrid-auth.test.ts` | All-role lifecycle and production-origin HTTP regressions |
| `backend/tests/auth-browser-fixture.ts` | Isolated synthetic Firebase/local database browser fixture |
| `scripts/test-auth-browser.mjs` | Desktop/mobile authentication journeys |
| `package.json` | Browser test command |
| `.github/workflows/ci.yml` | Chromium and WebKit auth regression gates |
| `.github/workflows/cd.yml` | Read-only trace/config/identity diagnostics; explicit deployment event guard |
| `docs/production-auth-investigation.md` | Evidence, limitations and release instructions |

## Deployment and rollback

Review: [PR #26](https://github.com/Zawana-Tech-Team/zawana-web-app/pull/26).

No production deployment, environment edits, identity changes or permission changes were performed. Review and approve the PR before merging. Merging main invokes the existing CI-gated production release workflow; it is a production action and requires approval.

After approval, deploy through the existing release pipeline. No schema migration, account repair, password reset, token-verification relaxation or service-worker unregister/reset is required for this change. Explicitly configuring `CLIENT_URL=https://thezawana.com,https://www.thezawana.com` is also compatible with the fix, but configuration edits were not performed during this investigation.

Verify both HTTPS origins: an unauthenticated POST to `/api/auth/session` must return 401 `PROOF_REQUIRED`, with matching `Access-Control-Allow-Origin`, `Cache-Control: no-store`, `Vary: Origin` and `X-Request-Id`. An unrelated origin must remain rejected. Then perform an approved badminton FO login and the all-role desktop/mobile smoke checks, including refresh, logout, expiry and reconnection. Use the existing prompted update flow for already-open PWAs; do not force reloads during transactions or clear user storage.

If rollback is necessary, use the existing release backup/rollback mechanism or revert this PR through the same CI pipeline. There are no database/schema changes to reverse. Keep both official origins explicitly configured when rolling back if www clients must continue signing in. Preserve auth sessions, token verification, role permissions and business data. Manual CD dispatch runs diagnostics only; it does not deploy or roll back.
