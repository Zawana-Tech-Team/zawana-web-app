# Badminton FO stakeholder implementation

Branch: `feature/badminton-fo-stakeholder`. Depends on the reviewed connectivity branch `fix/pwa-connectivity` (PR #22). No merge, production deployment, production data mutation or destructive database reset is authorized/performed by this change.

Latest Manual Check-In rules and verification: [usable-package status and category filtering](manual-check-in-status.md). These replace the earlier zero-session validity-only rule.

## Scope and acceptance

| Requirement | Implementation and verification |
| --- | --- |
| Package payments | Cash and Online Payment only for staff package sales, renewal and settlement. Required employee name; online requires a transaction reference. Authenticated employee ID is independently recorded. Cash ignores online references. Frontend confirmation guards and transactional ledger uniqueness prevent duplicate submission. Historical values remain readable. |
| FO notifications | Missing FO/admin private-course request events added transactionally with durable dedupe keys. Browser push re-registration recovers after config failures, reconnection and worker replacement. Authenticated foreground SSE refreshes inbox/badges without requiring notification permission; polling remains a fallback. External production push and physical devices still require acceptance. |
| Manual customer management | Only Active and Inactive count buttons, default Active. Classification requires an activated, started, unexpired package with remaining sessions in Yangon. Customers without any usable package are Inactive; attendance/login gaps never determine status. Category filtering follows global classification and updates both unique-customer counts before pagination. Inactive entries show reasons, actual cessation/attendance dates, contact and eligible activation/renewal actions. Search, category, expiration order/duration, pagination and periodic/event refresh are provided. |
| Multiple daily visits | Removed service-level daily rejection and obsolete QR visit daily unique index. A shared category QR remains usable by multiple customers, **once per member per QR**. New QR permits another visit that day. Manual operations require distinct UUIDs per confirmed visit; repeating the same operation returns its existing attendance. All debits and QR redemption remain atomic. |
| Court interaction | Removed preferred-time availability from every slot's enabled state. A booked preferred time no longer disables other times in that court. Known same-date calendar data stays interactive during refetch/recoverable refetch errors; initial/new-date data must load first. Existing server availability/conflict checks remain authoritative. Local dialogs retain pending guards and selection/date/floor/scroll. |
| Hybrid private-course customer | The timetable-selected date/court/start time is carried through automatically: choose coach → package → member → payment, without another time selector. Availability is revalidated for the package duration. One searchable combobox accepts existing members or Add New Customer with phone. Member lookup is case-insensitive, bounded and parameterized. New customer/contact, booking, payment and notifications commit together. Normalized phone contact keys serialize new-customer creation; matching accounts are reused only when identity agrees. Existing account data is never overwritten. |

This is implementation/automated acceptance, not certification of live production or physical device delivery.

## Root causes

### FO push delivery

This web frontend uses **standard Web Push/VAPID**, not the Firebase Messaging JS SDK. Firebase Auth configuration and `messagingSenderId` are present, but no `getMessaging`, FCM token registration or separate `firebase-messaging-sw.js` is used. Adding another worker at root would replace/conflict with the existing root PWA registration. The generated worker includes the existing push handlers and persistent account binding/deduplication store.

Two concrete source defects were found:

1. Member-created and staff-created private-course requests created member/coach notices but no FO notice. The push dispatcher can deliver only persisted notifications addressed to the recipient/role. Both creation paths now create one durable FO/admin event in the booking transaction.
2. Push configuration was fetched only at provider initialization. If that request failed, reconnect required `config.current.publicKey`, which remained null; the subscription could never recover. Initialization also cleared the worker account binding, suppressing subsequent notifications until registration succeeded. Recovery now refetches configuration with bounded backoff, retries on visible reconnect and worker changes, and rebinds the authenticated account. Account-change guards are preserved. Expired browser subscriptions are replaced, revoked permission clears the worker binding, and logout cleanup uses AbortController without requiring AbortSignal.timeout.

The existing dispatcher already provides recipient/role checks, active-account checks, unique recipient/event delivery claims, retry leases/backoff, 404/410 subscription invalidation and notification lifecycle checks. These controls are retained and tested. Startup now reports missing VAPID configuration without printing secrets. Foreground event streams are authenticated, contain no customer/message data, and close after session expiry/revocation/account disablement/role changes.

**Production limitation:** VAPID secrets, registered FO device state, permissions and real push provider receipts were not available for authorized live verification. Therefore these source defects are verified, but are not claimed to explain every production device. Run the diagnostics and device checks below before declaring push delivery resolved.

### Unresponsive court column

`CourtTimetable` computed `preferredUnavailable` from the selected time and included it in **every time slot** in the court column. After an action occupied that time, unrelated slots became disabled. This was a persistent selection-state coupling, not simply a loading spinner. Slot eligibility now depends on that slot's actual occupancy/status. Court headings still describe preferred-time availability. A separate refetch catch also erased the last loaded date and disabled the whole timetable after a recoverable refresh error; the last known same-day snapshot is retained while each new mutation is revalidated by the server.

## Backend and data safety

New additive migration in **both SQLite and PostgreSQL**:
`20261211100000_badminton_fo_operations`.

- Nullable unique `Transaction.externalReference`: normalized staff online reference. Existing receipt IDs and historical payment methods remain unchanged. New package online receipts share the existing desk-online hash key space; duplicate receipt claims roll back the complete sale.
- Nullable unique `BadmintonCheckIn.requestKey` and nullable `requestHash`: actor-scoped manual operation replay protection, including concurrent requests and changed-payload rejection.
- Replace `BadmintonQrVisit(userId, categoryCode, date)` uniqueness with a nonunique history index. Retain all rows. Existing nullable legacy attendance/daily guard fields remain for historical compatibility; new visits leave those daily keys null. Unique QR/member redemptions are retained.
- `DeskCustomerContact`: normalized contact primary key, optional unique linked member. This is contact deduplication, **not a verified authentication identity**. New customer records have no password or verified email; no staff privileges or auth bypass are introduced.

Check-in still validates member identity, category/holiday policy, package eligibility/start/expiration and remaining sessions under the existing member/package locks. QR scans additionally validate issuer authorization, token hash, expiration/revocation and prior member redemption, then create attendance, debit and redemption in one transaction. The two-hour QR lifetime is preserved. Renewals retain category, price, carry-over and single-source-renewal rules; legacy walk-ins can renew without inventing an authenticated account or deleting history. Superseded renewal sources remain in history and do not appear as current entitlements.

No booking/payment/refund mutation is queued or automatically replayed after reconnect. Explicit retries use their original idempotency key. Unknown-response warnings and existing PWA safe-update protections remain active.

## API changes

- `POST /api/badminton/enrollments`: required `employeeName`; `paymentMethod` Cash/Online Payment; online `transactionId` required; existing Idempotency-Key required.
- `POST /api/badminton/enrollments/:id/renew`: same payment validation/audit, existing renewal/idempotency safeguards.
- `POST /api/badminton/package-purchases/:id/settle`: same staff payment fields. Historical member-simulated payment integrations are preserved separately.
- `GET /api/badminton/enrollments/:id/payments`: authorized FO/admin package-linked receipts, no-store.
- `GET /api/badminton/check-in-students`: adds `status`, `sort`, `expiredDays`; returns active/inactive totals, actual attendance and expiration data. Existing role scope/no-store retained.
- `POST /api/badminton/check-ins`: requires operation `requestKey` UUID. Old clients get an explicit update-required message with no deduction.
- `GET /api/notifications/events`: authorized foreground refresh-only SSE, no-store, proxy buffering disabled, cleanup on disconnect/revocation.
- `GET /api/staff/private-courses/members`: case-insensitive member search, bounded to 20, no auth secrets.
- `POST /api/staff/court-desk/private-courses`: accepts exactly one `memberId` or `newCustomer:{name,phone}`. Existing request key/price/payment validation remains required.
- Existing transaction queries expose the additive reference field and allow searching it within existing role/business scopes.

Employee name, authenticated employee ID, method, reference, amount, timestamp and customer/package linkage are available in FO transactions, Admin Finance, package payment history and member receipt details. Missing historical values are labeled rather than fabricated.

## Verification

- Backend suite: 347 checks; 343 passed, 4 environment-specific skips in the local SQLite run. Follow-up targeted roster/finance/stream suite: 19 passed after the bounded search and current-renewal refinement.
- TypeScript/frontend production build and backend build passed. SQLite and PostgreSQL Prisma schemas validate. All eight existing lint domains passed; no gates removed.
- Real-API Chromium FO journeys cover cash activation/discount/renewal, required payment fields/method switching, persisted receipts, active/inactive counts, search/category/pagination, manual confirmation failure/retry/double click, zero-balance Inactive transitions and responsive widths 320/390/768/1440.
- Real-API court journey covers rentals/multi-time/court bookings, private requests, weekly scopes, requests, paid surcharge, member proposals, coach decisions, failed/successful removal and automatic availability recovery. A selected occupied time explicitly leaves another time in the same court clickable. Hybrid existing-member booking and atomic new-customer creation are tested at API level; browser journey adds in-place customer creation.
- Notification server tests cover audience isolation, deduplication, parallel dispatch claims, invalid/expired subscriptions, retry, read state, account transfer and revocation. Browser inbox tests use fixture transport to verify role/mobile views, badge/read synchronization and failure recovery. Browser registration recovery uses a real HTTP fixture, deterministic permission/subscription states and a real root notification worker; Linux headless denied native permission despite automation grants, so this fixture explicitly models permission rather than certifying an OS prompt. It does not prove delivery through Google/Apple.
- Existing production PWA two-release suite is rerun to verify no sensitive caching or update-safety regression. CI includes Chromium/WebKit PWA tests, PostgreSQL concurrency/migration suites and a dedicated FO browser job. Final exact-SHA results are recorded on the review PR.

Physical Android Chrome, installed Android PWA, iOS Home Screen PWA and external provider push delivery remain acceptance checks. iOS support requires a supported Home Screen web app and user permission; see [WebKit's Web Push requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/). Browser viewport emulation is not physical-device certification.

## Deployment and rollback

1. Review/merge the connectivity prerequisite and this branch only after approval. Back up the database using the existing release pipeline. Apply the matching provider's migration with `prisma migrate deploy`, regenerate Prisma Client, build backend/frontend and restart through the existing process manager. Never run a database reset.
2. Keep a stable, matching `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` in backend process configuration across releases. Do not replace keys on every deployment. In test mode the dispatcher requires `PUSH_WORKER_ENABLED=true`; production starts it normally. Retain the single root `/zawana-notifications-sw.js` and the approved PWA cache/scope headers. Do not add a competing Firebase worker.
3. From the backend release directory run `node --env-file=.env --import tsx scripts/push-diagnostics.ts`. It prints configuration validity and aggregate subscription/delivery counts only. Using an authorized FO session, verify `/api/notifications/push/config` returns `configured:true`. Never paste private VAPID keys/device endpoints into logs or tickets.
4. Ensure the reverse proxy permits `/api/notifications/events`, preserves its no-store and `X-Accel-Buffering:no` behavior, and does not force long buffering. SSE is an enhancement; authorized inbox polling remains available if a proxy blocks streams. No special public API or wildcard CORS permission is required.
5. With notification permission granted, test real court/private/reschedule/refund/customer-response events on each target device foreground/background; click through to the correct record, check unread counts, then logout/change role and confirm no former-account alerts. Confirm reconnect and a normal safe PWA update retain registration. Follow the connectivity report's production origin/header acceptance too.
6. Old installed clients must accept the normal safe update before manual attendance. Finish/reconcile active financial work first; do not force worker activation/reload during an unknown operation.

Rollback should publish a reviewed fresh build through the existing pipeline. Keep additive audit/contact fields and all attendance/finance rows. **Do not restore the daily unique index after multiple same-day visits exist**; doing so can fail or require destructive history edits. A rollback must retain the new attendance replay contract or temporarily stop new attendance until a compatible build is available. Preserve VAPID keys, corrected PWA headers, authorization and production records.

## Modified files

See the review PR for exact patches. Main groups:

- Prisma schemas and paired migration files.
- Backend: badminton sale/renewal/roster/manual attendance/category services and routes; manual/desk payments; customer resolution; private-course finance/search; server booking events and payment history; notification stream/router/push diagnostics and startup diagnostics; transaction reference search.
- Frontend: badminton payment fields, activation, renewal, roster and package receipt history; FO/Admin/member receipt details; court timetable and refresh handling; hybrid customer combobox/private-course dialog; browser notification provider, foreground stream and opt-in recovery.
- Tests: attendance/category/roster/renewal/sale/finance/private-course regressions, foreground-stream tests, payment/roster/court/inbox browser journeys and CI.

### Exact file list

- `.github/workflows/ci.yml`
- `backend/prisma/migrations/20261211100000_badminton_fo_operations/migration.sql`
- `backend/prisma/postgresql/migrations/20261211100000_badminton_fo_operations/migration.sql`
- `backend/prisma/postgresql/schema.prisma`
- `backend/prisma/schema.prisma`
- `backend/scripts/push-diagnostics.ts`
- `backend/src/domain/badmintonCustomerStatus.ts`
- `backend/src/routes/badmintonCheckInRoster.ts`
- `backend/src/routes/courtDesk.ts`
- `backend/src/routes/notifications.ts`
- `backend/src/routes/privateCourseFinance.ts`
- `backend/src/routes/transactionQueries.ts`
- `backend/src/server.ts`
- `backend/src/services/badmintonAttendance.ts`
- `backend/src/services/badmintonCategory.ts`
- `backend/src/services/badmintonCheckInRoster.ts`
- `backend/src/services/badmintonManualCheckIn.ts`
- `backend/src/services/badmintonRenewals.ts`
- `backend/src/services/badmintonSale.ts`
- `backend/src/services/browserPush.ts`
- `backend/src/services/deskCustomer.ts`
- `backend/src/services/deskPayment.ts`
- `backend/src/services/manualPayments.ts`
- `backend/src/services/notificationStream.ts`
- `backend/src/services/privateCourseFinance.ts`
- `backend/tests/attendance.test.ts`
- `backend/tests/badminton-category.test.ts`
- `backend/tests/badminton-check-in-roster.test.ts`
- `backend/tests/badminton-renewals.test.ts`
- `backend/tests/badminton-sale.test.ts`
- `backend/tests/court-changes.test.ts`
- `backend/tests/manual-payments.integration.test.ts`
- `backend/tests/notification-stream.test.ts`
- `backend/tests/package-management.test.ts`
- `backend/tests/private-course-finance.test.ts`
- `backend/tests/private-course.test.ts`
- `docs/badminton-fo-stakeholders.md`
- `docs/manual-check-in-status.md`
- `scripts/test-attendance-browser.mjs`
- `scripts/test-attendance-cleanup-browser.mjs`
- `scripts/test-badminton-browser.mjs`
- `scripts/test-badminton-fo-check-in-browser.mjs`
- `scripts/test-badminton-notifications-browser.mjs`
- `scripts/test-member-attendance-browser.mjs`
- `scripts/test-membership-renewals-browser.mjs`
- `scripts/test-reviewed-rescheduling-browser.mjs`
- `src/api.ts`
- `src/components/AdminFinance.tsx`
- `src/components/badminton/BadmintonCheckInWorkspace.tsx`
- `src/components/badminton/BadmintonPackageActivation.tsx`
- `src/components/badminton/BadmintonPackageRenewal.tsx`
- `src/components/badminton/BadmintonPurchaseActivation.tsx`
- `src/components/badminton/BadmintonTransactions.tsx`
- `src/components/badminton/PackagePaymentFields.tsx`
- `src/components/badminton/PackagePaymentHistory.tsx`
- `src/components/badminton/badminton-check-in.css`
- `src/components/court-desk/CourtDesk.tsx`
- `src/components/court-desk/CourtTimetable.tsx`
- `src/components/court-desk/DeskCustomerCombobox.tsx`
- `src/components/court-desk/DeskPrivateCourseDialog.tsx`
- `src/components/notification/NotificationOptIn.tsx`
- `src/context/BrowserNotificationsContext.tsx`
- `src/pages/PaymentHistory.tsx`
- `src/services/badmintonRosterSync.ts`
- `src/services/browserPush.ts`
- `src/services/notificationStream.ts`
