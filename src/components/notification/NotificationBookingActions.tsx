import { useRef, useState } from 'react';
import { getToken, post } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { INBOX_REFRESH, markNotificationsRead } from '../../services/notificationInbox';
import { startPayment } from '../../services/paymentFlow';
import type { InboxNotice } from './NotificationPresentation';

type Action = 'accept' | 'decline' | 'pay' | 'cancel';

/** Retain the existing coach decision and member payment workflows in either reading surface. */
export function NotificationBookingActions({ notice, onChanged }: { notice: InboxNotice; onChanged?: () => unknown }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState<Action | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const courseRequest = user?.role === 'coach' && notice.title === 'New private course request';
  const memberPayment = user?.role === 'member' && notice.title === 'Coach confirmed your private course';
  if (done || notice.actionAvailable === false || notice.type !== 'booking' || notice.entityType !== 'booking' || !notice.entityId || (!courseRequest && !memberPayment)) return null;

  const act = async (action: Action) => {
    if (pending.current) return;
    const token = getToken();
    pending.current = true; setBusy(action); setError('');
    try {
      let message: string;
      if (action === 'accept' || action === 'decline') {
        const result = await post<{ paymentStatus: string }>(`/coach/private-courses/${notice.entityId}/decision`, { decision: action });
        message = action === 'decline' ? 'Request declined; the reservation was released.' : result.paymentStatus === 'paid' ? 'Paid session approved.' : 'Request accepted. The member has 24 hours to pay.';
      } else if (action === 'pay') {
        await startPayment(`/member/private-courses/${notice.entityId}/pay`);
        message = 'Manual/simulated payment confirmed. No external charge was made.';
      } else {
        await post(`/member/private-courses/${notice.entityId}/cancel`, {});
        message = 'Private course cancelled. The court and coach reservation were released.';
      }
      if (getToken() !== token) return;
      setDone(true);
      await markNotificationsRead([notice.id]).catch(() => {});
      window.dispatchEvent(new Event(INBOX_REFRESH));
      void onChanged?.();
      if (action !== 'pay') window.dispatchEvent(new CustomEvent('zawana-toast', { detail: message }));
    } catch (failure) {
      if (getToken() === token) setError(failure instanceof Error ? failure.message : 'Could not update this booking. Please try again.');
    } finally {
      pending.current = false; setBusy(null);
    }
  };

  return <div className="notification-booking-actions">
    {error && <p role="alert">{error}</p>}
    <div>
      {courseRequest ? <>
        <button type="button" className="notification-booking-action" disabled={!!busy} aria-busy={busy === 'decline'} onClick={() => void act('decline')}>{busy === 'decline'?'Saving…':'Decline'}</button>
        <button type="button" className="notification-booking-action is-primary" disabled={!!busy} aria-busy={busy === 'accept'} onClick={() => void act('accept')}>{busy === 'accept'?'Saving…':'Accept request'}</button>
      </> : <>
        <button type="button" className="notification-booking-action" disabled={!!busy} aria-busy={busy === 'cancel'} onClick={() => void act('cancel')}>{busy === 'cancel'?'Cancelling…':'Cancel booking'}</button>
        <button type="button" className="notification-booking-action is-primary" disabled={!!busy} aria-busy={busy === 'pay'} onClick={() => void act('pay')}>{busy === 'pay'?'Confirming payment…':'Confirm simulated payment'}</button>
      </>}
    </div>
  </div>;
}
