# Coach dashboard summaries and compact calendar

The four summaries now appear once on the coach dashboard: Today's sessions, Confirmed this week, Pending requests and Next up. The separate pending-request banner and Today’s schedule section were removed. The Today’s sessions card has a “View today’s schedule” button that opens `/coach/schedule?view=day&date=today`, explicitly selecting today and day view on desktop and mobile. The existing actionable-request count continues to include booking requests and replacement proposals, and its Review requests link opens Booking Requests.

The dashboard loads the current week and next seven days through its existing calendar request. A shared calendar model supplies the same time parsing and booking/training status handling to both screens. The calendar no longer renders summaries or makes a separate request for current-week summary data.

Week view uses **40 px per hour on both desktop and mobile** (reduced again from 56 px and 48 px respectively). Hour labels, selection buttons, event positions/durations and the current-time line share the same scale. Compact events show time and customer/reason; their full descriptions remain accessible through labels and existing detail links. Cancelled history stays behind current sessions on both layouts.

The calendar toolbar is also compact: the block-time action has reduced text/padding and a 34–36 px height, while the day/week/month controls, date navigation and activity filters share a tighter card. The status guide and introductory tagline are removed.

Booking durations, available times, block/off-duty validation and notification destinations are unchanged.

## Verification

- Frontend production build and focused application lint pass.
- Coach workspace browser journey verifies the single dashboard summary, its weekly total, no calendar summaries, responsive widths, 40 px hour rows and the Today’s sessions day-view button, proportional event positioning and retained multi-day selection.
- Coach availability and coach/member notification browser journeys pass.
- Existing frontend production-build informational warning about the shared API module remains unchanged.

## Current previews

- Dashboard: [Desktop](previews/coach-dashboard-calendar/dashboard-desktop.png) · [Mobile](previews/coach-dashboard-calendar/dashboard-mobile.png)
- Week view: [Desktop](previews/coach-dashboard-calendar/week-desktop.png) · [Mobile](previews/coach-dashboard-calendar/week-mobile.png)

Previews use synthetic isolated QA records.

## Modified files

- `src/components/coach/CoachWorkspace.tsx`
- `src/components/coach/coach-workspace.css`
- `src/components/coach/calendarModel.ts` (shared model)
- `src/components/portal/PortalSummaryCards.tsx`
- `src/components/portal/portal-summary.css`
- `src/pages/CoachCalendar.tsx`
- `src/pages/coach-calendar.css`
- `scripts/test-coach-workspace-browser.mjs`
- This note and four preview screenshots.
