import test from 'node:test';
import assert from 'node:assert/strict';
import {customerEmailLink,customerPhoneLink} from '../../src/utils/customerContact.js';
test('customer contact actions use actual safe stored contact information',()=>{
 assert.equal(customerPhoneLink('+95 (9) 123-456-789'),'tel:+959123456789');assert.equal(customerPhoneLink('09 123 4567'),'tel:091234567');
 for(const value of ['',null,'Not provided','javascript:12345678','++9512345678','123'])assert.equal(customerPhoneLink(value),null);
 assert.equal(customerEmailLink('customer@example.com'),'mailto:customer%40example.com');
 for(const value of ['',null,'guest@walkin.invalid','not-an-email','user\nbcc@example.com'])assert.equal(customerEmailLink(value),null);
});
