# Coach mobile calendar, customer contacts and package revenue

## Experience

- On phones up to 600 px, My calendar uses one bounded frame for its compact summary, view/date controls and schedule. The initial day view stays intact. Activity filtering becomes a dropdown; the status guide expands on request. Weekly slot selection, date navigation, unavailable-time editing and booking links retain their existing behavior. On mobile, Week view shows a seven-day selector and one full-width day timetable, with activity/selection indicators and no sideways scrolling. Changing days preserves selected time slots. Larger screens retain the full seven-column week grid.
- Customers now show actual phone/email details, call/email actions, assigned session counts and the latest session belonging to the signed-in coach. Search is case-insensitive across name/email/phone. Unique customer counts and pagination cover all assigned customers rather than only the first 100 bookings. Missing or invalid contact information has no invented contact link; internal `.invalid` walk-in aliases are not offered as email addresses.
- Private-course finance is available from the coach navigation and dashboard, at `/coach/finance`. `/coach/course-finance` redirects there. It shows **total recorded paid revenue per package**, as requested, rather than personal pay or commission. Filter by session date, or use All dates.

## Revenue rules

Packages are grouped by the stable `courseId` in booking metadata. Historical rows without an ID are grouped by their recorded title and marked Historical package; they are never merged into a known package merely because titles match. Snapshot prices/receipt amounts preserve historical pricing.

Paid sales include each paid/refunded booking once. Completed refunds reduce net paid revenue; legacy fully-refunded bookings without a structured refund row contribute zero net revenue. Pending amounts are shown separately, with cancelled/expired/declined unpaid requests excluded. Identified simulated payments and cash handovers do not add revenue. A paid cancelled booking remains money received until a refund is recorded. Existing cash collection, payment, refund, handover and commission logic is unchanged. The existing finance summary remains unchanged.

## Authorization and data handling

- `GET /api/coach/customers?q=&page=&limit=` requires the coach role. Customer ownership and nested session reads are constrained by the authenticated user's coach profile, not query parameters. Only contact/display fields are selected; there are no account credentials, Firebase identifiers, clinical records or unrelated coach sessions in the response. Counts are filtered before pagination, with literal wildcard handling and validated paging.
- `GET /api/staff/private-courses/package-revenue?from=&to=` uses the existing Admin/Badminton FO/Coach finance permissions. Coaches see only their own assigned bookings regardless of supplied coach IDs. It selects only the booking/payment fields needed for aggregation; it does not expose customer details. Dates are validated as calendar dates.
- Both endpoints are uncached reads through the existing authenticated API. No schema migration, new payment operation, permission expansion, automatic mutation replay or persistence of customer/finance data was added.

## Verification

- Full local backend suite: **366 passed, four environment-dependent skips, zero failures** (370 checks).
- Focused checks cover ownership in customer and nested session reads, unique pagination totals, case-insensitive/literal search, role rejection, safe contact links, package IDs/title changes, historical rows, partial/full refunds and simulated/unpaid exclusions. Existing private-course finance tests verify the new read-only endpoint without changing collection/handover totals.
- The new browser journey verifies 320/390/600/768/1440 px layouts, the compact frame, activity filters, contact links, missing-contact states, pagination, request failure/retry, coach-scoped revenue, date filters and the legacy finance redirect against a real isolated API/database.
- Existing coach availability browser coverage passes: multi-slot blocking, member booking protection, block removal, full-day off-duty, today's activity list and responsive views.
- Backend type checking, lint and production build validation are run with the normal repository checks. The new journey is included in CI's existing PWA/browser job. CI results are available in the PR checks.
- Browser testing uses Chromium and synthetic QA records, not production customers or physical phone dialers. No real calls or emails were initiated.

## Preview and release

Screenshots use isolated QA data:

- [Mobile calendar](previews/coach-calendar-mobile.png)
- [Mobile week view](previews/coach-week-mobile.png)
- [Customer contact card](previews/coach-customers-mobile.png)
- [Package revenue](previews/coach-finance-mobile.png)

Deploy frontend/backend together through the existing CI-gated pipeline after review/approval. No database migration is required. Rollback is the prior application release; there are no data changes to reverse. No production merge or deployment was performed during implementation.
