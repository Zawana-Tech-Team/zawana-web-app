# Coach availability, photography and platform branding

## Scope and review

Implemented on `feature/coach-availability-brand`, rebased onto latest main after PR #20 was merged. The PWA work remains separately documented in that PR. No merge or production deployment of this feature is authorized by this change. The original working checkout and its unrelated pending work are preserved.

The supplied Desktop `ref1.png` and `ref2.png` informed the summary cards, filters, weekly grid and daily focus list. Session content and metrics come from application records; screenshot example people, sessions and counts are not production data.

## Calendar and availability architecture

`backend/src/services/coachAvailability.ts` is the shared coach-time policy. It combines linked working hours, occupying bookings, scheduled/checked-in gym sessions, persisted coach blocks and off-duty periods. Half-open intervals allow adjacent sessions and reject partial overlaps. Malformed occupied legacy times fail closed for staff review rather than silently freeing the coach.

Private-course availability, coach acceptance, staff course creation, private rescheduling/replacement choices and gym scheduling use this policy. Existing court eligibility, closures, weekly blocks, pricing, reservation expiry, payment and role checks remain in their original services. Cancellations/refunds and expiry release time according to existing booking status transitions; no financial operation is queued or replayed.

Mutation entry points serialize on the Coach row. Private-course submissions, acceptance and confirmed rescheduling retain the existing Court → Coach resource-lock order. A block mutation locks only the Coach before checking commitments; it never attempts a Court lock. Batch selections save atomically and cannot overlap each other or occupied reservations. Pending reservations are protected as well as confirmed sessions. Edits/deletes require the block revision and return 409 for stale changes. Ownership is derived from the authenticated coach account, never a submitted coach ID.

Working hours use `Schedule.coachId` and role `coach`. Recognized weekdays are full/abbreviated English day names or 0–6 (Sunday–Saturday). Adjacent shifts combine. If no linked schedule exists, the existing 06:00–22:00 facility policy remains in effect; once a schedule exists, missing/disabled weekdays mean off-duty. There is no new recurring-shift editor in this change. Legacy ambiguous/unmatched person-name schedules remain intact for administrator review. A catalog `Class` with only a coach name and display time is not treated as a dated reservation; only actual dated, assigned activities occupy a coach.

The member web course picker now consumes the shared coach-slot response, including working hours and blocks, rather than deriving coach availability from bookings alone. Its rescheduling flow may exclude only the authenticated member’s own assigned booking. Staff creation forms subscribe to revision changes and clear newly invalid selected times.

The web calendar has day/week/month navigation, status filters/legend, selected-slot blocking, date ranges, full-day off-duty and edit/removal. The Today button opens a chronological activity list without empty slots. It highlights upcoming/ongoing activities. The week view shows selectable available hours; the month view opens a day. Bookings retain links to their existing workflow pages. Gym activities and unavailable periods are included.

A durable `CoachAvailabilityRevision` row changes in the same transaction as block writes. One shared visible-web-tab check every two seconds and an active-app mobile check invalidate relevant reads when this revision changes, including across server workers. Same-browser mutations also broadcast immediately; normal booking polling/focus/reconnection refresh remains in place. Disconnected/suspended clients refresh on reconnection/resume; the backend always validates the final submission. This is bounded polling, not a promise of instantaneous delivery over a disconnected network.

## Database changes

Both providers include `20261210120000_coach_availability`:

- Add `CoachAvailabilityBlock`: coach/date, start/end minutes, kind, optional reason, revision, creation/update times and coach/date index.
- Add nullable `Schedule.coachId` foreign key and Coach relation; add `coach` to the PostgreSQL schedule-role enum.
- Link legacy coach schedules only when an exact person name maps to exactly one coach. Existing rows/doctor schedules are retained.
- Add/seed the durable revision row.

An obsolete SQLite startup cleanup that rebuilt Schedule without coach columns is removed. Without this correction a restart would delete newly linked working hours. Schema changes now remain the migration's responsibility.

All dates/minutes use the existing business policy. Keep `BUSINESS_TIME_ZONE=Asia/Yangon` consistent with the existing web/mobile business-clock convention.

## API changes

Existing responses remain compatible; `/api/coach/calendar?start=YYYY-MM-DD&end=YYYY-MM-DD` adds `blocks`, `workingHours`, `training` and `timeZone` alongside `coach`/`bookings`. Ranges are limited to 62 days. Cancelled/expired sessions remain distinguishable in history. The calendar no longer silently truncates valid date-range results at 300 rows.

New authenticated endpoints:

| Endpoint | Access | Behavior |
| --- | --- | --- |
| GET `/api/coach/availability/revision` | Member, coach, admin, badminton FO, gym FO | Opaque integer invalidation revision; no customer/schedule details |
| GET `/api/coach/availability/slots` | Member, coach, admin, badminton FO | Shared coach-only slot policy for member court choices; optional booking exclusion requires ownership |
| POST `/api/coach/availability/blocks` | Active owning coach | Atomic `{slots:[{date,startMinute,endMinute}],kind,reason}`; maximum 90 slots |
| PATCH `/api/coach/availability/blocks/:id` | Active owning coach | Same body for one period plus `revision` |
| DELETE `/api/coach/availability/blocks/:id` | Active owning coach | `{revision}`; 204 on success |

Kinds are `BLOCKED` / `OFF_DUTY`; periods are restricted to facility hours. Invalid dates/ranges return 400; occupied or stale periods return 409; another account cannot edit a coach's periods. Member availability reveals only availability reasons, never a coach's personal block reason.

## Brand and photography

Web tokens in `src/index.css` cover dark blue `#161442`, yellow `#C4AF49`, white/neutral surfaces, semantic colors, type, spacing, borders, radii and shadows. Shared Buttons/Cards consume the tokens. Mobile `src/design/tokens.ts` and authentication tokens use the same blue/yellow/white palette with a darker accessible text accent. Operational semantic colors remain distinct.

`PhotographyHero` uses existing responsive court/gym/Revive photographs, with explicit dimensions, eager/high-priority hero loading and lazy below-the-fold images. Existing service tabs, member packages, community content, navigation anchors and calls to action are retained. Homepage motion is reduced and decorative animation disabled. Three.js, React Three Fiber, Drei, unused renderer/model components, GLB and generator are removed after checking consumers. The established cinematic browser command verifies the replacement photography UI.

Missing photography: there are no verified additional athlete portraits/training-session or sports-store photographs supplied for this request. Existing facilities are used; the existing store equipment illustration remains explicitly an illustration. No unrelated stock imagery or fabricated facility photos were introduced.

## Mobile notification investigation and fixes

The mobile implementation is in `/Users/fred/Documents/zawana-mobile-app` on its matching feature branch, preserving its existing uncommitted baseline. Changes are local and are not silently bundled with unrelated authentication/native project work into a new commit.

Code-level causes identified:

1. The native receive listener called an empty callback, leaving foreground inbox/actions stale until normal polling. A read-invalidation bus now refreshes active notification and business data consumers.
2. Routine `setPushOwner(null)` dismissed notifications and cleared the last response. This could race a cold-start notification tap. Normal handler ownership changes now preserve the response; explicit disable/logout performs dismissal and clearing.
3. Displayed toggle state reflected registration/preferences without rechecking actual OS/channel authorization. Permission state is now checked on mount/resume and for registration, with provisional iOS grants supported. Android channels are created before permission prompting; a user-disabled channel is respected. Permanently denied users are directed to device settings. Failed synchronization clears unverified registration state.
4. Preference writes could overwrite another change or a newly selected account's state. Writes are serialized, merged against the latest values and scoped to their account key. If enabling cannot persist consent, registration is revoked (or its existing durable pending revocation is retained).

Existing installation secrets remain in SecureStore; registration binds the installation to the authenticated user/session and a per-owner binding. Stale account/token work is revoked, Expo token rotation resynchronizes registration, foreground display is owner-checked/deduplicated, and taps resolve through the owned backend notification endpoint and existing route allowlist before navigation. Routine synchronization does not clear cold-start responses. Explicit logout/disable retains existing revocation behavior. No business mutation is replayed by push invalidation.

Native support still requires a correctly built app and backend configuration. Expo Go is explicitly rejected for remote token registration. The backend configuration is not inferred from an unauthenticated production request: real production flags/credentials have not been changed or certified here.

Required external configuration (existing contract):

- `NATIVE_PUSH_ENABLED=true` on the backend.
- `EXPO_PUSH_PROJECT_ID` exactly matching the app's EAS project ID.
- `EXPO_PUSH_ACCESS_TOKEN` on the backend if Expo enhanced push security is enabled; never place this secret in app/public environment variables.
- Valid Android FCM v1 credentials/Firebase native configuration for the built application ID; Apple push entitlement, provisioning/APNs credentials and native iOS configuration for the built bundle ID.
- A native development/release build containing expo-notifications and the configured notification icon/channels. An older APK cannot acquire native modules through JavaScript alone.

References: [SDK 57 notifications](https://docs.expo.dev/versions/v57.0.0/sdk/notifications/) and the mobile repository's existing `docs/NATIVE_PUSH.md` / `docs/IOS_PUSH_SETUP.md`.

## Validation

Recorded 10 December 2026:

- Backend suite: 337 tests, 333 passed, 4 PostgreSQL-only skipped locally. A parallel full run initially hit the existing court-test startup timeout; the isolated court recheck passed 17/17, and the complete suite passed with concurrency 4.
- New service and HTTP tests cover working hours, partial overlaps, protected bookings, atomic multi-slot changes, full-day off-duty, ownership, stale revisions, durable invalidation and removal. Existing concurrent private-course and gym scheduling tests passed.
- Coach browser journey passed multi-slot blocking, authoritative member availability, removal, full-day off-duty, activity-only Today and 320/390/768 responsive checks. A discovered narrow-screen overflow was fixed and rechecked.
- Photography browser checks passed across 22 viewport sizes plus low-power/reduced-motion and orientation/service-selection checks. No WebGL canvas is present.
- Node 22 two-release production PWA suite passed with the new homepage/calendar/revision checks. Static precache decreased from roughly 3.16 MB before this redesign to roughly 2.18 MB; only approved public static assets are cached.
- Web production build, eight lint domains and schema validation passed. PostgreSQL client/build and final GitHub CI status are recorded in the PR.
- Mobile: 211 tests passed; TypeScript/lint passed; Android Hermes/Metro export passed. Final export/check records are in the mobile handoff document.

Local artifacts: `artifacts/coach-availability`, `artifacts/photography`, `artifacts/pwa`. Browser-only test fixtures remain isolated temporary databases and never production records. New calendar/photography journeys run in the existing independent PWA CI job; the previously disabled stabilization-browser job remains disabled.

## Deployment, acceptance and rollback

1. PWA PR #20 is already on main. Review this feature and merge only after approval. Preserve existing reverse-proxy, exact-SHA release and backup procedures.
2. Back up the database; run the matching provider migration before starting the new backend. For SQLite: `pnpm --dir backend exec prisma migrate deploy`. For PostgreSQL: `pnpm --dir backend run prisma:migrate:postgres` followed by the existing PostgreSQL client/build procedure.
3. Confirm a coach's linked working hours, date/timezone and block ownership on staging. Check member/coach/FO/admin availability, a competing booking, rescheduling, cancellation/refund release and one-hour expiry. Link ambiguous legacy hours only after verifying coach identity.
4. Release backend and web together so the new revision/block endpoints exist when the new UI loads. Run the existing PWA HTTPS/scope/cache-header verifier and prompted-update acceptance procedure. Existing installed clients update through the safe PWA prompt.
5. Review the mobile working baseline and this task's changed files before pushing a coherent mobile commit. Build/sign through the existing EAS workflow after credentials/configuration review. A JavaScript export is not a signed native release.
6. Before production acceptance, test native Android/iOS enable/deny/permanently-denied/settings-return, sound/channel changes, restart, account switch/logout, token refresh, foreground/background/terminated delivery, duplicate suppression and owned deep links. Use isolated test users/devices. No physical-device delivery or production push credential certification is claimed; Android emulator availability and a successful export do not establish real delivery. iOS simulator tooling is unavailable here.

For application rollback, retain the additive tables/columns and stored blocks. Do not run an older server that ignores coach blocks while accepting new bookings: it can violate saved availability, and the pre-change SQLite startup cleanup can remove coach hours. Prefer a forward fix; if an emergency rollback is required, disable new scheduling writes at the reverse proxy/maintenance boundary until an availability-aware backend is restored. Keep financial/history records intact. Use the existing PWA retirement-worker procedure when reverting beyond PWA support. No rollback was executed on production.

## Follow-up: 10 PM closing and date-step availability

Facility bookings now run 06:00–22:00. Court rentals, classes, private courses, gym scheduling, replacement availability and coach block controls share the updated closing limit. Clinic appointment hours retain their separate existing policy. Web rental/coach/FO grids include the 21:00–22:00 slot; longer sessions must still finish by closing. The coach calendar's Gym training filter is removed.

GET `/api/coach/availability/days` accepts the coach, duration, start/end (at most 42 days) and an optional owned booking exclusion, and returns date/availability/count only. Both private-course date pickers use it to disable days without a complete available session; partial blocks do not close a day if another valid session remains. Reconnection/revision checks refresh dates and prevent continuing with a newly unavailable selected day.

Migration `20261210160000_extend_operating_hours` extends current/future full-day OFF_DUTY records from 06:00–21:00 to 06:00–22:00, increments their revisions and invalidates open clients. Historical and explicitly bounded partial periods are preserved. Apply it before exposing the later slot. A local SQLite backup was taken before applying it for localhost.
