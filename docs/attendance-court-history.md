# Attendance purchasers and court rental history

Admin and Badminton FO use the same attendance overview, beneficiary page and court timetable.

## Registered package purchasers

`badmintonPurchasers` resolves every enrollment separately. An original order's registered purchaser takes priority, followed by the purchase's registered user, linked paid ledger records and the legacy enrollment's registered user. Beneficiary names and receipt customer text are never used to infer a purchaser. Unlinked legacy walk-ins display “Not recorded”. Inactive registered accounts remain readable in history.

Attendance APIs include `purchasedBy: { id, name } | null` on each package. Customer pages show a common purchaser when all packages agree, or direct employees to each package's purchaser when buyers differ. Both the attendance dialog and customer page show an explicit Purchased By field. Dependent attendees use their own initials rather than their purchasing account's avatar.

## Calendar history and time

The court desk feed includes occupying statuses plus completed bookings. Expired payment holds, declined requests and cancellations retain their existing exclusion rules. This calendar status set does not change capacity, completion, payment, refund or rescheduling policies. Rental duration is calculated from the recorded time range rather than a fixed hour. Completed private courses remain in the shared timetable; existing date-bounded weekly recurrence is preserved.

The shared Yangon clock advances without a refresh. Empty cells become unavailable when their start time is reached. Reservation cards remain ongoing until their end time, then display Ended with a muted version of their original booking color. Their customer, time, booking details and click behavior remain available. Blocked and maintenance styles retain priority. Future dates remain upcoming, and past dates use elapsed styles. Selected empty sessions that lapse also disable creation actions; backend past-time validation remains authoritative.

The legend explains ongoing, past empty and past booked states. No schema change is required by this improvement beyond the beneficiary purchasing schema already present in this branch.

## Verification

- `backend/tests/attendance-purchaser.test.ts`: self purchase, third-party purchases with different buyers for one beneficiary, multi-item order buyer, manual receipt links, legacy accounts, unknown payer and inactive original purchaser; both staff roles and overview endpoints.
- `backend/tests/frontend-booking-time.test.ts`: Yangon boundaries, ongoing/end transitions, previous/future dates and UTC date rollover.
- `backend/tests/booking-completion.test.ts`: historical calendar status inclusion, unchanged capacity statuses, unchanged money and attendance after completion.
- `scripts/test-attendance-court-history-browser.mjs`: isolated real database, Admin and FO, actual attendance/customer navigation, simulated clock progression, completed rental/private/weekly history, historical detail clicks, expired selection and backend past-booking rejection, future dates and responsive layouts. No production mocks.
- Existing attendance, FO court parity, refund and reviewed rescheduling journeys cover the surrounding workflows.

Production gates include the three new beneficiary checkout, manual private-slot and historical timetable browser journeys in the active Badminton FO CI job. The PostgreSQL job creates a separate `beneficiary_qa_ci` database, applies the full production migration chain, and runs beneficiary purchasing, QR, renewal and concurrent retry checks against it. Local PostgreSQL client generation, TypeScript and backend compilation are checked separately from SQLite integration tests.
