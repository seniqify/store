/**
 * Advance payment, part 3 (20 December 2026): the money an advance brought in,
 * for the Money tab, Hisaab and the sales statement.
 *
 * An advance order is a cash-on-delivery order with advance columns
 * (supabase/advance-payment-forward.sql, advance-part2-forward.sql):
 *
 *   advance_paid         what the customer paid online before it shipped
 *   advance_paid_at      when
 *   advance_refunded     what the shop gave back (cancelled orders only)
 *   advance_refunded_at  when
 *
 * The money rules every screen uses, so they always agree:
 *
 *   kept        advance_paid − advance_refunded: the shop's money, in hand
 *   not paid    an order not delivered yet: total − kept is still to collect
 *   came back   the parcel came back: the shop keeps the advance, so only
 *               total − kept is lost
 *   delivered   paid in full: kept came as the advance, total − kept as cash
 *               at the door
 *   cancelled   not a sale. Whatever was kept after the refund is still the
 *               shop's money, and is reported on its own line
 *
 * Money is in paise, integers, like the metric files that call these.
 */

const paise = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) : 0; };

/** The advance the customer paid, in paise. */
export function advancePaidPaise(o) {
  return Math.max(0, paise(o?.advance_paid));
}

/** What the shop gave back, in paise; never more than was paid. */
export function advanceRefundedPaise(o) {
  return Math.min(advancePaidPaise(o), Math.max(0, paise(o?.advance_refunded)));
}

/**
 * The part of the advance the shop kept, in paise, never more than the order
 * itself (an advance can't be more than the order, but the money rules must
 * hold even if a row says otherwise).
 */
export function advanceKeptPaise(o) {
  const kept = advancePaidPaise(o) - advanceRefundedPaise(o);
  const total = Math.max(0, paise(o?.total));
  return Math.max(0, Math.min(kept, total));
}

/** Did this order ever have an advance paid on it? */
export function hasAdvancePaid(o) {
  return advancePaidPaise(o) > 0;
}

/**
 * What is still to come in or was lost on a sale: the total less the advance
 * the shop already has. For 'collected' sales this is the cash at delivery.
 */
export function afterAdvancePaise(o) {
  return Math.max(0, Math.max(0, paise(o?.total)) - advanceKeptPaise(o));
}
