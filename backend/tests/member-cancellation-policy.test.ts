import test from 'node:test';
import assert from 'node:assert/strict';
import { assertMemberCancellationPermission } from '../src/services/memberCancellationPolicy.js';
import { pushFailureCode } from '../src/services/nativePush.js';
test('member cancellation policy blocks court and private course while preserving authorized staff and other services',()=>{
 for(const kind of ['court','private_course']){
  assert.throws(()=>assertMemberCancellationPermission({role:'member'},kind),(e:any)=>e.statusCode===403&&e.code==='MEMBER_CANCELLATION_DISABLED');
  for(const role of ['admin','badminton_fo'])assert.doesNotThrow(()=>assertMemberCancellationPermission({role},kind));
 }
 assert.doesNotThrow(()=>assertMemberCancellationPermission({role:'member'},'class'));
});
test('push diagnostics retain only known error codes and never expose provider secrets',()=>{
 for(const code of ['DeviceNotRegistered','InvalidCredentials','SenderIdMismatch'])assert.equal(pushFailureCode(code),code);
 assert.equal(pushFailureCode('secret token in a provider message'),'PROVIDER_REJECTED');assert.equal(pushFailureCode(null),'PROVIDER_REJECTED');
});
