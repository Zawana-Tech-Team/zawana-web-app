import "../../api";

export function courtBookingRow(b: any) {
  let customerName = '';
  try {
    customerName = JSON.parse(b.meta || '{}')?.customerName || ''
  } catch {}
  return {
    ...b,
    customer: customerName || b.user?.name || 'Walk-in',
    court: b.court?.name || b.location
  }
}

export type StaffBookingView = 'availability' | 'bookings' | 'requests' | 'refunds';

export function staffBookingView(params: URLSearchParams, fallback: StaffBookingView): StaffBookingView {
  const activity = params.get('activity');
  if (activity && ['availability', 'bookings', 'requests', 'refunds'].includes(activity)) return activity as StaffBookingView;
  if (params.has('request') || params.has('batch')) return 'requests';
  return params.get('history') === '1' ? 'bookings' : fallback;
}
