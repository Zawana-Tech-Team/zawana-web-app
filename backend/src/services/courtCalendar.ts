import { occupyingStatuses } from './courtBooking.js';
import type { BookingStatus } from '@prisma/client';

/** Calendar history is broader than the statuses that reserve court capacity. */
export const courtCalendarStatuses: BookingStatus[] = [...occupyingStatuses, 'completed', 'COMPLETED'];
