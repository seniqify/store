// Advance payment, part 1 (founder-approved mockup, 20 December 2026): the
// customer pays a part now through the shop's own Razorpay, the rest on
// delivery. Who pays and how much is the DATABASE's call (advance_rule); these
// keep the shared rules, the money paths and the order card from drifting.
// The SQL itself was run on a real database in development (PGlite, 50 checks).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ADVANCE_DEFAULTS, ADVANCE_MIN, ADVANCE_MAX, advanceSettings, advanceAmount, advanceState, balanceDue,
  canAskAdvance, advanceReasonText, advanceCustomerReason, advanceRefundLines,
} from '../shared/advance.mjs';
import { prepayReward, priceOrder } from '../shared/pricing.mjs';
import { orderStage, nextStep, paymentChip, confirmation, orderSteps } from '../src/utils/orderCard.js';
import { isPaymentIncomplete, classifyOrder } from '../src/utils/commerceMetrics.js';
import { rtoRisk, customerHistory } from '../src/utils/rtoRisk.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SQL = read('supabase/advance-payment-forward.sql');

test('settings: off by default, every value in range', () => {
  const s = advanceSettings({});
  assert.equal(s.on, false);
  assert.equal(s.mode, 'smart');
  assert.deepEqual(s.checks, { firstBig: true, address: true, refused: true, big: true, pincode: true });
  assert.equal(s.unpaid.after, 'cancel');
  const bad = advanceSettings({ payments: { advance: { on: true, mode: 'x', pct: 900, unpaid: { hours: 500 }, checks: { address: false } } } });
  assert.equal(bad.mode, 'smart');
  assert.equal(bad.pct, 50);
  assert.equal(bad.unpaid.hours, 72);
  assert.equal(bad.checks.address, false);
  assert.equal(bad.checks.big, true);
});

test('only a shop with LIVE Razorpay can ask an advance', () => {
  assert.equal(canAskAdvance({ razorpay: true, mode: 'live' }), true);
  assert.equal(canAskAdvance({ razorpay: true }), true);
  assert.equal(canAskAdvance({ razorpay: true, mode: 'test' }), false);
  assert.equal(canAskAdvance({}), false);
});

test('the amount: fixed, % or delivery + COD fee; 99 to 2,000; never more than the order', () => {
  const cart = { shippingCharge: 99, codCharge: 49 };
  assert.equal(advanceAmount({ ...ADVANCE_DEFAULTS }, 7999, cart), 200);
  assert.equal(advanceAmount({ amountType: 'pct', pct: 10 }, 7999, cart), 800);
  assert.equal(advanceAmount({ amountType: 'ship' }, 7999, cart), 148);
  assert.equal(advanceAmount({ amountType: 'fixed', fixed: 10 }, 7999, cart), ADVANCE_MIN);
  assert.equal(advanceAmount({ amountType: 'fixed', fixed: 9999 }, 70000, cart), ADVANCE_MAX);
  assert.equal(advanceAmount({ amountType: 'fixed', fixed: 500 }, 300, cart), 300);
  assert.equal(advanceAmount({ amountType: 'fixed', fixed: 500 }, 0, cart), 0);
  // The SQL clamps the same way.
  assert.match(SQL, /v_amount := least\(least\(greatest\(round\(v_raw\), 99\), 2000\), v_total\);/);
  assert.match(SQL, /least\(greatest\(coalesce\(nullif\(a ->> 'pct', ''\)::numeric, 10\), 1\), 50\)/);
});

test('an order row: none, waiting, paid; the balance is what the courier collects', () => {
  assert.equal(advanceState({ total: 900 }), 'none');
  assert.equal(advanceState({ total: 900, advance_due: 200 }), 'waiting');
  assert.equal(advanceState({ total: 900, advance_due: 200, advance_paid: 200 }), 'paid');
  assert.equal(advanceState({ total: 900, advance_due: 200, paid: true }), 'none', 'paid in full another way');
  assert.equal(balanceDue({ total: 7999, advance_due: 500, advance_paid: 500 }), 7499);
  assert.equal(balanceDue({ total: 7999, advance_due: 500 }), 7999);
});

test('words: the owner sees why; a customer never learns how a number ordered before', () => {
  assert.equal(advanceReasonText('firstBig', advanceSettings({})), 'First order from this number, above ₹1,000');
  assert.equal(advanceReasonText('refused'), 'Refused or returned an order before');
  assert.match(advanceCustomerReason('history'), /This shop asks a small advance/);
  assert.doesNotMatch(advanceCustomerReason('history'), /refus|return|before|first/i);
  assert.match(SQL, /else 'history' end\);/);
  assert.deepEqual(advanceRefundLines({ refund: { customerCancel: 'keep', keep: 100 } }, 500),
    ['If the shop cancels, you get all ₹500 back.', 'Cancel before it ships and you get ₹400 back (the shop keeps ₹100).']);
  assert.match(advanceRefundLines({ refund: { customerCancel: 'all' } }, 500)[1], /all ₹500 back/);
});

test('pay in full now and save: only online, only while advance payment is on, ₹1 left at least', () => {
  const cfg = (reward, on = true) => ({ payments: { advance: { on, reward } } });
  assert.equal(prepayReward(cfg({ on: true, type: 'flat', value: 100 }), 'online', 7999), 100);
  assert.equal(prepayReward(cfg({ on: true, type: 'pct', value: 2 }), 'online', 7999), 160);
  assert.equal(prepayReward(cfg({ on: true, type: 'flat', value: 100 }), 'cod', 7999), 0);
  assert.equal(prepayReward(cfg({ on: true, type: 'flat', value: 100 }, false), 'online', 7999), 0);
  assert.equal(prepayReward(cfg({ on: false, type: 'flat', value: 100 }), 'online', 7999), 0);
  assert.equal(prepayReward(cfg({ on: true, type: 'flat', value: 100 }), 'online', 60), 59);
  // The server's own price uses it too, so the shadow check agrees.
  const store = { products: [{ id: 1, name: 'Cooler', price: 7999 }], cart: {}, payments: { advance: { on: true, reward: { on: true, type: 'flat', value: 100 } } } };
  const q = priceOrder(store, { lines: [{ productId: 1, qty: 1 }], paymentMethod: 'online' });
  assert.equal(q.totals.prepayReward, 100);
  assert.equal(q.totals.total, 7899);
  assert.equal(priceOrder(store, { lines: [{ productId: 1, qty: 1 }], paymentMethod: 'advance' }).totals.total, 7999);
});

test('the order row: an advance is saved as COD with the choice; the reward comes off the total', () => {
  const svc = read('src/utils/orderService.js');
  const build = svc.slice(svc.indexOf('export function buildOrderRow'), svc.indexOf('export async function saveOrder'));
  assert.match(build, /payment_method: method === 'advance' \? 'cod' : method,/);
  assert.match(build, /advance_due: Math\.max\(1, Math\.round\(Number\(customerDetails\.advanceAmount\) \|\| 0\)\)/);
  assert.match(build, /const netTotal = afterCoupon - reward;/);
  assert.doesNotMatch(build, /advance_paid/);
});

test('the database sets the advance, and no browser records one as paid', () => {
  const guard = SQL.slice(SQL.indexOf('create or replace function public.orders_advance_guard()'), SQL.indexOf('drop trigger if exists orders_advance_guard'));
  assert.match(guard, /new\.advance_paid    := null;\n  new\.advance_paid_at := null;\n  new\.advance_ref     := null;\n  new\.advance_due     := null;/);
  assert.match(guard, /if not v_chose or lower\(coalesce\(new\.payment_method, ''\)\) <> 'cod'/);
  assert.match(guard, /new\.advance_due     := \(r ->> 'amount'\)::numeric;/);
  assert.match(guard, /exception when others then/, 'a broken rule never blocks an order');
  assert.match(SQL, /revoke all on function public\.advance_rule\(text, text, numeric, text, text, uuid\) from public, anon, authenticated;/);
  assert.match(SQL, /grant execute on function public\.advance_quote\(text, text, numeric, text, text\) to anon, authenticated, service_role;/);
  assert.match(SQL, /revoke all on function public\.advance_sweep\(timestamptz\) from public, anon, authenticated;/);
  // The sweep and "Accept as COD" never touch an order paid in full.
  const sweep = SQL.slice(SQL.indexOf('create or replace function public.advance_sweep'));
  assert.match(sweep, /and o\.paid is not true/);
  assert.match(read('supabase/advance-payment-schedule.sql'), /cron\.schedule\('pocketlink-advance-sweep', '\*\/15 \* \* \* \*'/);
});

test('Razorpay: only the advance the database set is charged, and it is recorded as the advance', () => {
  const create = read('supabase/functions/payments-create-order/index.ts');
  assert.match(create, /const isAdvance = method === 'cod' && Number\(order\.advance_due\) > 0;/);
  assert.match(create, /const amount = toPaise\(isAdvance \? order\.advance_due : order\.total\);/);
  assert.match(create, /purpose: 'advance'/);
  const verify = read('supabase/functions/payments-verify/index.ts');
  assert.match(verify, /String\(rzOrder\.notes\?\.purpose \?\? ''\) === 'advance'/);
  assert.match(verify, /Number\(rzOrder\.amount\) !== due/);
  assert.match(verify, /update\(\{ advance_paid: order\.advance_due, advance_paid_at: new Date\(\)\.toISOString\(\), advance_ref: razorpay_payment_id \}\)/);
  const adv = verify.slice(verify.indexOf("=== 'advance'"), verify.indexOf("if (Number(rzOrder.amount) !== toPaise(order.total))"));
  assert.doesNotMatch(adv, /paid: true/, 'an advance never marks the order paid');
  const notify = read('supabase/functions/send-otp/index.ts');
  assert.match(notify, /'advance_due', 'prepay_discount',/);
  assert.match(notify, /advance paid · \$\{inr\(Math\.max\(0, \(Number\(saved\?\.total\) \|\| 0\) - paidAdv\)\)\} at delivery/);
});

test('the order card: waiting is not a sale yet, paid collects the balance', () => {
  const waiting = { id: 'a', status: 'new', payment_method: 'cod', total: 7999, advance_due: 500, created_at: new Date().toISOString() };
  assert.equal(isPaymentIncomplete(waiting), true);
  assert.equal(classifyOrder(waiting), 'payment_incomplete');
  assert.equal(orderStage(waiting), 'not_paid');
  assert.equal(nextStep(waiting, {}).primary, 'accept_cod');
  assert.equal(paymentChip(waiting).text, 'Waiting for ₹500 advance');
  assert.equal(orderSteps(waiting)[1].label, 'Advance');
  const paid = { ...waiting, advance_paid: 500 };
  assert.equal(isPaymentIncomplete(paid), false);
  assert.equal(orderStage(paid), 'to_ship');
  assert.equal(paymentChip(paid).text, 'Advance ₹500 paid · collect ₹7,499');
  assert.deepEqual(confirmation(paid), { done: true, waiting: false, how: 'advance paid' });
  const plain = { ...waiting, advance_due: null };
  assert.equal(paymentChip(plain).text, 'COD · collect ₹7,999');
  // No "high return risk" once an advance was asked.
  const risky = { ...paid, destination: 'MG Road, Pune - 411001' };
  assert.equal(rtoRisk(risky, customerHistory([risky])).level, 'none');
});

test('the courier booking, the slip and the card collect the balance', () => {
  assert.match(read('src/components/manage/ShipBookModal.jsx'), /codAmount: balanceDue\(o\),/);
  assert.match(read('src/utils/deliverySlip.js'), /ADVANCE PAID/);
  const tab = read('src/components/manage/OrdersTab.jsx');
  assert.match(tab, /Delivered · \$\{collectStr\} collected/);
  assert.match(tab, /case 'accept_cod':/);
  assert.match(tab, /const changed = await waiveAdvance\(slug, pin, o\.id\);/);
});

test('checkout: the database is asked, plain COD stays where no advance is asked', () => {
  const form = read('src/components/form/CustomerDetailsForm.jsx');
  assert.match(form, /fetchAdvanceQuote\(\{ slug: config\.slug, phone: advPhone, total: advBase, destination: advDest, pincode: formData\.pincode \}\)/);
  assert.match(form, /: chosenPay === 'advance' \? \(advQuote \? 'advance' : 'cod'\)/);
  assert.match(form, /: \(chosenPay === 'cod' \|\| !chosenPay\) && codBlocked \? 'advance'/);
  assert.match(form, /amount:     payMethod === 'advance' \? advAmount : finalTotal,/);
  assert.match(form, /purpose:    payMethod === 'advance' \? 'advance' : 'order',/);
  // An advance never marks the order paid on the device.
  const pay = form.slice(form.indexOf("if (payMethod === 'advance') {"), form.indexOf('orderRow.paid = true;'));
  assert.match(pay, /Recorded as the ADVANCE by payments-verify/);
});
