'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { subtotal, applyCoupon, orderTotal } = require('../src/orders');

const items = [
  { sku: 'book', unitPrice: 2000, quantity: 1 },
  { sku: 'pen', unitPrice: 150, quantity: 4 },
];

test('subtotal adds price times quantity', () => {
  assert.equal(subtotal(items), 2600);
});

test('a fixed coupon takes its value off, never below zero', () => {
  assert.equal(applyCoupon(2600, { type: 'fixed', value: 500 }), 2100);
  assert.equal(applyCoupon(300, { type: 'fixed', value: 500 }), 0);
});

test('an order without items or with a bad quantity is refused', () => {
  assert.throws(() => orderTotal({ items: [] }), /at least one item/);
  assert.throws(() => orderTotal({ items: [{ sku: 'x', unitPrice: 1, quantity: 0 }] }), /Invalid quantity/);
});
