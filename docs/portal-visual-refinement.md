# Profile navigation and coach portal visual refinement

> Follow-up: the four calendar cards now appear on the coach dashboard, and week-view rows are smaller. See [the current dashboard/calendar notes](coach-dashboard-calendar.md). The screenshots below preserve the earlier refinement for comparison.

## What changed

Admin, Coach and Badminton FO now reach the existing profile editor through **Security & Settings → Profile management → Edit profile**. Desktop and mobile sidebars no longer contain an Edit profile link. The profile editor has a clear Back to Security & Settings link. Existing profile validation, photo uploads, save/cancel, database synchronization and authorization remain intact. Member navigation is unchanged.

Customer details now have an identity header with photo/initials, contact actions, customer-since date and status. Four compact cards emphasize remaining booked sessions, completed sessions, active course groups and upcoming sessions. Packages, Sessions, Attendance and Training notes have separate keyboard-accessible section controls. The main Customers record list is unchanged.

Course records group the signed-in coach's bookings by stable course ID; historical rows without an ID retain their recorded title. They show the actual course category where available, confirmed/completed booking counts, completion progress and booking-derived status. Customer package activation/expiry dates and unused-credit balances do not exist for these private-course bookings, so the UI explicitly says **Not tracked**. It does not invent expiration warnings or low-credit rules. Upcoming counts exclude sessions that have already started; remaining booked counts retain the existing rule until the session ends.

Finance now emphasizes Paid revenue in navy/yellow, with secondary cards for paid sales before refunds, refunds and awaiting payment. The amounts use the same package-revenue calculations as before. Date controls and record filters have compact grouped toolbars. Records retain aligned currency values, payment-status indicators, settlement information already returned by the existing API and a compact action menu. Active outstanding amounts receive a warning accent; cancelled unpaid records use a neutral state. Revenue remains package sales rather than coach commission or personal pay.

## Restored calendar cards

The prior implementation was reviewed in Git at `b9c6876` (`src/pages/CoachCalendar.tsx`). These actual previous cards and their calculations were restored:

- **Today's sessions**, with scheduled coaching hours.
- **Confirmed this week**, across the current calendar week.
- **Pending requests**, with the existing Booking Requests link.
- **Next up**, using the next ongoing/upcoming activity today.

The original current-week fetch is restored when the selected calendar month does not include this week. Cards remain visible in a compact responsive grid above the calendar workspace. The improved mobile day/week layout, date navigation, blocking/off-duty dialogs, scheduling validation and session links are retained. Notification routing was not reverted.

## API, permissions and calculations

The existing coach-only customer detail response adds `createdAt`, grouped `courseRecords`, `upcoming`, `upcomingCount` and recent attendance records. Reads remain constrained by the authenticated coach, including nested bookings, course metadata, attendance and training notes. Unknown and unassigned customers share the same 404 response. Raw booking metadata and unrelated coach records are not returned.

No database schema changes, migrations, new mutation endpoints, financial calculations or role permissions were introduced. Finance uses existing receipt and settlement fields. Profile and notification APIs retain their existing behavior.

## Before and after screenshots

Screenshots use isolated synthetic QA data. Desktop is 1440 px wide; mobile is 390 px; tablet is 768 px. The existing development banner remains visible. Each image is the actual locally rendered page.

| Page | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | --- | --- | --- | --- |
| Customer details | [Before](previews/portal-refinement/before/customer-desktop.png) | [After](previews/portal-refinement/after/customer-desktop.png) | [Before](previews/portal-refinement/before/customer-mobile.png) | [After](previews/portal-refinement/after/customer-mobile.png) |
| Finance | [Before](previews/portal-refinement/before/finance-desktop.png) | [After](previews/portal-refinement/after/finance-desktop.png) | [Before](previews/portal-refinement/before/finance-mobile.png) | [After](previews/portal-refinement/after/finance-mobile.png) |
| Calendar | [Before](previews/portal-refinement/before/calendar-desktop.png) | [After](previews/portal-refinement/after/calendar-desktop.png) | [Before](previews/portal-refinement/before/calendar-mobile.png) | [After](previews/portal-refinement/after/calendar-mobile.png) |
| Security & Settings | [Before](previews/portal-refinement/before/settings-desktop.png) | [After](previews/portal-refinement/after/settings-desktop.png) | [Before](previews/portal-refinement/before/settings-mobile.png) | [After](previews/portal-refinement/after/settings-mobile.png) |
| Edit Profile | [Before](previews/portal-refinement/before/profile-desktop.png) | [After](previews/portal-refinement/after/profile-desktop.png) | [Before](previews/portal-refinement/before/profile-mobile.png) | [After](previews/portal-refinement/after/profile-mobile.png) |

Tablet after: [Customer details](previews/portal-refinement/after/customer-tablet.png), [Finance](previews/portal-refinement/after/finance-tablet.png), [Calendar](previews/portal-refinement/after/calendar-tablet.png), [Settings](previews/portal-refinement/after/settings-tablet.png), [Profile](previews/portal-refinement/after/profile-tablet.png). Matching tablet before screenshots are in `previews/portal-refinement/before/`.

To capture the current implementation again, run `PORTAL_CAPTURE_PHASE=after node scripts/capture-portal-refinement.mjs`. The before screenshots were captured before this refinement; do not overwrite them with the current implementation.

## Verification

- Backend suite: **369 passed, four environment-dependent skips, zero failures** (373 tests). The four focused customer/routing/progress tests also pass after the final read-only summary refinements.
- All eight lint gates pass; focused final source lint passes.
- Frontend production build, backend TypeScript check and backend production build pass.
- Four browser journeys pass: member/staff profiles, coach workspace, coach availability and coach/member notifications.
- PWA unit tests: **18 passed**. CI release/Firebase safeguards under Node 22: **24 passed**.
- Before/after capture checks pass at desktop, tablet and mobile widths; all 30 screenshots are included below the linked gallery paths.


The expanded browser journeys check Settings-only profile links on desktop/mobile, profile saving, protected fields, customer tabs and responsive layouts, finance totals and filters, restored calendar cards and retained weekly slot selection. Separate existing journeys verify availability blocking/removal/off-duty, protected member slots, notification destinations, booking actions and read/unread persistence. Backend coverage includes stable course grouping, real booking progress, future versus ongoing sessions, and isolation of another coach's attendance and training notes.

Local validation uses Chromium and isolated SQLite databases. The existing CI workflow already runs the updated profile and coach journeys and the backend suite. No remote CI run, production deployment, live Firebase account change or PostgreSQL integration run was performed for this refinement. Four backend integrations depend on PostgreSQL/native-push test configuration and remain environment-dependent skips. The frontend build retains its existing informational warning about the shared API module being both statically and dynamically imported.

## Files modified for this refinement

- `src/components/RoleLayout.tsx`
- `src/pages/Settings.tsx`
- `src/pages/Profile.tsx`
- `src/components/portal/PortalSummaryCards.tsx` (new)
- `src/components/portal/portal-summary.css` (new)
- `src/pages/CoachCustomerDetails.tsx`
- `src/pages/coach-customer-details.css` (new)
- `src/pages/CoachFinance.tsx`
- `src/pages/coach-finance.css`
- `src/pages/CoachCalendar.tsx`
- `src/pages/coach-calendar.css`
- `backend/src/routes/coachCustomers.ts`
- `backend/src/services/coachCustomerRecords.ts`
- `backend/tests/coach-customers.test.ts`
- `backend/tests/portal-improvements.test.ts`
- `scripts/test-profile-browser.mjs`
- `scripts/test-coach-workspace-browser.mjs`
- `scripts/capture-portal-refinement.mjs` (new)
- `docs/previews/portal-refinement/{before,after}/*.png` (30 new screenshots)
- `docs/portal-visual-refinement.md` (new)

Earlier portal improvements remain in the workspace and are described separately in `docs/portal-improvements.md`.
