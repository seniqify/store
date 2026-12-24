// The price check on a saved order: shared/order-check.mjs, the order-create
// endpoint, the payment step, and what the owner reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkOrder, holdsPayment, smallGap, checkSavedOrder, GRACE_MS } from '../shared/order-check.mjs';
import { priceFlagged, priceNote } from '../src/utils/priceCheck.js';
import { buildCartItem } from '../src/utils/variants.js';
import { calcCartTotals } from '../shared/pricing.mjs';
import { applyCartOffers, applyOffersToProducts } from '../src/utils/offers.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
const NOON = new Date('2026-12-24T06:30:00Z');   // 12:00 in India, a Thursday

const shop = (over = {}) => ({
  products: [
    { id: 'tea', name: 'Tea 250 g', price: 200, category: 'c1', stock: 0 },
    { id: 'shoe', name: 'Chappal', price: 400, category: 'c2',
      variants: { label: 'Size', options: [{ name: '8', price: 400 }, { name: '9', price: 450 }] },
      variantExtras: [{ label: 'Colour', options: [{ name: 'Red' }, { name: 'Tan', price: 500 }] }] },
    { id: 'gst', name: 'Lamp', price: 100, gstRate: 0.18, category: 'c1' },
  ],
  cart: { shippingCharge: 50, freeShippingAbove: 1000 },
  ...over,
});
const line = (productId, name, qty = 1, extra = {}) => ({ productId, name, qty, price: 1, ...extra });
const order = (items, total, over = {}) => ({ items, total, status: 'new', payment_method: 'online', destination: 'Pune', notes: '', ...over });
const check = (cfg, row, at = NOON) => checkOrder(cfg, row, at);

test('a right total is ok, a lower one is low and says what the shop charges', () => {
  assert.deepEqual(check(shop(), order([line('tea', 'Tea 250 g', 2)], 450)), { verdict: 'ok', reason: null, expected: 450 });
  const low = check(shop(), order([line('tea', 'Tea 250 g', 2)], 1));
  assert.equal(low.verdict, 'low');
  assert.equal(low.expected, 450);
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g', 2)], 449.2)).verdict, 'ok', 'a rupee of rounding');
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g', 2)], 900)).verdict, 'ok', 'more is the customer’s own choice');
});

test('prices written on the lines are never used', () => {
  const r = check(shop(), order([line('tea', 'Tea 250 g', 1, { price: 5, free: true })], 55));
  assert.equal(r.verdict, 'low');
  assert.equal(r.expected, 250);
});

test('the size and colour decide the price', () => {
  assert.equal(check(shop(), order([line('shoe', 'Chappal', 1, { variant: '9, Red' })], 500)).expected, 500);
  const tan = buildCartItem(shop().products[1], '8', ['Tan']);
  const total = calcCartTotals([{ ...tan, qty: 1 }], shop().cart, 'online').total;
  assert.equal(check(shop(), order([line('shoe', 'Chappal', 1, { variant: tan.variant })], total)).verdict, 'ok', tan.variant);
  assert.deepEqual(check(shop(), order([line('shoe', 'Chappal', 1, { variant: '11' })], 500)).reason, 'option');
});

test('a line must carry the name of the product it is priced as', () => {
  assert.equal(check(shop(), order([line('tea', 'Gold ring')], 250)).reason, 'name');
  assert.equal(check(shop(), order([line('gone', 'Tea 250 g')], 250)).reason, 'product');
});

test('odd quantities and empty orders are for a person to look at', () => {
  for (const qty of [0, -1, 1.5, 'two', null]) assert.equal(check(shop(), order([line('tea', 'Tea 250 g', qty)], 250)).verdict, 'unknown', String(qty));
  assert.equal(check(shop(), order([], 250)).verdict, 'unknown');
  assert.equal(check(null, order([line('tea', 'Tea 250 g')], 250)).verdict, 'unknown');
});

test('an enquiry and an abandoned checkout are not orders', () => {
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g')], 0, { payment_method: '', destination: '' })).verdict, 'skip');
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g')], 0)).verdict, 'low', 'an order for ₹0 is not an enquiry');
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g')], 9, { status: 'abandoned' })).verdict, 'skip');
});

test('tax, COD charge, free delivery and pickup, as the checkout works them out', () => {
  assert.equal(check(shop(), order([line('gst', 'Lamp')], 168)).verdict, 'ok');
  const cfg = shop({ cart: { shippingCharge: 50, freeShippingAbove: 1000, codCharge: 30 } });
  const cod = calcCartTotals([{ ...cfg.products[0], qty: 1 }], cfg.cart, 'cod').total;
  assert.equal(check(cfg, order([line('tea', 'Tea 250 g')], cod, { payment_method: 'cod' })).verdict, 'ok');
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g', 5)], 1000)).verdict, 'ok');
  assert.equal(check(shop(), order([line('tea', 'Tea 250 g')], 200, { destination: '🏬 Pickup from shop' })).verdict, 'ok');
});

test('a coupon counts when the order names one of the shop’s own', () => {
  const cfg = shop({ coupons: [{ code: 'DIWALI', active: true, discountType: 'flat', discountValue: 40 }] });
  const paid = (total, notes) => check(cfg, order([line('tea', 'Tea 250 g', 2)], total, { notes })).verdict;
  assert.equal(paid(410, 'Coupon DIWALI (−₹40)'), 'ok');
  assert.equal(paid(410, ''), 'low');
  assert.equal(paid(50, 'Coupon FAKE (−₹400)'), 'low');
});

test('sales: today’s price, the two hours after one ends, and buy one get one', () => {
  const happy = shop({ offers: [{ id: 'o', active: true, discountType: 'percent', discountValue: 50, appliesTo: 'all', schedule: { type: 'happyHours', from: '11:00', to: '12:30' } }] });
  const half = order([line('tea', 'Tea 250 g', 2)], 250);
  assert.equal(check(happy, half).verdict, 'ok', 'noon in India, whatever the server’s clock');
  assert.equal(check(happy, half, new Date(NOON.getTime() + GRACE_MS)).verdict, 'ok', 'the customer was still checking out');
  assert.equal(check(happy, half, new Date(NOON.getTime() + 3 * GRACE_MS)).verdict, 'low');

  const bogo = shop({ offers: [{ id: 'b', active: true, discountType: 'bxgy', buyQty: 1, getQty: 1, freeMode: 'same', appliesTo: 'products', productIds: ['tea'], schedule: { type: 'always' } }] });
  const applied = applyCartOffers([{ ...bogo.products[0], qty: 2 }], bogo.offers, applyOffersToProducts(bogo.products, bogo.offers, NOON), NOON);
  const total = calcCartTotals(applied.lines, bogo.cart, 'online').total;
  assert.ok(total < 450, `one of the two is free: ${total}`);
  const lines = applied.lines.map((l) => line('tea', 'Tea 250 g', l.qty, l.free ? { free: true } : {}));
  assert.equal(check(bogo, order(lines, total)).verdict, 'ok');
  assert.equal(check(shop(), order(lines, total)).verdict, 'low', 'no such sale in the shop');
});

test('a payment waits for a real gap, not for a small one', () => {
  assert.equal(smallGap(100), 20);
  assert.equal(smallGap(2000), 100);
  assert.equal(holdsPayment({ verdict: 'low', expected: 460 }, 450), false, 'the delivery charge went up ₹10');
  assert.equal(holdsPayment({ verdict: 'low', expected: 460 }, 1), true);
  assert.equal(holdsPayment({ verdict: 'unknown', expected: null }, 460), true);
  assert.equal(holdsPayment({ verdict: 'ok', expected: 460 }, 460), false);
  assert.equal(holdsPayment(null, 460), false, 'the check could not run: the payment goes on');
});

// ── with the database ───────────────────────────────────────────────────────

/** Just enough of supabase-js: what each table answers, and what was written. */
function fakeDb({ config = shop(), configError = null, table = [] } = {}) {
  const wrote = [];
  const from = (name) => ({
    select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: configError ? null : { config }, error: configError }),
      limit: async () => ({ data: table, error: null }),
    }) }),
    update: (v) => ({ eq: (c, id) => ({ is: async (col, val) => { wrote.push({ name, v, id, only: [col, val] }); return { error: null }; } }) }),
  });
  return { from, wrote };
}
const saved = (over = {}) => ({ id: 'o1', store_slug: 's', created_at: NOON.toISOString(), price_check: null, price_expected: null, ...order([line('tea', 'Tea 250 g')], 250), ...over });

test('the answer is written once, only on an order without one', async () => {
  const db = fakeDb();
  assert.equal((await checkSavedOrder(db, saved())).verdict, 'ok');
  assert.deepEqual(db.wrote, [{ name: 'orders', v: { price_check: 'ok', price_expected: null }, id: 'o1', only: ['price_check', null] }]);
  const low = fakeDb();
  await checkSavedOrder(low, saved({ total: 10 }));
  assert.deepEqual(low.wrote[0].v, { price_check: 'low', price_expected: 250 });
  const again = fakeDb();
  assert.deepEqual(await checkSavedOrder(again, saved({ price_check: 'low', price_expected: '250.00' })), { verdict: 'low', expected: 250, reason: null, saved: true });
  assert.equal(again.wrote.length, 0);
});

test('settings that cannot be read leave the order for the next sweep', async () => {
  const db = fakeDb({ configError: { message: 'timeout' } });
  assert.equal(await checkSavedOrder(db, saved()), null);
  assert.equal(db.wrote.length, 0);
});

test('a restaurant’s table bill is skipped only when it really is one', async () => {
  const bill = saved({ destination: 'Table 5 · Dine-in', total: 10 });
  assert.equal((await checkSavedOrder(fakeDb({ table: [{ id: 't' }] }), bill)).verdict, 'skip');
  assert.equal((await checkSavedOrder(fakeDb({ table: [] }), bill)).verdict, 'low');
});

// ── the endpoint and the payment step (Deno: pinned against the source) ─────

const ENDPOINT = read('supabase/functions/order-create/index.ts');
const PAY = read('supabase/functions/payments-create-order/index.ts');

test('the endpoint tells a caller nothing, and uses nothing they send but two ids', () => {
  const code = ENDPOINT.replace(/\/\/.*$/gm, '');
  assert.match(code, /if \(order\) await check\(supabase, order\);\s*return json\(OK\);/);
  assert.deepEqual([...new Set([...code.matchAll(/body\.(\w+)/g)].map((m) => m[1]))].sort(), ['observedOrderId', 'slug', 'sweep']);
  const logged = code.slice(code.indexOf(".from('order_pricing_shadow').insert("), code.indexOf('async function sweep'));
  for (const w of ['customer', 'phone', 'config', 'cost', 'coupon']) assert.equal(logged.includes(w), false, w);
});

test('the sweep needs the shared secret', () => {
  const at = ENDPOINT.indexOf('if (body.sweep === true)');
  const guard = ENDPOINT.indexOf("json({ error: 'unauthorized' }, 401)");
  assert.ok(at > 0 && guard > at && ENDPOINT.indexOf('await sweep(supabase)') > guard);
  assert.match(ENDPOINT, /if \(!a \|\| !b \|\| a\.length !== b\.length\) return false;/);
});

test('the payment step asks the check before it asks for money', () => {
  const at = PAY.indexOf('holdsPayment(check, order.total)');
  assert.ok(at > 0 && at < PAY.indexOf("from('store_payment_accounts')"), 'before the shop’s account is even read');
  assert.match(PAY, /if \(order\.status === 'new'\) \{/);
  assert.match(PAY, /code: 'price_changed'/);
});

test('checkout answers a changed price by loading today’s prices', () => {
  const form = read('src/components/form/CustomerDetailsForm.jsx');
  const at = form.indexOf("e?.code === 'price_changed'");
  assert.ok(at > 0 && form.indexOf('refreshShop({ unpaid: true })', at) > at && form.indexOf('No money was taken.', at) > at);
});

test('a customer’s own unpaid order never empties their cart', () => {
  // Every way a payment can end without money keeps the page's own counts.
  const form = read('src/components/form/CustomerDetailsForm.jsx');
  const waits = [...form.matchAll(/pendingPay\.current = \{ key: buyKey/g)].map((m) => m.index);
  assert.equal(waits.length, 2, 'closed, or never started');
  for (const at of waits) {
    const next = form.slice(at, form.indexOf('return;\n        }\n      }', at));
    assert.match(next, /refreshShop\(\{ unpaid: true \}\)/);
  }
  assert.equal([...form.matchAll(/refreshShop\(\{ unpaid: true \}\)/g)].length, 3);
  const app = read('src/App.jsx');
  assert.match(app, /unpaidHere\.current && Array\.isArray\(fresh\.products\)/);
  assert.match(app, /mergeLiveStock\(fresh\.products, fresh\.products, prev\?\.products\)/);
});

test('no answer from the database is a refused PIN, not a save', () => {
  const reviews = read('src/utils/reviewService.js');
  assert.match(reviews, /const saved = \(data\) => typeof data === 'boolean';/);
  assert.equal([...reviews.matchAll(/if \(error \|\| !saved\(data\)\) throw/g)].length, 3);
  assert.match(read('src/utils/orderService.js'), /if \(error \|\| !data\) throw new Error\(error\?\.message \|\| 'Could not save it\.'\)/);
});

// ── the owner ───────────────────────────────────────────────────────────────

test('the owner’s note: only while the order waits, in plain words', () => {
  const o = { status: 'new', price_check: 'low', total: 100, price_expected: 450 };
  assert.match(priceNote(o), /₹100, but at your shop’s prices it comes to ₹450/);
  assert.match(priceNote({ status: 'confirmed', price_check: 'unknown' }), /could not be checked/);
  for (const x of [{ ...o, status: 'dispatched' }, { ...o, status: 'cancelled' }, { ...o, awb: '1' }, { ...o, price_check: 'ok' }, { ...o, price_check: null }, { ...o, price_check: 'skip' }, null]) {
    assert.equal(priceFlagged(x), false);
    assert.equal(priceNote(x), '');
  }
});

test('an order with a note is accepted by hand, one at a time', () => {
  assert.match(read('src/components/manage/OrdersTab.jsx'), /orderStage\(o\) === 'to_ship' && !priceFlagged\(o\)\)/);
  assert.match(read('src/components/manage/HomeLatestOrders.jsx'), /stage === 'new' && !priceFlagged\(o\)/);
});
