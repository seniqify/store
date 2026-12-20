/**
 * shared/advance.mjs — "pay a part now, the rest on delivery".
 * Founder-approved mockup, 20 December 2026 (canvas TsDgAbNRCBYGxUw6esrYU9).
 * Pure ESM, no imports: the storefront, the dashboard and the tests read the
 * same rules.
 *
 * WHO must pay an advance, and HOW MUCH, is decided by the database
 * (public.advance_rule, supabase/advance-payment-forward.sql): it needs the
 * shop's own order history, which a browser can never read, and an amount from
 * a browser is never trusted. This file holds the settings' defaults, the
 * amount formula (the Settings preview; the SQL repeats it and
 * tests/advance-payment.test.mjs keeps the two equal) and how an order row
 * reads once it has an advance.
 *
 * An advance order is a cash-on-delivery order (payment_method 'cod') that
 * also carries advance_due, then advance_paid once Razorpay confirms it. So
 * everything built for COD keeps working: the courier collects the balance.
 */

export const ADVANCE_MIN = 99;
export const ADVANCE_MAX = 2000;

export const ADVANCE_DEFAULTS = Object.freeze({
  on: false,
  mode: 'smart',                // smart | all | above
  above: 2000,                  // mode 'above': orders from this amount
  checks: Object.freeze({ firstBig: true, address: true, refused: true, big: true, pincode: true }),
  firstBigAbove: 1000,          // a first order from a number, above this
  bigAbove: 5000,               // any order above this
  amountType: 'fixed',          // fixed | pct | ship
  fixed: 200,
  pct: 10,
  riskyCod: 'hide',             // hide | allow: may a risky order still choose plain COD?
  reward: Object.freeze({ on: false, type: 'flat', value: 100 }),   // pay in full online: flat ₹ | pct %
  unpaid: Object.freeze({ after: 'cancel', hours: 6 }),             // advance never paid: cancel | cod
  remind: true,                 // one WhatsApp reminder 30 minutes after (part 2)
  remindLang: 'en',             // the reminder's language: en | hi | mr (part 3)
  refund: Object.freeze({ customerCancel: 'keep', keep: 100 }),     // customer cancels before it ships: all | keep
});

/** The reminder's languages: one approved WhatsApp template each. */
export const REMIND_LANGS = Object.freeze([
  Object.freeze({ key: 'en', label: 'English' }),
  Object.freeze({ key: 'hi', label: 'हिंदी' }),
  Object.freeze({ key: 'mr', label: 'मराठी' }),
]);

const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);

/** The shop's advance settings, every field filled in and in range. */
export function advanceSettings(config) {
  const a = config?.payments?.advance || {};
  const D = ADVANCE_DEFAULTS;
  const checks = {};
  for (const k of Object.keys(D.checks)) checks[k] = a.checks?.[k] !== false;
  return {
    on: a.on === true,
    mode: pick(a.mode, ['smart', 'all', 'above'], D.mode),
    above: Math.max(1, Math.round(num(a.above, D.above))),
    checks,
    firstBigAbove: Math.max(0, Math.round(num(a.firstBigAbove, D.firstBigAbove))),
    bigAbove: Math.max(0, Math.round(num(a.bigAbove, D.bigAbove))),
    amountType: pick(a.amountType, ['fixed', 'pct', 'ship'], D.amountType),
    fixed: Math.round(num(a.fixed, D.fixed)),
    pct: Math.min(50, Math.max(1, Math.round(num(a.pct, D.pct)))),
    riskyCod: pick(a.riskyCod, ['hide', 'allow'], D.riskyCod),
    reward: {
      on: a.reward?.on === true,
      type: pick(a.reward?.type, ['flat', 'pct'], D.reward.type),
      value: Math.max(0, Math.round(num(a.reward?.value, D.reward.value))),
    },
    remind: a.remind !== false,
    remindLang: pick(a.remindLang, REMIND_LANGS.map((l) => l.key), D.remindLang),
    unpaid: {
      after: pick(a.unpaid?.after, ['cancel', 'cod'], D.unpaid.after),
      hours: Math.min(72, Math.max(1, Math.round(num(a.unpaid?.hours, D.unpaid.hours)))),
    },
    refund: {
      customerCancel: pick(a.refund?.customerCancel, ['all', 'keep'], D.refund.customerCancel),
      keep: Math.max(0, Math.round(num(a.refund?.keep, D.refund.keep))),
    },
  };
}

/** May this shop ask advances at all? Needs LIVE Razorpay, like turning COD off. */
export function canAskAdvance(payments) {
  return Boolean(payments?.razorpay) && String(payments?.mode || '').toLowerCase() !== 'test';
}

/**
 * The advance for an order of `total` (whole rupees). `cart` is the shop's
 * config.cart, for 'ship' (delivery charge + COD fee). Never below ₹99, never
 * above ₹2,000, never more than the order itself. SAME formula as the SQL.
 */
export function advanceAmount(s, total, cart = {}) {
  const t = Math.round(Number(total) || 0);
  if (t < 1) return 0;
  let raw;
  if (s?.amountType === 'pct') raw = (t * Math.min(50, Math.max(1, Number(s.pct) || 10))) / 100;
  else if (s?.amountType === 'ship') raw = (Number(cart?.shippingCharge) || 0) + (Number(cart?.codCharge) || 0);
  else raw = Number(s?.fixed);
  if (!Number.isFinite(raw)) raw = ADVANCE_DEFAULTS.fixed;
  const a = Math.min(ADVANCE_MAX, Math.max(ADVANCE_MIN, Math.round(raw)));
  return Math.min(a, t);
}

/** none | waiting | paid — where an order's advance stands. */
export function advanceState(o) {
  if (!(Number(o?.advance_due) > 0)) return 'none';
  if (Number(o?.advance_paid) > 0) return 'paid';
  return o?.paid === true ? 'none' : 'waiting';    // paid in full another way
}

/** What is still to collect on delivery: the total less an advance received. */
export function balanceDue(o) {
  const paid = Number(o?.advance_paid) > 0 ? Number(o.advance_paid) : 0;
  return Math.max(0, Math.round((Number(o?.total) || 0) - paid));
}

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

/** Why the shop's rule asked an advance, in the owner's words (advance_reasons codes). */
export function advanceReasonText(code, s = ADVANCE_DEFAULTS) {
  switch (code) {
    case 'refused':  return 'Refused or returned an order before';
    case 'firstBig': return `First order from this number, above ${inr(s.firstBigAbove)}`;
    case 'address':  return 'Address has no house or flat number';
    case 'big':      return `Order above ${inr(s.bigAbove)}`;
    case 'pincode':  return '2 or more parcels to this pincode came back';
    case 'all':      return 'Your rule: every cash-on-delivery order';
    case 'above':    return `Your rule: orders from ${inr(s.above)}`;
    case 'owner':    return 'You asked for it';
    default:         return '';
  }
}

/**
 * What the customer is told when cash on delivery is not offered (advance_quote's
 * `reason`). Anything learnt from the number's past orders reads only as
 * 'history', so a quote never tells a stranger how someone else ordered.
 */
export function advanceCustomerReason(reason) {
  switch (reason) {
    case 'address': return 'Add your house or flat number, or pay a small advance.';
    case 'value':   return 'Bigger orders need a small advance.';
    case 'pincode': return 'Deliveries to this pincode need a small advance.';
    default:        return 'This shop asks a small advance for this order.';
  }
}

/** The refund promise shown to the customer after paying an advance. */
export function advanceRefundLines(s, advance) {
  const a = Math.round(Number(advance) || 0);
  const keep = Math.min(a, s?.refund?.keep || 0);
  const lines = [`If the shop cancels, you get all ${inr(a)} back.`];
  lines.push(s?.refund?.customerCancel === 'keep' && keep > 0
    ? `Cancel before it ships and you get ${inr(a - keep)} back (the shop keeps ${inr(keep)}).`
    : `Cancel before it ships and you get all ${inr(a)} back.`);
  return lines;
}

/** The owner's own WhatsApp message asking an advance (part 2). `link` is the
 *  buyer's order page, where it is paid. */
export function advanceAskMessage({ name, store, due, balance, link }) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'there';
  return `Hi ${first}, your order from ${store || 'our shop'} is ready to send. 📦\n\n`
    + `Please pay ${inr(due)} here to book it: ${link}\n\n`
    + `The rest, ${inr(balance)}, is paid at delivery (cash or UPI). Thank you!`;
}

/** Refund choices for a cancelled order's advance: all of it, or the shop's
 *  rule (keep ₹X). [{ amount, label }] */
export function advanceRefundOptions(s, paid) {
  const p = Math.round(Number(paid) || 0);
  if (!(p > 0)) return [];
  const all = { amount: p, label: `Refund all ${inr(p)}` };
  const keep = Math.min(p - 1, Math.round(Number(s?.refund?.keep) || 0));
  return s?.refund?.customerCancel === 'keep' && keep > 0
    ? [all, { amount: p - keep, label: `Refund ${inr(p - keep)} (keep ${inr(keep)})` }]
    : [all];
}
