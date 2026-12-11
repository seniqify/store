import { hostMode } from './hostMode.js';
import { onlinePayOffered, razorpayTestMode } from './domainPayments.js';

/**
 * Cash on Delivery, on or off (founder, 2026-12-11). A shop with LIVE Razorpay
 * can turn COD off (`payments.codOff`), so customers pay online to order.
 *
 * A customer must always have a way to order, so COD comes back by itself where
 * online payment cannot be taken: Razorpay disconnected or in test mode, or a
 * page on the shop's own domain that Razorpay has not approved yet.
 *
 * Pickup is not delivery: those orders can still be paid at the shop.
 */

/** May this shop turn COD off? Only when customers can really pay online. */
export function canTurnCodOff(payments) {
  return Boolean(payments?.razorpay) && !razorpayTestMode(payments);
}

/** Has the shop turned COD off (and can still take money online)? */
export function codTurnedOff(payments) {
  return payments?.codOff === true && canTurnCodOff(payments);
}

/** On this page, must this order be paid online? */
export function onlineOnly(payments, { pickup = false, mode = hostMode() } = {}) {
  return !pickup && codTurnedOff(payments) && onlinePayOffered(payments, mode);
}
