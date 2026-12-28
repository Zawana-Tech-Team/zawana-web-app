# User activity and saved attendee management

Implemented against the existing Prisma attendee, purchase, order, enrollment, renewal and check-in relationships. Existing attendee IDs remain the source of identity; no historical transactions, attendance snapshots or package ownership are rewritten.

## Behavior

- Admin Users → Account details now uses a paginated activity feed with All Activities, Court Rental, Private Course, Packages and Purchased For filters. Package category labels come from the database, including historical categories. Category and Purchased/Renewed/Expired filters combine with Packages and Purchased For.
- Purchases and renewals remain separate lifecycle events. Expired packages also have an expiry event, so expiration does not hide the original purchase. Each row includes current status, purchaser, attendee, relationship, purchase/renewal date, activation, expiration, session balance and recorded payment amount. Order discounts are allocated across package lines without repeating the entire order amount on each line. Unknown legacy amounts remain “Not recorded.”
- Purchased For resolves the actual purchasing account using existing purchase/order/payment links, including legacy manual payments. Gifts paid by another account are excluded from this filter.
- Members can add, edit and remove saved attendees from Membership, with a visible count and six friendly family relationships. Renames update current package labels immediately while preserving stored historical snapshots. New attendees require a relationship; existing unknown relationships stay unknown until edited.
- Frontend controls and serialized backend mutations enforce five saved attendees per account, excluding self. Normalized duplicate names are rejected. Accounts with more than five legacy entries retain them and cannot add another until below the limit.
- Checkout offers Myself, saved attendees and Add New Attendee when capacity permits. Multiple attendees, quantities and packages keep their existing purchase and payment logic.
- An attendee’s details view shows every currently active package across categories, dates, session balances, payer and eligible QR scanning access. Empty attendees can open checkout with that attendee selected. Previous packages, attendance and payments have separate pagers.
- Removal archives the address-book entry. Existing package IDs, renewal links, transactions, QR check-ins and attendance remain intact. Archived attendees cannot receive new cart purchases, but their existing package access, history and renewal behavior remain available.
- New controls support narrow screens, keyboard labels, 44px attendee action targets, loading/error/empty/success states, and scoped light/dark styles using `.dark`, `data-theme="dark"` or system preference. No global theme or deployment configuration was changed.

## Files

| Area | Files |
| --- | --- |
| Admin activity | `backend/src/services/userActivity.ts`, `backend/src/routes/userManagement.ts`, `src/components/badminton/UserActivity.tsx`, `src/pages/UserManagement.tsx` |
| Saved attendee API | `backend/src/services/savedAttendees.ts`, `backend/src/routes/badmintonBeneficiaries.ts`, `backend/src/services/badmintonCheckout.ts` |
| Member interface | `src/components/badminton/SavedAttendees.tsx`, `src/components/badminton/saved-attendees.css`, `src/components/badminton/BadmintonCart.tsx`, `src/pages/Membership.tsx`, `src/pages/BadmintonBeneficiary.tsx`, `src/pages/QrCheckIn.tsx` |
| Schema | `backend/prisma/schema.prisma`, `backend/prisma/postgresql/schema.prisma` |
| Migration | `backend/prisma/migrations/20261221150000_saved_attendee_management/migration.sql`, `backend/prisma/postgresql/migrations/20261221150000_saved_attendee_management/migration.sql` |
| Tests | `backend/tests/saved-attendees.test.ts`, `backend/tests/badminton-beneficiaries.test.ts`, `scripts/test-badminton-beneficiaries-browser.mjs`, `scripts/test-saved-attendee-activity-browser.mjs`, `scripts/test-user-management-browser.mjs` |

Existing uncommitted work in the repository, including account-removal changes in user management, was retained.

## Database migration

The additive migration adds nullable `relationship` and `removedAt` columns to `BadmintonBeneficiary`, plus an index on `(purchaserId, removedAt)`. It neither renames attendees nor rebuilds purchase/attendance associations. Existing foreign-key delete restrictions remain in place.

Migrations were exercised against isolated SQLite test databases. No shared development or production database was migrated. Apply the appropriate migration chain before running the updated API against an existing database. For PostgreSQL, use the existing `npm --prefix backend run prisma:migrate:postgres` workflow and generate/build the PostgreSQL client with the existing project scripts. SQLite development startup already runs migration deployment through `predev`.

## Verification

- Full backend regression suite: **464 passed, 0 failed, 4 skipped** (468 checks).
- Final focused saved-attendee service/migration tests: **8 passed**. Includes concurrent fifth/sixth creation, normalized duplicates, ownership, multi-category entitlements, renamed IDs, combined filters, histories beyond previous caps, real legacy payers, archival and byte-for-byte migration preservation.
- Existing attendee HTTP/QR/attendance regressions: passed, including member isolation, payment idempotency, renewal carryover and retained historical records.
- Member/FO browser regression: passed. Covers multi-person purchases, quantities, inline editing, QR balances, FO payment/renewal, saved-attendee creation/edit/removal, five-attendee controls and empty-attendee checkout.
- Admin filter browser regression: passed. Covers role denial, combined category/status/Purchased For filters, database labels and responsive light/dark layouts at 320, 390, 768 and 1440 pixels. Includes a usable content-width assertion and dark field background assertion.
- Existing user-management browser regression: passed, including CRUD, retry behavior, activity pagination, retained booking/payment history and 320–1440 layouts.
- Frontend production build/type checking, backend build/type checking, package lint and lint over changed application files: passed.
- Both Prisma schemas validate. PostgreSQL validation used placeholder local connection URLs without connecting to a database.
- `git diff --check`: passed.

## Remaining attention

- Apply the migration to the intended persistent database before release. PostgreSQL migration execution/concurrency was not tested against a live PostgreSQL instance in this session.
- Four existing integration tests were skipped by their environment gates: PostgreSQL category check-in, PostgreSQL forward migration, PostgreSQL court concurrency and native push.
- The admin feed paginates its response after merging one account’s activities; attendee history pagers operate on the existing complete history response. Very large histories may warrant database-level merge/pagination optimization later.
- Vite retains its existing informational warning about `src/api.ts` being imported both statically and dynamically.

## UI refinement

The interface now uses illustrated attendee initials with relationship badges, a visual five-slot count, quieter edit/remove controls, icon-based activity tabs, compact timeline rows with expandable details, and package cards with graphical session balances. Attendee overviews summarize active packages, remaining sessions and visits, with secondary histories in accessible accordions. Mobile activity tabs show all five choices without horizontal scrolling. These refinements change presentation only; API contracts and business rules are preserved.

Validation: production build and changed-file lint passed. Admin activity, member/FO attendee and existing user-management browser regressions passed, including light/dark layouts and mobile widths.

## White appearance and local schema repair

The latest user preference is an always-white interface. Automatic system-dark-mode and explicit dark-theme overrides were removed from the attendee/activity styles; browser checks assert white fields and activity surfaces even under dark system preferences.

A local runtime query reproduced Prisma P2022 for the missing `BadmintonBeneficiary.relationship` column. The local SQLite database was backed up before applying the existing additive attendee migration. The attendee query and 35 activity queries across local member accounts then passed. Purchases, enrollments, check-ins and transaction history were compared with the backup and remained identical; the foreign-key check passed. This local repair does not deploy or migrate a hosted database.

## Admin modal package category cards

Admin → Users → View account → Packages and Purchased For now use the database-backed Foundation, Pathway and Social category tabs. The tabs show active/inactive counts derived from unique enrollments, independently of pagination and lifecycle filters. Package activity cards use gold accents for current active packages and gray for inactive packages, with explicit status labels. Purchase, renewal and expiry event filters and detailed information remain available. The modal stays white.

The member package page retains its original Active Packages / Package Store arrangement, saved attendees and rename support. The category layout was moved to the admin modal after clarification of the requested location.

## Purchased-for payment activity

Purchased For includes the attendee package events and their recorded paid transactions, linked by enrollment, purchase and order IDs. One receipt appears once even when it covers several packages or attendees. Mixed orders keep their original amount explicitly labeled “Order total”; only matching attendee package lines appear in the recipient list, with the allocated line amount available in payment details. Self-only orders and other accounts’ payments stay excluded. Category and purchase/renewal filters apply to the matching package lines; an expired-only filter remains an expiry-event view rather than inventing a payment at expiry.

Verified against the existing local Zwe Foundation record: the 249,000 MMK payment and purchased package with 7/8 sessions are both returned under Purchased For → Foundation. No records were edited and no migration is required. Focused service tests cover mixed orders, deduplication, legacy payment links, self-only exclusions, ownership and pagination.
