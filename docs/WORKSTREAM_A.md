# Workstream A — local security and reliability fixes

Updated: 16 December 2026 (Asia/Yangon). Audited baseline: `4ccc6dad116c3bda06b177a26640e3a936db683d`.
Local branch: `security/workstream-a`.

This records the first three approved local implementation slices. It is not a production-readiness declaration. Phase 3 follows the owner's decisions to remove profile/auth identities while retaining required history, and to keep Classes, Revive, Store and Training as labelled previews. Payment and SMS work is explicitly deferred: payment simulation remains for testing until an API is available. No payment or SMS implementation was changed in phase 3.

Existing deployment infrastructure, workflows, build configuration, environment files, dependencies and database schemas were not changed. Phase 3 includes six account-removal source/test files in the sibling `../zawana-mobile-app`; no mobile build configuration changed. No existing files were deleted, and no remote branch, push, merge, or deployment was performed.

## Changes

| Finding | Result | Implementation and regression evidence |
|---|---|---|
| SEC-03: private-course cancellation retry exposes related user fields | Fixed locally | `backend/src/routes/privateCourseFinance.ts` uses an explicit scalar booking selection for both initial cancellation and retries. `backend/tests/private-course-finance.test.ts` verifies the same response for coach/front-office/admin retries, absence of user/credential relations, other-coach/member rejection, one cancellation history entry, and paid-cancellation rejection. |
| SEC-04: cross-department receipt access | Fixed locally | `backend/src/routes/manualPayments.ts` applies the existing ledger department policy. Its role-to-business mapping is shared with `transactionQueries.ts` through `transactionPresentation.ts`. The manual-payment integration test covers all five front-office departments across all six businesses, authorized member/admin/owner reads, unrelated members and unsupported roles, unauthenticated/missing receipts, and legacy owner-only payment attempts. |
| QA-01: integration test may truncate an arbitrary selected SQLite file | Fixed locally | `backend/tests/helpers/manualPaymentDatabase.ts` creates a fresh private temporary directory and exclusively creates its SQLite file. Caller-selected file URLs are rejected. Four focused tests verify file/symlink preservation, URL restrictions, and fail-closed PostgreSQL preflight behavior. The integration test registers cleanup before migration/startup. |
| TECH-04: stale cafe status updates overwrite a competing decision | Fixed locally | `backend/src/routes/cafe.ts` atomically matches the order ID and previously read stored status. Only a failed conditional write returns 409; initially missing orders still return 404. `backend/tests/cafe-status.test.ts` uses two real SQLite clients and a deterministic pause between the route's read and write to prove that a competing cancellation/completion is retained. Legacy states, allowed transitions, permissions, response snapshots and financial fields are covered. |
| TECH-05: malformed appointment dates and clocks are accepted | Fixed locally | `backend/src/server.ts` reuses existing `isDateKey` and `toMinute` validators for new appointment input. `backend/tests/clinic-appointment-validation.test.ts` rejects impossible calendar dates and overflowed/invalid clock values, while verifying valid 12/24-hour strings, leap days, ownership, scheduling, overlap and payment-field behavior. |
| TECH-01: arbitrary auth paths create distinct persistent counter scopes | Fixed locally | `backend/src/routes/auth.ts` limits matched route templates before authentication/handlers and gives unsupported methods/unknown paths one fallback scope. Known routes retain 30 requests per IP per 15-minute window, refresh retains 240, and origin checks remain first. `hybrid.service.ts` performs throttled single-flight expiry maintenance in batches of at most 100 selected keys. Eight focused tests cover scopes/aliases, thresholds, middleware order, current/package counters, renewal races and failure handling. |
| MOB-01: mobile account-removal endpoint gap | Implemented locally under the approved retention policy | `backend/src/services/accountDeletion.ts`, `backend/src/routes/auth.ts`, `src/pages/UserManagement.tsx` and mobile `src/auth/{api,auth-provider,account-removal}.ts[x]` / `src/components/shared/account-settings.tsx`. Removal closes access, redacts the current profile, removes owned auth identities, retains linked operational history and supports administrator discovery/retry of pending external cleanup. Thirteen backend route/service tests and eight mobile API/orchestration tests pass. |
| Account closure races | Guarded locally | `hybrid.service.ts`, `auth.service.ts`, `authSession.ts`, `server.ts`, `userManagement.ts` and `browserPush.ts` serialize sensitive writes with the User row or condition writes on the current active/undeleted state. Eighteen focused tests cover stale profile/avatar/admin writes, provider-call ordering, session/password login, and canonical/alias identity reservations. Closed browser-push registration is also covered. |
| Classes/Revive/Store/Training preview scope | Explicitly labelled, as requested | Shared `src/components/PreviewNotice.tsx` and the four member pages identify sample data and local-only actions. Revive drafts use the signed-in user's identity and only display that user's drafts. The Store preview basket is page-local, so it cannot leave phantom cart work blocking PWA updates. No live class, clinic, store or training service was activated. |

Cancellation retains the current booking scalar fields used by the mobile reservation validator. Receipt responses retain the existing amounts, identifiers, status, currency, resource references and payment fields; no checkout is activated. Initial/repeated cancellation still uses the existing transaction and ownership checks. Paid cancellation still requires the audited refund workflow. Legacy payment attempts remain owner-only.

The PostgreSQL test opt-in deliberately accepts only a loopback `manual_qa_...` database with the public schema and restricted SSL parameters. A read-only catalog check rejects existing user schemas, relations, functions or types before migrations. Reusing a populated QA database is rejected. The harness does not clear or reset PostgreSQL databases. Omit `MANUAL_QA_DATABASE_URL` to use automatically managed SQLite; caller-selected SQLite overrides are no longer accepted.

New appointments still use the existing one-hour duration, half-hour start grid, 6 AM–9 PM window, doctor schedules and doctor/member ownership rules. Accepted time strings remain unchanged in responses/storage. Historical schedule and appointment clock interpretation is retained so a previously stored malformed time continues to block its original interpreted slot; no historical data repair is performed.

Counter maintenance rechecks expiry when deleting and excludes `package-reauth`/`package-proof` records, which have separate lifecycles. Maintenance failures emit a static warning; current counter writes and threshold checks still fail closed. The optional internal counter clock is for deterministic tests and defaults to the current `Date.now()`; identity/session clocks and public API payloads are unchanged. Future auth routes must place `requestLimit` directly after the route path, before authentication or business handlers.

## Phase 3 account removal and recovery

The owner approved **profile/auth identity removal with required history retained**, rather than ordinary administrative deactivation. Self-removal still excludes administrators; the mobile UI explains that another administrator must manage their account. The server rejects admin self-removal before returning any Apple identity preparation plan. Existing administrative soft deletion remains a separate operation and does not become a request for provider erasure.

New routes, all under the existing origin/rate-limit/auth controls:

| Method and path | Contract |
|---|---|
| `GET /api/auth/account-deletion` | Recent authentication required; returns only the current account's owned Apple-linked Firebase UIDs needed by existing mobile preparation. No mutation. |
| `DELETE /api/auth/account` | Recent authentication and strict `{ "confirmation": "DELETE" }` required. Acts only on the authenticated account. Returns `{ deleted: true, cleanupPending: false }` with 200, or `{ deleted: true, cleanupPending: true }` with 202 after local closure has committed. |
| `GET /api/auth/account-deletions?after=...` | Administrator and recent authentication required. Up to 100 pending accounts per page, plus an account-ID cursor. Response includes only account ID, role, request time and pending status. |
| `POST /api/auth/account-deletions/:id/retry` | Administrator and recent authentication required; strict empty body. Finishes an already requested removal only. Refuses ordinary soft-deleted/active accounts; completed requests are idempotent. |

Recent authentication uses the existing five-minute session rule. The closure transaction locks the User row, clears mutable profile/contact/password fields, makes the account inactive/deleted, revokes local sessions and proofs, deletes refresh tokens, push registrations and desk contact links, and clears/inactivates linked coach/doctor profile fields. Booking, enrollment, attendance, clinic and financial history remains unchanged, including historical names/contact snapshots. A redacted User row remains as a stable, linkable history anchor. This is **not anonymization**. Removal does not cancel bookings, change balances or initiate refunds.

Firebase identities are removed by their owned UIDs using the existing Admin integration. Canonical UID and local identity bindings remain reserved while cleanup is pending, blocking old identities from creating a replacement account. Reservations, related pending registrations and challenges are removed after provider cleanup succeeds. Each requested/completed transition has an auth security event. Provider calls and database commits cannot form a single atomic transaction; partial success and provider-not-found retries are explicitly handled. Firebase's [Admin user-management documentation](https://firebase.google.com/docs/auth/admin/manage-users#delete_a_user) describes deletion of the Firebase user by UID; this does not establish deletion of the person's upstream Google or Apple account.

If provider cleanup or finalization fails, local access stays closed and the server returns 202. The mobile app signs out and explains that linked cleanup remains pending. Its orchestration checks the account generation before preparation/deletion and captures the owned access token, so switching accounts during an asynchronous step cannot delete or clear the replacement session.

Administrators can finish requests at **`/admin/users` → Pending account removals**: sign in again if prompted, press Refresh, inspect the account ID, then explicitly confirm **Finish requested removal**. A 202 result stays pending; a 200 result reports completion. The UI supports cursor paging, validates response shapes and never automatically replays a mutation. No polling, background cleanup worker, deployment or infrastructure change was introduced. Assigning operational ownership and a response target remains a launch decision.

Physical uploaded images are **not automatically purged**: clearing avatar/profile references does not remove public file bytes, and the existing storage lacks sufficient ownership/provenance for a safe general purge. Mobile copy and the legal drafts disclose this and direct file-removal requests to support. Retention periods, backup treatment and support contacts remain unconfirmed legal/operational facts. `legal/` evidence, open questions, Terms and Privacy drafts were updated for these implemented behaviors; their existing placeholders and attorney-review requirement remain.

Existing native Apple preparation is reused. Real-device behavior and revocation of every linked Apple authorization grant have not been established, particularly with multiple Apple identities. Firebase identity deletion alone must not be described as proof of Apple authorization revocation; [Apple token revocation is a separate documented flow](https://firebase.google.com/docs/auth/ios/apple#token_revocation). No App Store compliance claim is made.

## Verification

Web/backend execution used a disposable source/dependency copy with real environment files, tracked databases and backend uploads excluded. The environment used synthetic credentials and temporary databases; optional provider credentials and database overrides were absent. Native push used its injected fake transport, and account-removal tests used injected identity-provider fakes. Mobile Node tests used fake fetch; TypeScript/ESLint read the actual sibling sources with output/cache directed to temporary storage. Browser journeys ran against a disposable local build with mocked API responses. No live customer database or external provider was exercised. Host Node: `v26.11.1`; CI's Node 22 runtime was not reproduced.

Regressions were first executed against the old behavior:

- Cancellation test failed because the repeated response included the full related user/coach records. It passed after the explicit response selection.
- Receipt test failed because an out-of-department read returned HTTP 200 instead of 403. It passed after department scoping.
- Cafe test failed because a stale status write returned HTTP 200 and overwrote a terminal decision. It passed after the conditional update.
- Clinic tests failed because impossible dates and overflowed clocks were accepted with HTTP 201. They passed after strict input validation.
- Auth tests reproduced unbounded unmatched-path scopes, split alias budgets and missing expiry maintenance before the fix.
- Account-closure regressions failed the old stale profile/avatar/admin writes, provider-call ordering, session issuance, password login and legacy identity-alias reservation behavior. The new deterministic tests pass with the closure guards.

| Check | Result |
|---|---|
| Focused private-course finance suite | PASS: 13 tests, zero failures/skips. |
| Focused manual-payment integration and database guard tests | PASS: 18 tests, zero failures/skips. |
| Backend TypeScript check | PASS: `npm run typecheck` in the isolated backend. |
| Explicit strict type check of changed tests/helper | PASS, including both changed integration files and the new guard tests/helper. |
| Lint of changed production files | PASS with the existing application ESLint configuration. |
| Second-slice targeted tests and strict TypeScript checks | PASS: clinic six tests, cafe five tests, auth eight tests; zero failures/skips in the fixed targeted runs. Final backend and all three new test files pass strict TypeScript checks. |
| Account removal and closure regressions | PASS: 13 backend route/service tests plus 18 closure-guard tests. Includes strict confirmation/ownership/recent-session controls, admin exclusion, profile removal with byte-identical history, provider failure/partial success, durable reservations, atomic rollback, concurrent/idempotent retries, pagination, closed push registration and stale authentication. |
| Complete backend suite, including fake-transport native push | PASS after all three slices: 466 tests, 463 passed, zero failed, three existing PostgreSQL integration cases skipped. Earlier cancellation, receipt, database-guard, cafe and clinic regressions remain unchanged. |
| All eight lint domains | PASS after all three slices: application, stabilization, rescheduling, attendance, packages, gym, cinematic and private-course. |
| Frontend/backend TypeScript and production builds | PASS after phase 3. Explicit strict checking of both new backend account test files also passes. Build/deployment configuration is unchanged; local builds did not deploy. |
| Mobile account-removal API/orchestration | PASS: eight Node tests, full mobile TypeScript check and ESLint for all six changed/new mobile files. Includes pending-cleanup DTOs, preparation failure and account switches during planning/preparation/completion. No native build or hardware run. |
| Preview browser journeys | PASS: Classes, Revive, Store and Training at 390px and 1440px (eight page/viewport checks). No page errors or mutating API requests; Store leaves no PWA-blocking cart work. |
| Administrator recovery browser journeys | PASS at 390px and 1440px: explicit confirmation, pending/completed status, paging, stale authentication, malformed responses, no polling and no automatic mutation replay. Screenshots were visually inspected. |
| Protected-path and whitespace diff review | Changes are confined to approved application/test/legal documentation paths. Final source hashes and `git diff --check` are recorded in the phase-3 verification manifest. No existing files were deleted. |
| Independent read-only review | Earlier cancellation/receipt and clinic/auth slices were reviewed. Phase-3 review identified session/login, identity-alias and push-registration races that were subsequently guarded and covered; final review found no remaining blockers in the reviewed removal scope. PostgreSQL runtime, live provider timing and physical devices remain outside the executed checks. |

Commands were run only inside the isolated copy:

```sh
# Backend
node --import tsx --test tests/private-course-finance.test.ts
node --import tsx --test tests/manual-payments.integration.test.ts tests/manual-payment-database.test.ts
node --import tsx --test --test-concurrency=2 tests/auth-counter-bounds.test.ts tests/cafe-status.test.ts tests/clinic-appointment-validation.test.ts
node --import tsx --test --test-concurrency=2 tests/account-deletion.test.ts tests/account-closure-guards.test.ts
node --import tsx --test --test-concurrency=2 tests/*.test.ts
npm run typecheck
npm run build

# Frontend browser journeys against the disposable build
node scripts/test-member-previews-browser.mjs
node scripts/test-account-removal-admin-browser.mjs

# Mobile (read-only source checks; outputs directed to temporary storage)
node --experimental-strip-types --test tests/account-deletion.test.ts tests/account-deletion-flow.test.ts

# Root
node scripts/verify-lint.mjs
npm run build
```

The full backend run additionally set `NATIVE_PUSH_TEST_CLIENT` to the isolated backend's generated `.prisma/client`; the test itself supplies a fake transport. Explicit test type checks used the existing backend TypeScript installation with `--noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck --esModuleInterop --ignoreConfig` and the relevant changed test/helper paths.

Raw command/result JSON and logs are in `/private/tmp/zawana-workstream-a-third-7b6ouxii`, including `third-implementation-verification.json`. They are local disposable artifacts, not checked-in test artifacts. Earlier-slice verification records remain in their original temporary directories. Existing non-UTF-8 bytes in the manual-payment test were preserved rather than normalizing unrelated content.

## Remaining decisions and limits

| Item | Status |
|---|---|
| SEC-01: member-confirmed simulated payments activate entitlements | DEFERRED by owner on 16 December: payment is for testing without an API. Phase 3 leaves all payment confirmation/settlement behavior unchanged. Trusted verification is still required before real paid fulfillment. |
| SEC-02: member-entered cafe discounts | DEFERRED with payment-related work. Existing behavior remains. |
| SMS verification/integration | DEFERRED by owner. No SMS challenge/proof behavior or provider configuration changed. Existing auth identity removal may delete an owned phone-linked Firebase identity as part of the approved removal policy. |
| MOB-01 and preview scope | Implemented locally under the owner's decisions; live/native verification, operational retention and asset-removal process remain open as described above. |
| PostgreSQL runtime/migration/concurrency regressions | Not exercised; three PostgreSQL cases require an isolated PostgreSQL environment. Fake catalog tests do not establish PostgreSQL runtime correctness. |
| Physical mobile/provider verification | Not performed. Mocked browser journeys and fake-provider account tests do not replace end-to-end device testing. Real provider latency, timeout/ambiguous-creation compensation and cross-system races remain unverified. |
| Uploaded images, backups and retention | No automatic physical file purge, backup erasure or general retention scheduler is implemented. A redacted User anchor and historical records remain linkable. No claim of complete erasure or anonymization. Legal contacts/periods remain placeholders. |
| Counter cleanup query performance | Row selection/deletion is bounded to 100 keys and throttled to one batch per service instance per minute. The existing expiry column is not indexed; query duration on a large existing table is unmeasured. No index/migration or database infrastructure change is included. Package verification counters retain their existing lifecycle and are not purged by this maintenance. |
| Cleanup inventory C01–C13 | No deletion approved or performed. |
| CI/CD and deployment | Protected and unchanged. Existing successful `CI` runs on `main` trigger CD; no workflow was created or run. Any future push/remote branch needs deployment-trigger verification and explicit approval. |

No application-wide refactor or dependency upgrade is included. Follow-up work must preserve existing pricing, payment, booking, refund, attendance and membership rules unless the owner expressly approves a policy change.
