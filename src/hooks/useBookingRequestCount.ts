import { useEffect, useState } from 'react';
import { get } from '../api';
import { useAuth } from '../context/AuthContext';
import { useBookingRevision } from './useBookingRevision';

type Request = { id: string; bookingId: string; status: string };
/** Count pending bookings independently, even when their requests share a group. */
export function useBookingRequestCount() {
  const { user } = useAuth();
  const owner = `${user?.id}:${user?.role}`;
  const member = user?.role === 'member';
  const enabled = member || user?.role === 'admin' || user?.role === 'badminton_fo';
  const revision = useBookingRevision(enabled);
  const [result, setResult] = useState({ owner: '', count: 0 });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void Promise.all([
      get<Request[]>('/rescheduling/requests'),
      member ? get<Request[]>('/rescheduling/private') : Promise.resolve([]),
    ]).then(([requests, proposals]) => {
      const statuses = member ? ['PENDING_CUSTOMER'] : ['PENDING_CUSTOMER', 'ADMIN_HANDLING', 'CUSTOMER_SELECTING', 'AWAITING_ADDITIONAL_PAYMENT'];
      const bookings = new Set(requests.filter(row => statuses.includes(row.status)).map(row => row.bookingId));
      for (const proposal of proposals) if (proposal.status === 'PENDING') bookings.add(proposal.bookingId);
      if (live) setResult({ owner, count: bookings.size });
    }).catch(() => { /* Retain the last known count during a temporary outage. */ });
    return () => { live = false; };
  }, [enabled, member, owner, revision]);
  return result.owner === owner ? result.count : 0;
}
