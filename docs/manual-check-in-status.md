# Manual Check-In: usable package status and category filtering

This rule supersedes the earlier validity-only classification in the stakeholder implementation. An unexpired package with zero sessions is **Inactive** unless another package is usable.

## Classification and counts

The backend and attendance selector share `usableBadmintonPackage`: activated (`status=active`), effective start date reached, expiry date not passed in Yangon, and sessions remaining greater than zero. The existing effective-start restriction is preserved. Superseded renewal sources cannot supply a second entitlement.

Group all entitlements/purchases by stable customer ID before filtering:

1. Any usable package makes the customer globally Active.
2. A previous enrollment or pending/unactivated purchase with no usable package makes the customer Inactive. Accounts with no purchase/enrollment are excluded. Existing disabled/deleted-account safeguards remain intact.
3. Active category matches use only usable packages. Inactive category matches use the customer's previous/current unusable packages and unactivated purchases. An active Social customer with expired Foundation does not enter Inactive → Foundation.
4. Apply category and name/phone search, calculate both unique-customer counts across the entire matching dataset, then apply the selected primary status and pagination. Optional expired-duration filtering applies only to Inactive. Category options are read from existing categories and historical snapshots, including archived/unclassified and future categories; they are not hardcoded.

Both primary buttons display their corresponding filtered totals. Active is the default. Switching Active/Inactive retains the category. Counts show a loading placeholder instead of stale totals when category/search criteria change.

## Inactive information and actions

Each entry shows name, phone/contact link, previous package/category, remaining sessions, expiry (or validity-on-activation explanation), and a reason: **Not Activated**, **Expired**, or **No Remaining Sessions**. Actual attendance and last-active dates are separate.

- Expiry cessation uses the package's expiration date.
- Session exhaustion uses recorded consuming attendance; a later attendance correction that consumes the last session uses the correction's Yangon date.
- Renewed sources end no later than their renewal and do not remain current packages.
- The customer's most recent cessation is determined across all package categories before the display category is applied.
- Customers with no effective activation history show **Never Activated**. An exhausted legacy entitlement without a recorded deduction/deactivation date shows **Not recorded in historical data**. The implementation does not invent an expiry-based date or use login frequency to fill missing history.

Eligible pending purchases can be activated inline through the existing authorized settlement endpoint, with employee name, cash/online validation and online receipt requirements. Existing purchase/receipt uniqueness and transaction locking protect retries. Paid purchases with a missing activation relationship require review rather than a second payment. Expired/exhausted enrollments offer the existing renewal flow. Future/draft/unverified activation records are not offered a new paid renewal merely to bypass activation review.

## Automatic refresh and business safety

Successful package purchases, activations, renewals, check-ins, attendance corrections and payment operations notify the roster. A BroadcastChannel refreshes another open tab without sharing customer data. Focus, visibility and reconnection revalidate reads. A visible-tab 15-second poll covers changes from another device; the Yangon date clock handles natural expiry/start transitions. No page reload is required.

Only safe reads are refreshed. Nothing queues or replays attendance, payment or booking mutations. Existing QR single-use-per-member-per-token, manual request idempotency, session deduction, package/category/holiday authorization and renewal/payment rules are preserved.

No database schema change, backfill, reset or data deletion is needed for this update.

## Verification

- Backend suite: 347 checks, 343 passed, four environment-specific skips locally. Targeted roster/category suite: 23 passed, two PostgreSQL-only skips locally; CI executes the PostgreSQL concurrency checks.
- Roster tests include 520 additional customers to verify totals are independent of pagination, multiple packages/customer, mixed active/expired categories, pending purchases, unknown historical dates, Yangon lifecycle dates, activation idempotency, final-session deduction, correction/restoration, renewal, role access and no-store responses.
- Real-API Chromium FO journey passed category-scoped counts, preserved category selection, Active/Inactive defaults, pending activation with double-click protection, final-session transitions, renewal, cross-tab deduction refresh, existing QR behavior and 320/390/768/1440 layouts.
- Frontend/backend TypeScript/builds and all eight lint domains are checked. Final exact-commit CI results are recorded on PR #23.

## Changed files

- `backend/src/domain/badmintonCustomerStatus.ts`: shared usable-entitlement rule/reason type.
- `backend/src/services/badmintonCategory.ts`: attendance selects with the shared predicate; error/locking/deduction rules unchanged.
- `backend/src/services/badmintonCheckInRoster.ts`: global classification, unactivated purchases, historical dates, category counts and pagination.
- `src/services/badmintonRosterSync.ts`, `src/api.ts`: mutation/reconnection/cross-tab read invalidation.
- `src/components/badminton/BadmintonCheckInWorkspace.tsx`, `badminton-check-in.css`: primary/secondary filters, correct counts/details/contact/actions and responsive layout.
- `src/components/badminton/BadmintonPurchaseActivation.tsx`: inline use of existing purchase settlement.
- `backend/tests/badminton-check-in-roster.test.ts`, `scripts/test-badminton-fo-check-in-browser.mjs`: backend and real browser regressions.
- `docs/badminton-fo-stakeholders.md`, this report: revised acceptance rules and verification notes.
