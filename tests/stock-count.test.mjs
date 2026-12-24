// Stock for each size or colour (src/utils/stockCount.js), the cart that follows
// the shop (cartRestore.syncCart), and Manage saving without undoing sales.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { countOf, countsOptions, finishedOptions, isSoldOut, lineLimit, lowStockText, mergeLiveStock, openOption, optionSoldOut, sumOptions, unitsLeft } from '../src/utils/stockCount.js';
import { restoreCartLines, syncCart, syncNote } from '../src/utils/cartRestore.js';
import { buildCartItem } from '../src/utils/variants.js';
import { suggestProducts } from '../src/utils/trackingExtras.js';
import { buildOverviewExtras } from '../src/utils/overviewStats.js';
import { isOfferLive } from '../shared/offers.mjs';
import * as browserOffers from '../src/utils/offers.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
const shoe = (a = 0, b = 3, c = 5, over = {}) => ({
  id: 'shoe', name: 'Chappal', price: 400, stock: a + b + c,
  variants: { label: 'Size', options: [{ name: '8', price: 400, stock: a }, { name: '9', price: 450, stock: b }, { name: '10', price: 450, stock: c }] }, ...over,
});
const tea = (stock, over = {}) => ({ id: 'tea', name: 'Tea', price: 200, ...(stock == null ? {} : { stock }), ...over });
const add = (p, size, qty, extras = []) => ({ ...buildCartItem(p, size, extras), qty });

test('blank is "not counted", 0 is "sold out"', () => {
  assert.deepEqual(['', null, undefined, 'x', 0, '0', '4', 2.9, -3].map(countOf), [null, null, null, null, 0, 0, 4, 2, 0]);
  assert.equal(unitsLeft(tea()), null);
  assert.equal(isSoldOut(tea()), false);
  assert.equal(isSoldOut(tea(0)), true);
  assert.equal(isSoldOut(tea(5, { inStock: false })), true);
});

test('a finished size is sold out while the others are not', () => {
  assert.equal(countsOptions(shoe()), true);
  assert.equal(optionSoldOut(shoe(), '8'), true);
  assert.equal(unitsLeft(shoe(), '9'), 3);
  assert.equal(isSoldOut(shoe()), false);
  assert.deepEqual(finishedOptions(shoe()), ['8']);
  assert.equal(sumOptions(shoe().variants.options), 8);
  assert.equal(lowStockText(shoe(), '9'), 'Size 9: only 3 left');
  assert.equal(lowStockText(tea(2)), 'Only 2 left');
  assert.equal(lowStockText(tea(50)), '');
});

test('one count for all sizes works as it did', () => {
  const p = shoe(); p.variants.options.forEach((o) => { delete o.stock; }); p.stock = 2;
  assert.equal(countsOptions(p), false);
  assert.equal(unitsLeft(p, '8'), 2);
  assert.deepEqual(finishedOptions(p), []);
  assert.equal(openOption(p), '8');
  assert.equal(openOption(p, '10'), '10');
});

test('the size shown first is one that can be bought', () => {
  assert.equal(openOption(shoe()), '9');
  assert.equal(openOption(shoe(), '8'), '9');
  assert.equal(openOption(shoe(), '10'), '10');
  assert.equal(openOption(shoe(0, 0, 0)), '8', 'all finished: the first, shown as sold out');
  assert.equal(openOption(tea()), null);
});

test('a cart line cannot ask for more than is left, counting its other lines', () => {
  const p = { ...shoe(), variantExtras: [{ label: 'Colour', options: [{ name: 'Red' }, { name: 'Tan' }] }] };
  const red = add(p, '9', 2, ['Red']);
  const tan = add(p, '9', 1, ['Tan']);
  assert.equal(lineLimit([p], [red], tan), 1, 'three pairs of size 9: two are in red');
  assert.equal(lineLimit([p], [red], add(p, '10', 1, ['Red'])), 5, 'size 10 has its own count');
  assert.equal(lineLimit([tea()], [], { ...tea(), qty: 1 }), null);
  assert.equal(lineLimit([tea(4)], [], { ...tea(4), qty: 1 }), 4);
});

test('the cart takes today’s price and never more than is left', () => {
  const was = shoe(2, 3, 5);
  const cart = [add(was, '8', 1), add(was, '9', 3), { ...tea(9), qty: 5 }];
  const now = shoe(0, 2, 5); now.variants.options[1].price = 480;
  const r = syncCart([now, tea(9)], cart);
  assert.equal(r.changed, true);
  assert.deepEqual(r.gone, ['Chappal (8)']);
  assert.deepEqual(r.fewer, ['Chappal (9): only 2 left']);
  assert.deepEqual(r.cart.map((l) => [l.id, l.qty, l.price]), [['shoe::9', 2, 480], ['tea', 5, 200]]);
  assert.equal(syncNote(r), 'No longer available: Chappal (8)');
  assert.equal(syncNote({ price: true }), 'The shop changed a price. Your total is up to date.');
});

test('a cart that is already right is left alone, and an unread shop empties nothing', () => {
  const p = shoe(2, 3, 5);
  const cart = [add(p, '9', 1)];
  const same = syncCart([p], cart);
  assert.equal(same.changed, false);
  assert.equal(same.cart, cart, 'the very same array: no redraw');
  assert.equal(syncNote(same), '');
  assert.equal(syncCart([], cart).cart, cart);
  assert.equal(syncCart(null, cart).cart, cart);
});

test('a reminder link leaves out a finished size', () => {
  const r = restoreCartLines([shoe()], [{ productId: 'shoe', qty: 1, variant: '8' }, { productId: 'shoe', qty: 9, variant: '9' }]);
  assert.equal(r.missing, 1);
  assert.deepEqual(r.lines.map((l) => [l.line.id, l.qty]), [['shoe::9', 3]]);
});

test('saving in Manage keeps what was sold meanwhile', () => {
  const base = [shoe(2, 3, 5), tea(10)];
  const live = [shoe(1, 3, 4), tea(7)];                         // three sales while Manage was open
  const mine = [shoe(2, 9, 5, { name: 'Kolhapuri chappal' }), tea(10, { price: 210 })];   // a new name, 9 pairs of size 9, a new price
  const out = mergeLiveStock(mine, base, live);
  assert.deepEqual(out[0].variants.options.map((o) => o.stock), [1, 9, 4]);
  assert.equal(out[0].stock, 14, 'the total is the sum again');
  assert.equal(out[0].name, 'Kolhapuri chappal');
  assert.equal(out[1].stock, 7);
  assert.equal(out[1].price, 210);
  assert.equal(mergeLiveStock([tea(12)], base, live)[0].stock, 12, 'a number the owner typed is kept');
  assert.equal(mergeLiveStock([tea()], base, live)[0].stock, undefined, 'tracking turned off stays off');
  assert.equal(mergeLiveStock([{ id: 'new', name: 'New', stock: 4 }], base, live)[0].stock, 4);
  assert.deepEqual(mergeLiveStock(null, base, live), []);
});

test('new prices with the page’s own counts (an order waiting to be paid)', () => {
  const page = [shoe(0, 3, 5), tea(1)];
  const fresh = [shoe(0, 1, 5, { price: 420 }), tea(0, { price: 230 })];   // their own order: 2 of size 9, 1 tea
  const next = mergeLiveStock(fresh, fresh, page);
  assert.deepEqual([next[0].price, next[0].stock, next[0].variants.options[1].stock], [420, 8, 3]);
  assert.deepEqual([next[1].price, next[1].stock], [230, 1]);
});

test('Manage reads the live counts before it saves', () => {
  const s = read('src/pages/ManageStore.jsx');
  const at = s.indexOf('const live = await readLiveStock(uploadedProducts);');
  assert.ok(at > 0 && at < s.indexOf('await updateStore(businessSlug, finalConfig, storePin, { privateKnown: priv.current !== null });'));
  assert.match(s, /products: live \? mergeLiveStock\(uploadedProducts, stockBase\.current, live\) : uploadedProducts/, 'a read that fails never stops the save');
});

test('the other screens know a finished size too', () => {
  const list = [tea(0), shoe(0, 0, 0), { ...shoe(), id: 'open' }];
  assert.deepEqual(suggestProducts({ products: list, offers: [] }, []).map((s) => s.id ?? s.product?.id), ['open']);
  assert.match(read('api/ai-chat.js'), /optionSoldOut\(p, v\.name\) \? ' \(sold out\)' : ''/);
  assert.match(read('api/_seo.js'), /isSoldOut\(p\) \?/);
  const home = buildOverviewExtras({ products: list });
  assert.equal(home.outOfStockCount, 3);
  assert.deepEqual(home.outOfStockNames, ['Tea', 'Chappal', 'Chappal (Size 8)']);
});

test('the search box opens a product with sizes instead of adding it', () => {
  const s = read('src/components/store/StoreSearchBar.jsx');
  assert.match(s, /onClick=\{\(\) => onJump\(p\.id\)\}/);
  assert.match(s, /hasAnyOptions\(p\)/);
});

test('a sale is judged by the shop’s clock on the server', () => {
  const night = new Date('2026-12-24T19:00:00Z');            // 00:30 on the 25th in India
  const range = { active: true, schedule: { type: 'range', start: '2026-12-25', end: '2026-12-25' } };
  assert.equal(isOfferLive(range, night, 330), true);
  assert.equal(isOfferLive(range, night, 0), false);
  assert.equal(isOfferLive({ schedule: { type: 'weekend' } }, new Date('2026-12-25T19:00:00Z'), 330), true, 'Saturday has begun in India');
  assert.equal(isOfferLive({ schedule: { type: 'happyHours', from: '22:00', to: '02:00' } }, night, 330), true);
  assert.equal(browserOffers.isOfferLive, isOfferLive, 'one rule for both sides');
});
