import test from 'node:test';
import assert from 'node:assert/strict';
import { badmintonPaymentInput, badmintonPaymentAudit, badmintonSaleTotals } from '../src/services/badmintonSale.js';

const input = badmintonPaymentInput;
test('cash and online require employee identity; only online requires a reference', () => {
  assert.equal(input.parse({paymentMethod:'Cash',employeeName:'Staff'}).discountPercent,0);
  assert.equal(input.parse({paymentMethod:'Online Payment',employeeName:'Staff',transactionId:'REF-123'}).transactionId,'REF-123');
  for(const value of [{paymentMethod:'Cash'}, {paymentMethod:'Cash',employeeName:' '}, {paymentMethod:'Online Payment',employeeName:'Staff'}, {paymentMethod:'Online Payment',transactionId:'REF-123'}, {paymentMethod:'Card',employeeName:'Staff'}, {paymentMethod:'Manual (simulated)',employeeName:'Staff'}])assert.throws(()=>input.parse(value));
  const audit=badmintonPaymentAudit({paymentMethod:'Online Payment',employeeName:' Employee ',transactionId:' REF-123 '});assert.equal(audit.staff,'Employee');assert.equal(audit.externalReference,'ref-123');assert.equal(audit.confirmationMode,'MANUAL');
});
test('percentage discounts preserve the original price and round to whole MMK', () => {
  assert.deepEqual(badmintonSaleTotals(150000, 10), { amount: 150000, discount: 15000, tax: 0, finalAmount: 135000 });
  assert.equal(badmintonSaleTotals(999, 12.5).finalAmount, 874);
  assert.equal(badmintonSaleTotals(150000, 0).finalAmount, 150000);
  assert.equal(badmintonSaleTotals(150000, 100).finalAmount, 0);
});
test('invalid discounts cannot create a negative or inflated sale', () => {
  for (const discountPercent of [-1, 100.01, Infinity, NaN, '10']) {
    assert.throws(() => input.parse({ paymentMethod: 'Cash', employeeName: 'Staff', discountPercent }));
  }
  assert.throws(() => badmintonSaleTotals(-100, 10));
});
