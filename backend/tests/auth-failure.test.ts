import test from 'node:test';
import assert from 'node:assert/strict';
import { authFailure } from '../src/utils/authFailure.js';
import { authErrorMessage } from '../../src/services/authErrors.js';

test('auth failures distinguish database availability, schema failures and internal errors without disclosing details', () => {
  for (const code of ['P1000', 'P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037']) {
    const result = authFailure({code, message:'postgresql://private:secret@example/db'});
    assert.equal(result?.status, 503); assert.equal(result?.code, 'AUTH_DATABASE_UNAVAILABLE');
  }
  assert.equal(authFailure({name:'PrismaClientInitializationError',errorCode:'P1001'})?.code,'AUTH_DATABASE_UNAVAILABLE');
  for (const code of ['P2021', 'P2022', 'P2010']) assert.equal(authFailure({code})?.code, 'AUTH_DATABASE_ERROR');
  assert.equal(authFailure(new Error('sensitive internal error'))?.code, 'AUTH_INTERNAL_ERROR');
  for (const code of ['P2002', 'P2003', 'P2025', 'P2034']) assert.equal(authFailure({code}), null);
  for (const statusCode of [400,401,403,409,428,429]) assert.equal(authFailure({statusCode,code:'BUSINESS_RULE'}), null);
  for (const code of ['AUTH_CONFIGURATION','AUTH_UNAVAILABLE','AUTH_VERIFICATION_FAILED']) {
    const result = authFailure({statusCode:503,code,message:'private credential path'});
    assert.equal(result?.code,code); assert.equal(result?.status,503);
    assert.doesNotMatch(JSON.stringify(result),/private|credential/);
  }
});
test('client keeps origin, database, network, credentials and session errors distinct and traceable', () => {
  const errors = [
    {code:'FORBIDDEN_ORIGIN',status:403}, {code:'AUTH_DATABASE_UNAVAILABLE',status:503},
    {code:'AUTH_DATABASE_ERROR',status:500}, {code:'AUTH_INTERNAL_ERROR',status:500},
    {code:'auth/network-request-failed'}, {code:'INVALID_CREDENTIALS',status:401},
    {code:'SESSION_REVOKED',status:401},
  ];
  const messages = errors.map(error => authErrorMessage({...error, requestId:'request-123',message:'SQL secret Bearer token'}));
  assert.equal(new Set(messages).size, errors.length);
  for (const message of messages) { assert.match(message,/Reference: request-123/); assert.doesNotMatch(message,/SQL|secret|Bearer/); assert.equal(authErrorMessage(new Error(message)),message); }
  assert.match(messages[0],/https:\/\/thezawana.com/);
  assert.match(authErrorMessage({status:500}),/could not be completed/);
  for(const code of ['auth/user-token-expired','auth/id-token-expired','auth/id-token-revoked','auth/invalid-user-token'])assert.match(authErrorMessage({code}),/session has expired/);
  assert.match(authErrorMessage({code:'SESSION_EXCHANGE_INTERRUPTED'}),/timed out or was interrupted/);
});
