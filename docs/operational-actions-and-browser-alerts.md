# Operational actions and browser alerts

Operational indicators and unread notifications are separate. Reading a notification never resolves a request, refund or coach decision.

## Source of truth

`GET /api/rescheduling/actions` is an authenticated, read-only projection of booking, reschedule, cancellation/refund and coach proposal records. Members cannot access staff actions. Coaches receive only decisions for their assigned bookings. Admin and Badminton FO retain their existing permissions. No customer contact details are included.

| Existing state | Contextual label | Staff action counter |
| --- | --- | --- |
| Staff request awaiting customer | Awaiting Customer | No |
| Customer asks for assistance | Admin Action Required | Yes |
| Replacement needs staff payment assistance | Ready to Reschedule | Yes |
| Refund requested or processing | Refund Required / Refund in progress | Yes, until recorded |
| Private replacement awaiting coach | Awaiting Coach for staff; Coach Approval Required for assigned coach | Assigned coach only |
| New private booking awaiting coach | Booking Approval Required | Assigned coach only |
| Recently completed reschedule | Change completed | No |
| Cancelled, declined, expired, refunded or stale request | No active action | No |

The projection deduplicates by booking: an associated cancellation request and reschedule refund request count as one action. Each booking in a group remains independent. Modules without a genuine pending-action lifecycle, including packages and weekly classes, receive no invented counters.

Navigation also shows active affected-booking requests, including those awaiting a customer response. Member navigation is named **Bookings & requests**; badges count grouped children independently and update with the booking reader.

The same source drives navigation, booking-type and request/refund tabs, timetable cells, booking history, private-course booking records and coach screens. Links open the existing refund dialog, the specific grouped request or the correct rescheduling screen. Indicators do not nest links inside timetable selection buttons. Pulses stop after two cycles and are disabled for reduced motion.

Successful local mutations invalidate the shared reader. Other open tabs receive a BroadcastChannel invalidation; separate staff sessions use the existing visible-page poll (15 seconds), plus automatic focus/reconnect refresh. Errors retain last known indicators and expose Retry. No optimistic financial completion is used.

## Member timing and prices

Both normal and request-originated Court Rental and Private Course self-rescheduling require **more than 24 hours** before the original start. Exactly 24 hours is blocked by frontend preparation, session entry, availability/calendar, quote, confirmation and private proposal validation. A staff invitation cannot bypass this. Refund review and permitted staff assistance remain available. Staff permissions remain unchanged.

The existing booking-specific Court Rental and Private Course interfaces remain separate. Existing prominent price-difference summaries, positive-difference payment, lower-price acknowledgment, original reservation protection, coach approval and financial audit logic remain in place.

## Persistent notification history and court availability

Read, expired and resolved notifications remain in the inbox. Read state is stored per recipient; shared staff notices stay unread for other staff until they read them. Unread rows use a subtle tint and dot; read rows retain normal contrast. Opening or viewing an item marks it read without deleting it. Original notice text is retained, while action availability follows current domain state to prevent obsolete actions.

Members, coaches, Admin and Badminton FO use the same compact inbox and six-item bell preview, with a role-correct link to full history. Coach accept/decline and member payment/cancellation controls share the same validated handlers in either surface; reading never completes a booking action.

Full inbox pages use authenticated server pagination, including search, category and unread filters for staff, with a global unread count independent of the current page. History beyond the former 100-item preview cap remains accessible. Backend ownership filters apply to every page and read operation. Browser push delivery continues to exclude read, expired and obsolete notices.

Member Court Rental and its reused self-rescheduling calendar place courts with matching preferred times first within each floor. Courts with no matching open sessions are grey and disabled. Changing the date or preferred times re-evaluates availability. Admin and Badminton FO share the same disabled court headers for the selected time, while existing reservation records remain accessible for operational actions.

The pending booking filter now derives accepted database enum values instead of synthesizing an invalid `PENDING` value. Finance pending filters were checked separately for members, Admin and Badminton FO without rewriting ledger data.

## Browser alerts and sound

Every authenticated role sees a notification opt-in card after login on supported browsers. **Not now** dismisses it for the current login session; an already enabled account is not prompted again. The same controls remain available through the bell's **Enable browser alerts** button. Chrome permission is requested directly from the Enable click, because native permission needs a user gesture. HTTPS is required outside localhost. The existing sound control also updates the device's push sound preference. Browser/OS mute, autoplay restrictions and notification permissions remain authoritative; a website cannot force audible alerts.

The notification-only service worker handles background pushes and notification clicks. It intercepts no application fetches and caches no authenticated pages or tokens. It checks the current account binding, limits click navigation to the same origin, suppresses duplicate notification IDs and clears displayed alerts when the account changes. Logout disables the subscription, unbinds the account and unsubscribes the device.

The server sends existing notification records to matching, active recipients. It excludes read, expired and obsolete notices and does not replay pre-subscription backlog. Durable delivery rows, unique recipient/device keys and expiring leases coordinate concurrent workers. Temporary failures back off and retry; expired endpoints are disabled. Transport retries are at least once; stable notification tags and worker deduplication suppress repeat visible alerts. No duplicate domain notification records are created.

Subscriptions accept validated encryption keys and known HTTPS push service endpoints. Ownership changes require possession of the device's existing subscription keys. Private VAPID keys are server-only; the authenticated config endpoint exposes only readiness and the public application key.

## Configuration and deployment

1. Apply the SQLite or PostgreSQL migration `20261130100000_browser_push_notifications` and regenerate Prisma.
2. For local setup, run `node backend/scripts/setup-browser-push.mjs`. It creates a stable key pair in ignored `backend/.env`, preserves existing keys and prints no secret values.
3. Configure `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY` and `PUSH_VAPID_SUBJECT` securely for the API runtime. Use the same pair on all replicas. Do not rotate one key independently.
4. The existing long-running Express API starts the delivery worker every five seconds. Test servers do not send outbound pushes. Serverless hosting requires a scheduled worker invocation; a request-only runtime cannot guarantee a persistent timer.
5. Serve `/zawana-notifications-sw.js` from the frontend origin. Each user enables permission on each device. Browser push-provider delivery remains subject to connectivity, browser and OS settings.

No production deployment is performed by this change. Local schema setup is backed up and checks existing domain table contents before and after migration.

## Verification

- `node scripts/test-persistent-inbox-finance-browser.mjs`: real pending Finance/API filters, member payment filtering and preferred-time court availability for members and both staff workspaces; verifies booking and ledger records remain unchanged.
- `node scripts/test-notifications-browser.mjs` and `node scripts/test-badminton-notifications-browser.mjs`: read-state persistence, history retention, filters, pagination, failure recovery and responsive layouts.
- Frontend and backend builds/typechecks; stabilization and rescheduling lint.
- Backend domain tests: strict policy boundary, independent grouped states, notification-read independence, coach ownership, refund completion and duplicates.
- Backend push tests: recipient filtering, device ownership, concurrent claims, durable retries, expired subscriptions and revocation.
- `node scripts/test-operational-actions-browser.mjs`: actual API/database, two staff sessions, reactive calendar indicators and counters, grouped deep links, refund recording, coach response, retry and reduced-motion layouts at 320/390/768/1440 pixels.
- `node scripts/test-member-coach-notification-actions-browser.mjs`: real coach decisions and member payments/cancellations, failure/retry, duplicate-click protection, one receipt and persistent history.
- `node scripts/test-browser-push-browser.mjs` (also `--role=member` and `--role=coach`): Chrome permission gesture, authenticated subscription, actual service-worker notification calls via DevTools push injection, sound/mute options, duplicate suppression, account/URL protection and logout. External push transport is stubbed in domain tests; no messages are sent to real user devices during QA.

Platform references: [MDN Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API/Using_the_Notifications_API), [MDN background push](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation), [web-push library](https://github.com/web-push-libs/web-push).
