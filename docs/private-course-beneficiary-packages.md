# Private-course duration and beneficiary packages

Implemented on the existing branch without changing production data.

## Booking behavior

Member booking now starts with the coach, then an assigned course. The staff creation wizard follows the same order; the court desk already used coach-first selection. The duration summary and repeated selected-time list have been removed; selection is shown directly on the slot buttons. Users manually choose consecutive hourly slots, including a shorter final slot for durations such as 90 minutes. No time is automatically selected. A free first hour can be selected when the following hour is blocked, but Review stays disabled until the exact required duration is covered. Disconnected slots cannot be added. Removing a selected slot also removes later selected slots so the interval stays continuous. The completed selection is submitted as one private-course booking, not one booking per occupied hour.

The course editor and create/update APIs now accept 30–900 minutes, matching the existing availability API. In particular, 240-minute courses can be configured. The existing exact-duration checks, coach off-duty/blocked-time checks, court checks, court/coach transaction locks, payment approval stages and duration-preserving rescheduling remain authoritative. Existing 90-minute sessions retain their exact duration.

Files: `src/components/PrivateCourseSlots.tsx`, `src/pages/PrivateCourse.tsx`, `StaffPrivateCourses.tsx`, `PrivateCourseAdmin.tsx`, `src/components/court-desk/DeskPrivateCourseDialog.tsx`, `backend/src/server.ts`. Backend coverage includes 60/90/120/180/240 minutes, insufficient spans, conflicts in the final segment and rescheduling.

## Purchases and ownership

A beneficiary has a full name and a purchasing account; it is not a login account. Members and badminton FO can choose the account owner, select a saved beneficiary or create one. A cart supports up to 30 independently editable/removable package items, including repeated packages for one beneficiary and mixed categories. A server quote supplies dates, names, session allocations and a revision before confirmation.

Confirmation creates one `BadmintonOrder`, independent purchase/enrollment records and one paid `Transaction` with `resourceType=badminton_order`. Finance classification and Badminton Package filters include order receipts once, rather than counting the items as separate revenue. Every purchase has `orderId`, `userId` (purchaser) and optional `beneficiaryId`; every enrollment retains its own category, dates, balance and purchase reference. `studentId` is the stable attendee identity. A null beneficiary retains existing self/walk-in ownership. Legacy member enrollments identified only by `studentId` can renew into an explicitly linked member enrollment while the old record remains unchanged. No old purchases, balances, visits or receipts are rewritten.

Existing unpaid single-package requests can still be confirmed directly without creating a replacement purchase. Dashboard balances identify other beneficiaries, while personal activity metrics use only the account owner’s attendance. The generic Purchase packages button has been removed from Membership; choosing a package in the store opens attendee selection directly. The package details are available inline. Purchase uses two modal steps: **Attendees → Review & pay**. The package selected in the store is fixed and displayed once in each step, with no repeated picker or Add package/order-builder controls. New names are saved when continuing; attendee quantities and an optional Add another person action support family purchases. Back preserves choices. The review groups repeated purchases for the same attendee, shows validity once per group, and displays the total once in the footer. FO keeps its selected purchaser/package when provided by the activation screen; without prior selection it chooses each package once in the first step. The member portal groups active packages under My Packages and each beneficiary under Packages for Others. Previous packages remain accessible, including separate attendance and renewal history. A member can renew active or expired eligible packages. Shared-order receipts show the order total; the package purchase retains its individual price.

Member payment continues to use the existing **explicit simulation**: no external charge occurs. FO checkout supports Cash and Online Payment, requires employee name, and requires an online transaction reference. It uses the existing receipt normalization, duplicate-reference guard and audit fields. Activation, purchase rows and ledger creation commit atomically. Account-scoped UUID retry keys return the existing order, and reject reuse with a different payload. A changed price, beneficiary name or effective date invalidates the quote.

Files: `backend/src/services/badmintonCheckout.ts`, `backend/src/routes/badmintonBeneficiaries.ts`, `src/components/badminton/BadmintonCart.tsx`, `badminton-cart.css`, `src/pages/Membership.tsx`, `src/components/badminton/BadmintonPackageActivation.tsx`, `src/api.ts`, `src/services/badmintonRosterSync.ts`. Checkout and beneficiary changes refresh the existing finance/roster events.

## Check-in and customer details

Manual and QR check-in select entitlements within the actual beneficiary and category, using the existing earliest-expiry policy. The purchaser receives notifications while the visit records the attendee identity. The owner’s packages and other beneficiaries are excluded from selection. Unique roster counts and package-member counts use attendee identity; search supports beneficiary and purchaser names. Active and Inactive roster filters remain available. Fresh operation keys/new category QR codes allow legitimate subsequent visits on the same day.

The shared category QR workflow is preserved. Members explicitly choose Who is attending before reviewing and confirming. Redemption uniqueness is now `(qrId, purchasingAccountId, beneficiaryKey)`: the same displayed QR can serve different beneficiaries, but each beneficiary can redeem that token only once. Legacy self redemptions retain the empty beneficiary key. Token ownership and package eligibility are checked again inside the transaction. QR links also work when opened while already on the check-in page.

Member attendance rows show the actual attendee name above the package and category, including the account owner’s own name. Attendance names and FO roster names link to a dedicated customer page. It includes purchaser details, current and expired packages, renewal history, attendance, total visits, remaining usable sessions, last attendance and payment references. FO can review and confirm an early renewal from that page. Members can access only themselves and beneficiaries they purchase for; staff routes retain their existing roles. Coach attendance names retain their existing detail workflow.

Files: `backend/src/services/badmintonCategory.ts`, `badmintonAttendance.ts`, `badmintonCheckInRoster.ts`, `backend/src/routes/qrCheckIn.ts`, `attendance.ts`, `packageManagement.ts`, `src/pages/QrCheckIn.tsx`, `BadmintonBeneficiary.tsx`, `src/components/AttendanceList.tsx`, `AttendanceDetail.tsx`, `src/components/badminton/BadmintonCheckInWorkspace.tsx`, `src/App.tsx`.

## Renewal rules and validity

The approved rule in `docs/membership-renewals.md` remains: unused eligible sessions transfer once when the source is active and in validity; expired/inactive balances do not transfer. The old enrollment becomes inactive, its historical balance is preserved, and renewal creates a new enrollment for the same beneficiary. Existing unique renewal lineage, audit history, receipt checks, quote revision and retry protection are retained.

`BadmintonPackage.validityUnit` distinguishes `DAYS` and `MONTHS`. All existing packages default to DAYS, preserving inclusive day validity. For example, 30 days starting 24 November ends 23 December. Administrators/FO can explicitly configure calendar months. One month starting 16 November ends 16 December; three months starting 20 November end 20 February. Calendar months clamp to the final valid day (31 January → 28/29 February). Both activation and renewal use this helper and the application’s Asia/Yangon effective date.

Member and FO renewal previews include current expiry, current balance, new activation/expiry, new allocation, carry-over and total allocation. A stale quote must be refreshed before payment. No unused-session business rule remains unresolved.

Files: `backend/src/services/badmintonValidity.ts`, `badmintonRenewals.ts`, `manualPayments.ts`, `backend/src/routes/badmintonPackages.ts`, `backend/src/server.ts`, `src/components/BadmintonPackageDialog.tsx`, `src/components/badminton/BadmintonPackageRenewal.tsx`, `src/pages/Operations.tsx`, `src/types/index.ts`.

## API changes

All paths are relative to `/api` and require authentication.

| Method and path | Access / behavior |
| --- | --- |
| GET `/badminton/beneficiaries?purchaserId=…` | Member’s own beneficiaries; FO/admin can select a purchaser |
| POST `/badminton/beneficiaries` | Save full name for an authorized purchaser |
| PATCH `/badminton/beneficiaries/:id` | Edit an owned beneficiary’s name; historical visit names remain snapshots |
| POST `/badminton/beneficiaries/quote` | Validate item ownership/catalog/categories, calculate authoritative cart revision |
| POST `/badminton/beneficiaries/checkout` | Explicit confirmed payment; UUID request key and quote revision required |
| GET `/badminton/beneficiaries/people/:id` | Scoped customer packages, visits, renewals and payments |
| GET `/badminton/enrollments/:id/renewal?packageId=…` | FO/admin renewal quote for the selected same-category package |

Existing purchase, settlement and renewal endpoints remain supported. QR preview/scan accept optional `beneficiaryId`; omitted means self. FO renewal accepts optional `revision`, supplied by the updated UI. Package create/edit accepts optional `validityUnit`; omission preserves existing edit values and defaults new packages to DAYS. Private-course create/edit accepts duration through 900 minutes. Course and coach slot availability responses now include independent `segments` alongside the existing complete-session `slots`; booking validation continues to require a valid complete interval.

## Migration and release

Both SQLite and PostgreSQL schemas include the same additive migration:

`20261215100000_badminton_beneficiaries`

It adds Beneficiary and Order tables, nullable purchase/enrollment beneficiary references, nullable purchase order references, validity unit with DAYS default, and the beneficiary-aware QR replay index. Foreign keys restrict removing beneficiaries/orders that are referenced. It does not infer identities from names/phones, create login accounts, reset databases or delete rows. The migration regression test creates legacy purchases/attendance/ledger data before applying it and compares all old columns afterward.

Apply migrations to the chosen deployment database before starting the new backend:

```sh
# Run from the backend directory.
# SQLite deployment
npx prisma migrate deploy
npm run prisma:generate

# PostgreSQL deployment (configured DATABASE_URL and DIRECT_URL)
npm run prisma:migrate:postgres
npm run prisma:generate:postgres
```

Use the project’s normal backup and release process. Do not use `db push --force-reset` or reset production. Existing 30-day packages remain day-based until an authorized catalog edit explicitly configures a calendar-month duration.

## Verification

Verified with Node 22 where applicable:

- Backend suite: **388 tests; 384 passed, 4 environment-dependent skips**. Skips are three live PostgreSQL integration checks and one native push integration check. One unrestricted parallel rerun hit the gym HTTP fixture’s startup deadline during concurrent builds; the complete rerun with `--test-concurrency=4` passed without changing the gym implementation.
- Final focused beneficiary/finance suite: **17 passed**, including ownership, legacy identity, multi-item ledger classification, retries/concurrency, manual/QR visits, per-category counts, stale quotes, inactive filtering, calendar boundaries and migration preservation.
- All eight lint domains passed; final application lint was rerun after integration cleanup.
- Frontend TypeScript/production build and backend TypeScript/production build passed. Backend also compiled using the PostgreSQL-generated client; the local client was restored to SQLite afterward.
- Both Prisma schemas validated. Isolated SQLite databases applied the complete migration chain; the legacy-data preservation test passed.
- Release/deployment safeguards: **24 passed**.
- Six browser journeys passed: beneficiary cart/details/check-in, membership renewals, member/staff private-course booking, private-course catalog management (including 240-minute creation), existing FO check-in, and attendance across four roles. Cart/details screens were checked at **320, 390, 768 and 1440 pixels**, including no horizontal overflow. Existing attendance coverage also exercised QR restoration across an API restart.
- `git diff --check` passed.
- Manual selection browser coverage verifies a selectable first hour followed by a blocked hour, disabled disconnected slots, exact-duration Review gating, deselection, a 90-minute final half hour, and FO court-desk payment gating. Member attendance and purchase tests also verify actual self/beneficiary names and the absence of the generic purchase button.

The two-step checkout regression also verifies locked package selection, automatic name saving on Continue, quantities, editing names after Back, preservation of an FO-selected purchaser/package, and no ledger writes from preview/cancel. Existing package create/edit dialog regressions passed at 320/390/768/1440 pixels.

The latest work remains local and has not triggered a new remote GitHub Actions run. New regression coverage is in `backend/tests/badminton-beneficiaries.test.ts` and `scripts/test-badminton-beneficiaries-browser.mjs`; the browser journey is included in `scripts/browser-journeys.mjs` for CI. Existing renewal and private-course browser journeys were updated to exercise the new flow. Tests use isolated temporary databases.

Live PostgreSQL execution and external payment-provider settlement require their corresponding environments; neither is simulated as a successful live integration. The member payment flow remains simulated by design.


## Visual previews

- [Manual private-course slots on mobile](previews/private-course-manual-slots-mobile.png)
- [Attendee step on mobile](previews/beneficiary-cart-mobile.png)
- [Review and payment step on mobile](previews/beneficiary-review-mobile.png)
- [FO customer details](previews/beneficiary-details-desktop.png)


## Modified files

- `backend/prisma/migrations/20261215100000_badminton_beneficiaries/migration.sql`
- `backend/prisma/postgresql/migrations/20261215100000_badminton_beneficiaries/migration.sql`
- `backend/prisma/postgresql/schema.prisma`
- `backend/prisma/schema.prisma`
- `backend/src/routes/attendance.ts`
- `backend/src/routes/badmintonBeneficiaries.ts`
- `backend/src/routes/badmintonPackages.ts`
- `backend/src/routes/coachAvailability.ts`
- `backend/src/routes/packageManagement.ts`
- `backend/src/routes/qrCheckIn.ts`
- `backend/src/server.ts`
- `backend/src/services/badmintonAttendance.ts`
- `backend/src/services/badmintonCategory.ts`
- `backend/src/services/badmintonCheckInRoster.ts`
- `backend/src/services/badmintonCheckout.ts`
- `backend/src/services/badmintonRenewals.ts`
- `backend/src/services/badmintonValidity.ts`
- `backend/src/services/coachAvailability.ts`
- `backend/src/services/manualPayments.ts`
- `backend/src/services/privateCourseAvailability.ts`
- `backend/src/services/transactionPresentation.ts`
- `backend/tests/badminton-beneficiaries.test.ts`
- `backend/tests/badminton-category.test.ts`
- `backend/tests/private-course.test.ts`
- `backend/tests/transaction-presentation.test.ts`
- `docs/membership-renewals.md`
- `docs/previews/beneficiary-cart-mobile.png`
- `docs/previews/beneficiary-details-desktop.png`
- `docs/previews/beneficiary-review-mobile.png`
- `docs/previews/private-course-manual-slots-mobile.png`
- `docs/private-course-beneficiary-packages.md`
- `eslint.packages.config.mjs`
- `scripts/browser-journeys.mjs`
- `scripts/test-badminton-beneficiaries-browser.mjs`
- `scripts/test-coach-availability-browser.mjs`
- `scripts/test-member-booking-browser.mjs`
- `scripts/test-membership-renewals-browser.mjs`
- `scripts/test-private-course-browser.mjs`
- `scripts/test-private-course-management-browser.mjs`
- `scripts/test-private-course-manual-slots-browser.mjs`
- `scripts/test-reviewed-rescheduling-browser.mjs`
- `src/App.tsx`
- `src/api.ts`
- `src/components/AttendanceDetail.tsx`
- `src/components/AttendanceList.tsx`
- `src/components/BadmintonPackageDialog.tsx`
- `src/components/PrivateCourseSlots.tsx`
- `src/components/badminton/BadmintonCart.tsx`
- `src/components/badminton/BadmintonCheckInWorkspace.tsx`
- `src/components/badminton/BadmintonPackageActivation.tsx`
- `src/components/badminton/BadmintonPackageRenewal.tsx`
- `src/components/badminton/badminton-cart.css`
- `src/components/court-desk/DeskPrivateCourseDialog.tsx`
- `src/components/member-booking/MemberAttendanceHistory.tsx`
- `src/pages/BadmintonBeneficiary.tsx`
- `src/pages/Dashboard.tsx`
- `src/pages/Membership.tsx`
- `src/pages/Operations.tsx`
- `src/pages/PrivateCourse.tsx`
- `src/pages/PrivateCourseAdmin.tsx`
- `src/pages/QrCheckIn.tsx`
- `src/pages/StaffPrivateCourses.tsx`
- `src/services/badmintonRosterSync.ts`
- `src/types/index.ts`
