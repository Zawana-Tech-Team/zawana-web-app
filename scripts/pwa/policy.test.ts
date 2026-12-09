import test from 'node:test';
import assert from 'node:assert/strict';
import { beginRequest, blockUpdateForWork, isUpdateLocked, lockForUpdate, markUncertainRequest, updateBlockedReason } from '../../src/pwa/activity.ts';

const location = { pathname: '/member' };
let modal = false;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
Object.defineProperty(globalThis, 'location', { configurable: true, value: location });
Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelector: () => modal ? {} : null } });

test('an idle dashboard can update, but a live request, workflow or modal cannot', () => {
  assert.equal(updateBlockedReason(), '');
  const finish = beginRequest();
  assert.match(updateBlockedReason(), /requests/);
  finish(); finish(); // Idempotent cleanup, including rejected requests.
  assert.equal(updateBlockedReason(), '');
  for (const pathname of ['/court-booking', '/private-course', '/admin/transactions', '/check-in', '/bookings', '/cafe', '/store-fo']) {
    location.pathname = pathname;
    assert.match(updateBlockedReason(), /workflow/);
  }
  location.pathname = '/member'; modal = true;
  assert.match(updateBlockedReason(), /dialogs/);
  modal = false;
});
test('update preparation stops new API operations until released', () => {
  lockForUpdate(true); assert.equal(isUpdateLocked(), true);
  assert.throws(() => beginRequest(), /updating/);
  lockForUpdate(false); beginRequest()();
});
test('pending shared carts stay protected after leaving a transaction route', () => {
  const release = blockUpdateForWork('Finish the pending cart.');
  assert.match(updateBlockedReason(), /pending cart/);
  release(); assert.equal(updateBlockedReason(), '');
});
test('unknown operation outcomes prevent automatic update/reload', () => {
  markUncertainRequest();
  assert.match(updateBlockedReason(), /Check its history/);
});
