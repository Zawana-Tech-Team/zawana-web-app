# Portal improvements: profiles, coach scheduling and records

## Implemented behavior

- `/profile` uses the signed-in account's existing portal layout. Admin, Coach and Badminton FO have an **Edit profile** link in desktop and mobile navigation. The shared editor loads current details, validates names/contact numbers/photos, supports Cancel and Save changes, and keeps loading, error and success feedback. Email remains read-only because this application does not provide a verified email-change workflow. Roles and restricted fields remain rejected by the API.
- Saving a coach's name/contact number updates the linked Coach record in the same database transaction. Name changes also update linked schedule display names; photo changes update the Coach image. Auth context updates the shared navigation immediately. Firebase display-name synchronization is retained and photo synchronization is added. Contact numbers remain distinct from verified authentication identities; the editor never rebinds a phone sign-in identity.
- The coach calendar focuses on the schedule: four dashboard summary cards and the separate current-week summary fetch are removed. Mobile starts in the daily agenda, with day/week/month navigation, session links, activity filters, date selection and all availability operations retained. The default Schedule filter excludes cancelled/expired/declined activities; All activities retains access to that history. White agenda rows, restrained status accents and 44 px control heights replace prominent colored cards and decorative striping. The daily agenda uses page scrolling rather than a nested scroll frame.
- Coach notification links resolve from their associated booking/proposal rather than generic calendar links. This also corrects old persisted inbox records and browser-push destinations. Booking requests open a highlighted booking; proposals open the replacement-request section. Linked bookings reset stale filters. Missing or unassigned records show an unavailable state and a route back to the full list. Existing recipient checks and read/unread persistence remain intact.
- Customers use desktop record columns and compact mobile rows. Names open `/coach/clients/:customerId`; contact actions live in a secondary action menu. Records include active course titles, confirmed remaining bookings, completed sessions, latest completed training date and status. Details include contact information, course titles, paged session history and recent existing training notes. All queries use the authenticated coach's assignment, including nested sessions and notes.
- Coach finance uses a compact financial overview, an expandable package breakdown and paginated payment records. Date, customer/course, payment-status and payment-method filters are available. Unpaid booked amounts, actual receipts, simulated payments and cancelled sessions are labelled separately. Recorded timestamps use Yangon dates. Existing package revenue, refunds, collection, handover and payment calculations and mutation endpoints are unchanged. Admin/FO retain their existing transaction and collection workflows.

## API and database

- `GET /api/coach/customers` adds `remainingSessions`, `completedSessions`, `lastTrainingDate`, `packages` and `customerStatus`; the previous response fields remain available.
- `GET /api/coach/customers/:id?page=&limit=` is a new coach-only read endpoint. It returns safe customer fields, paginated assigned booking records, the latest 20 assigned gym training records/notes and pagination. Unauthorized/missing customers return the same 404; other roles receive 403.
- Existing profile endpoints now synchronize linked Coach/schedule display fields transactionally. Permitted input fields and response contracts are unchanged.
- Notification reads and browser-push delivery use the same destination resolver. Stored notifications and read records are preserved.
- Finance reuses the existing authenticated package-revenue and finance endpoints. Search/status/method filters apply to records; the overview follows session-date filters.
- No schema changes, migrations, payment mutations or permission expansion were introduced.

## Validation

Local checks use isolated SQLite fixtures and synthetic customer data. Production accounts were not modified.

- Full backend suite: **368 passed, four environment-dependent skips, zero failures** (372 tests), including ownership, nested training-note isolation, notification destinations and customer counts.
- All eight application/domain lint gates pass. Frontend production build and backend type checking/build pass.
- SQLite and PostgreSQL schema validation both pass.
- PWA policy/connectivity unit tests: **18 passed**. Release/Firebase configuration safeguards: **24 passed** under Node 22.
- Four browser journeys pass: member and staff profile editing; coach calendar/customers/finance; availability blocking/removal/off-duty and protected member slots; coach/member notification actions, direct navigation, recipient isolation and persisted reads.
- Responsive checks cover 320, 390, 600, 768 and 1440 px where applicable. Customer details and staff profile screens are checked at phone, tablet and desktop widths.
- CI's existing PWA job now runs the expanded profile and notification journeys and retains their screenshots.

Browser tests use Chromium and local database auth; live Firebase provider updates and a running PostgreSQL database are not exercised by these journeys. The four backend skips cover three PostgreSQL integrations and native push delivery. Deployment safeguard tests require the CI-supported Node 22 runtime; the local default is Node 26, so those checks are run separately with Node 22. No production deployment or remote CI run was performed.

## Modified files

Frontend:

- `src/App.tsx`
- `src/components/RoleLayout.tsx`
- `src/context/AuthContext.tsx`
- `src/pages/Profile.tsx`
- `src/pages/CoachCalendar.tsx`
- `src/pages/coach-calendar.css`
- `src/components/coach/CoachCustomers.tsx`
- `src/components/coach/coach-customers.css`
- `src/pages/CoachCustomerDetails.tsx` (new)
- `src/components/coach/CoachBookings.tsx`
- `src/components/coach/coach-workspace.css`
- `src/components/PrivateRescheduling.tsx`
- `src/pages/CoachFinance.tsx`
- `src/pages/coach-finance.css`

Backend:

- `backend/src/server.ts`
- `backend/src/routes/coachCustomers.ts`
- `backend/src/routes/notifications.ts`
- `backend/src/services/coachCustomerRecords.ts` (new)
- `backend/src/services/notificationDestination.ts` (new)
- `backend/src/services/browserPush.ts`

Tests, CI and documentation:

- `backend/tests/coach-customers.test.ts`
- `backend/tests/portal-improvements.test.ts` (new)
- `backend/tests/portal-profile-browser-fixture.ts` (new)
- `scripts/test-profile-browser.mjs`
- `scripts/test-coach-workspace-browser.mjs`
- `scripts/test-coach-availability-browser.mjs`
- `scripts/test-member-coach-notification-actions-browser.mjs`
- `.github/workflows/ci.yml`
- `docs/portal-improvements.md` (new)
