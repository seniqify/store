// Promo codes for PocketLink's own packages (not a shop's coupons for its buyers).
// PURE: read by the plan checkout (src/pages/Checkout.jsx) and by the
// create-razorpay-subscription function, so a discount is checked on the server
// and the browser shows the same thing.
//
//   kind 'free'      the package free for `days` days, no payment. `once`: one
//                    claim per phone number (plan_coupon_claims).
//   kind 'discount'  rupees off one package; Razorpay takes it off through an
//                    offer made in the Razorpay dashboard (OFFER_IDS in the
//                    function). `firstOnly`: renewals are the full price.
export const PLAN_COUPONS = Object.freeze({
  // Combo activation: customers buying the Seniqify WhatsApp-API bundle get
  // PocketLink included; the founder applies this at onboarding or renewal.
  SENIQIFY: Object.freeze({ kind: 'free', plan: 'business', days: 30, label: '1 month free, every feature (Seniqify combo)' }),
  // 2026-12-23 (founder): a week to try every feature, once per number.
  TRY7: Object.freeze({ kind: 'free', plan: 'premium', days: 7, once: true, label: '7 days free, every feature' }),
  // 2026-12-23 (founder): ₹1,000 off the 12-month package, first year only.
  SAVE1000: Object.freeze({ kind: 'discount', period: 'yearly', off: 1000, firstOnly: true, label: '₹1,000 off the 12-month package' }),
});

const clean = (code) => String(code ?? '').trim().toUpperCase().replace(/\s+/g, '');

/** The code's definition with its name, or null. Case and spaces do not matter. */
export function planCoupon(code) {
  const c = clean(code);
  return Object.hasOwn(PLAN_COUPONS, c) ? { code: c, ...PLAN_COUPONS[c] } : null;
}

/**
 * Can this code be used for this package? { ok: true, price } (the first
 * payment) or { ok: false, reason }: 'unknown' | 'period' (a discount for
 * another package) | 'plan'.
 */
export function couponFor(code, plan, period, price) {
  const def = planCoupon(code);
  if (!def) return { ok: false, reason: 'unknown' };
  if (def.kind === 'free') return { ok: true, def, price: 0 };
  if (plan !== 'premium') return { ok: false, reason: 'plan', def };
  if (def.period && def.period !== period) return { ok: false, reason: 'period', def };
  return { ok: true, def, price: Math.max(0, (Number(price) || 0) - def.off) };
}
