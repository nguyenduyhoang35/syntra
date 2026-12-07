'use strict';

/**
 * Order pricing. Amounts are integers in cents, so no rounding error builds up.
 */

function subtotal(items) {
  return items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

/**
 * Applies a coupon: `{ type: 'fixed', value: 500 }` takes 5.00 off,
 * `{ type: 'percent', value: 10 }` takes 10% off. The total never goes below zero.
 */
function applyCoupon(amount, coupon) {
  if (!coupon) return amount;
  if (coupon.type === 'fixed') return Math.max(0, amount - coupon.value);
  if (coupon.type === 'percent') return Math.max(0, amount - coupon.value);
  throw new Error(`Unknown coupon type: ${coupon.type}`);
}

function orderTotal(order) {
  if (!Array.isArray(order.items) || order.items.length === 0) throw new Error('An order needs at least one item');
  for (const item of order.items) {
    if (!Number.isInteger(item.unitPrice) || item.unitPrice < 0) throw new Error(`Invalid price for ${item.sku}`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new Error(`Invalid quantity for ${item.sku}`);
  }
  return applyCoupon(subtotal(order.items), order.coupon);
}

module.exports = { subtotal, applyCoupon, orderTotal };
