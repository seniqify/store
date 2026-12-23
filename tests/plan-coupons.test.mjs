// PocketLink promo codes (founder, 2026-12-23): TRY7 = 7 days free, every
// feature, once per number; SAVE1000 = ₹1,000 off the 12-month package, first
// year only, applied by a Razorpay offer the server attaches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLAN_COUPONS, planCoupon, couponFor } from '../shared/plan-coupons.mjs';
import { validateCoupon } from '../src/utils/coupons.js';
import { PRICE } from '../src/utils/planLimits.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r/g, '');

test('the codes are what the founder asked for', () => {
  assert.deepEqual(Object.keys(PLAN_COUPONS).sort(), ['SAVE1000', 'SENIQIFY', 'TRY7']);
  assert.deepEqual({ ...PLAN_COUPONS.TRY7 }, { kind: 'free', plan: 'premium', days: 7, once: true, label: '7 days free, every feature' });
  assert.equal(PLAN_COUPONS.SAVE1000.kind, 'discount');
  assert.equal(PLAN_COUPONS.SAVE1000.off, 1000);
  assert.equal(PLAN_COUPONS.SAVE1000.period, 'yearly');
  assert.equal(PLAN_COUPONS.SAVE1000.firstOnly, true);
  assert.equal(PLAN_COUPONS.SENIQIFY.days, 30, 'the Seniqify combo is unchanged');
});

test('codes are read the way people type them', () => {
  for (const c of ['try7', ' Try7 ', 'TRY 7']) assert.equal(planCoupon(c)?.code, 'TRY7', c);
  assert.equal(validateCoupon('save1000').code, 'SAVE1000');
  for (const c of ['', null, 'TRY8', 'constructor', '__proto__', 'toString']) assert.equal(planCoupon(c), null, String(c));
});

test('SAVE1000 works only on the 12-month package and takes ₹1,000 off', () => {
  assert.deepEqual(couponFor('SAVE1000', 'premium', 'yearly', PRICE.yearly).price, 13999);
  for (const period of ['quarterly', 'halfyearly', 'monthly']) assert.equal(couponFor('SAVE1000', 'premium', period, 7499).reason, 'period', period);
  assert.equal(couponFor('SAVE1000', 'business', 'yearly', 1999).reason, 'plan', 'not on old plans');
  assert.equal(couponFor('nope', 'premium', 'yearly', 14999).reason, 'unknown');
});

test('TRY7 is free on any package', () => {
  for (const period of ['quarterly', 'halfyearly', 'yearly']) assert.deepEqual([couponFor('TRY7', 'premium', period, 1).ok, couponFor('TRY7', 'premium', period, 1).price], [true, 0]);
});

test('the server attaches the offer itself, only for a discount code, and refuses an unready one', () => {
  const fn = read('supabase/functions/create-razorpay-subscription/index.ts');
  assert.match(fn, /import \{ couponFor \} from '\.\.\/\.\.\/\.\.\/shared\/plan-coupons\.mjs'/);
  assert.match(fn, /const use = couponFor\(coupon, plan, period, 0\);/);
  assert.match(fn, /if \(!use\.ok \|\| use\.def\.kind !== 'discount'\) throw/);
  assert.match(fn, /if \(!isRealOfferId\(offerId\)\) throw new Error\('This code isn’t ready yet/);
  assert.match(fn, /\.\.\.\(offerId \? \{ offer_id: offerId \} : \{\}\)/);
  assert.doesNotMatch(fn, /offer_id:\s*(body|coupon|req)/, 'never an offer id from the browser');
  assert.match(fn, /SAVE1000: '(offer_[A-Za-z0-9]+)?'/);
});

test('the checkout pays the discounted amount through Razorpay and claims TRY7 once', () => {
  const page = read('src/pages/Checkout.jsx');
  assert.match(page, /const payNow   = offCode \? Math\.max\(0, amount - applied\.off\) : amount;/);
  assert.match(page, /body: \{ plan: planKey, period, phone, \.\.\.\(offCode \? \{ coupon: applied\.code \} : \{\}\) \}/);
  assert.match(page, /Pay ₹\$\{payNow\.toLocaleString/);
  const claim = page.indexOf("supabase.rpc('claim_plan_coupon'"); const grant = page.indexOf('await retry(() => upgradePlan(existing, applied.plan, expires))');
  const guard = page.indexOf('This code is for new shops.');
  assert.ok(guard > 0 && claim > guard && grant > claim, 'check the plan, then claim, then grant');
});

test('the database knows exactly the once-only codes', () => {
  const sql = read('supabase/plan-coupon-claims-forward.sql');
  const listed = /v_code not in \(([^)]*)\)/.exec(sql)[1].match(/[A-Z0-9]+/g);
  assert.deepEqual(listed, Object.entries(PLAN_COUPONS).filter(([, d]) => d.once).map(([c]) => c));
});
