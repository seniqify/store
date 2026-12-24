/**
 * The price check on an order, in the owner's words.
 *
 * The server works every bill out again from the shop's own prices
 * (shared/order-check.mjs) and leaves its answer on the order: price_check is
 * 'ok', 'low', 'unknown' or 'skip', price_expected is what the bill comes to.
 * Only an order still waiting to go out is worth a second look.
 *
 * Tested in tests/order-check.test.mjs.
 */
import { formatINR } from './currency.js';

const WAITING = ['new', 'confirmed'];

/** The order needs a look at its total before it is accepted or sent. */
export function priceFlagged(o) {
  return WAITING.includes(o?.status) && !o?.awb && (o?.price_check === 'low' || o?.price_check === 'unknown');
}

/** The note for the order card, or '' when there is nothing to say. */
export function priceNote(o) {
  if (!priceFlagged(o)) return '';
  if (o.price_check === 'low') {
    return `Check the total first. This order says ${formatINR(Number(o.total) || 0)}, but at your shop’s prices it comes to ${formatINR(Number(o.price_expected) || 0)}. This can happen when you change a price or the delivery charge while a customer is ordering.`;
  }
  return 'Check the total first. A product or option in this order is no longer in your shop as it was, so its price could not be checked.';
}
