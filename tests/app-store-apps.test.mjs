// The App store's widgets and connectors: their settings, what a shop's page shows,
// the forms in Manage, what Google hears, and orders sent to a sheet or another tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { APPS, ARTS, FESTIVALS, SIZE_TABLES, appsFor, appsOf, arrivalDay, cleanApp, dayWords, firstQuestions, indiaDay, isWidget, nextFestivals, pinState, readyApp, sizesFor, youtube } from '../src/apps/apps.mjs';
import { couponsNow, needs, readId, shopPhotos, startOf, stateOf, tryOf, tryPath } from '../src/apps/start.mjs';
import { shopSort, SORTS } from '../src/utils/shopSort.js';
import { COLUMNS, SHEET_SCRIPT, indiaTime, orderJson, orderLine, payText, sendOrder, urlOk } from '../shared/orders-out.mjs';
import { paidOf, settle } from '../shared/app-store-settle.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const NOW = new Date('2027-01-05T08:00:00Z');   // a Tuesday, 1:30 in the afternoon in India
const SHOP = { slug: 's', businessName: 'Test Shop', businessType: 'product', pincode: '411001', whatsappNumber: '910000000000',
  categories: [{ id: 'all', label: 'All' }, { id: 'men', label: 'Men' }, { id: 'women', label: 'Women' }],
  coupons: [{ code: 'NEW10', type: 'percent', value: 10, active: true }, { code: 'OLD', type: 'percent', value: 5, active: true, expiresAt: '2020-01-01' }],
  products: [{ id: 1, name: 'A', price: 10, image: 'https://x.test/a.jpg', category: 'men' }, { id: 2, name: 'B', price: 20, image: '/b.jpg', category: 'women' }] };
const HOTEL = { businessName: 'Test Stay', businessType: 'restaurant', stay: { on: true, types: [{ id: 'a', name: 'Room', price: 1000, base: 2, rooms: ['101'], photos: ['https://x.test/r1.jpg', 'https://x.test/r2.jpg'] }] } };
const on = (id, set = {}, c = SHOP, now = NOW) => appsOf({ ...c, apps: { [id]: { on: true, ...set } } }, { now })[id];

test('only what is on, bought for this kind of shop and complete is shown', () => {
  for (const c of [null, undefined, {}, { apps: null }, { apps: [] }, { apps: 'x' }, { ...SHOP, apps: { nothing: { on: true }, __proto__: { on: true }, constructor: { on: true } } }]) assert.deepEqual(appsOf(c, { now: NOW }), {});
  for (const v of [false, 'true', 1, null]) assert.deepEqual(appsOf({ ...SHOP, apps: { saved: { on: v } } }, { now: NOW }), {}, String(v));
  assert.deepEqual(appsOf({ ...SHOP, apps: { saved: null, sizes: 'x', videos: { on: true, list: 5 } } }, { now: NOW }), {});
  assert.deepEqual(on('saved'), {}); assert.equal(on('saved', {}, HOTEL), undefined, 'a heart is for products'); assert.equal(on('day-plan', startOf('day-plan', SHOP)), undefined);
  assert.equal(on('day-plan', startOf('day-plan', HOTEL), HOTEL).list.length, 7);
  assert.deepEqual(Object.keys(appsOf({ ...SHOP, apps: { saved: { on: false } } }, { tried: { id: 'story', set: { text: 'We began with one small shop.' } }, now: NOW })), ['story'], 'the one being tried on, and not what is off');
  for (const sort of SORTS) assert.ok(appsFor({ service: { businessType: 'service', booking: { mode: 'shop' } }, 'service-plain': { businessType: 'service' }, hotel: HOTEL, restaurant: { businessType: 'restaurant' }, product: SHOP }[sort], 'widget').length >= 3, `${sort} has widgets`);
  assert.equal(shopSort(HOTEL), 'hotel'); assert.ok(isWidget('saved') && !isWidget('clarity') && !isWidget('nothing'));
});

test('what is already in every plan is not sold again', () => {
  const words = Object.values(APPS).map((a) => `${a.name} ${a.line}`).join(' | ');
  assert.doesNotMatch(words, /whatsapp button|install|cart reminder|meta pixel|bought this week|only \d+ left|open now|reviews?\b/i);
  for (const a of Object.values(APPS)) { assert.ok(a.name && a.line && a.about.length > 40 && a.gives.length > 1, a.id); assert.doesNotMatch(`${a.about} ${a.gives.join(' ')}`, /\bfree\b(?! delivery)/i, a.id); }
});

test('coupon widgets show only a coupon that works today', () => {
  assert.equal(on('offer-card', { title: 'Hello', code: 'new10' }).coupon.code, 'NEW10'); assert.equal(on('offer-card', { title: 'Hello', code: '' }).coupon, null, 'a card without a coupon is fine');
  for (const code of ['OLD', 'NOPE']) assert.equal(on('offer-card', { title: 'Hello', code }), undefined, `${code}: no promise that does not work`);
  assert.equal(on('offer-card', { title: ' ', code: 'NEW10' }), undefined); assert.equal(on('offer-card', { title: 'x', wait: 9999, again: 'a' }).wait, 60);
  assert.deepEqual(on('scratch', { codes: ['OLD', 'NEW10', 'new10'] }).coupons.map((c) => c.code), ['NEW10']); assert.equal(on('scratch', { codes: ['OLD'] }), undefined);
  assert.deepEqual(couponsNow(SHOP, NOW).map((c) => c.code), ['NEW10']);
});

test('the day a parcel reaches: India’s clock, holidays, near and far', () => {
  const s = { pin: '411001', city: 1, state: 3, rest: 6, cut: 16, off: [0] };
  assert.deepEqual(arrivalDay(s, '411045', NOW), { day: '2027-01-06', zone: 'city' }); assert.deepEqual(arrivalDay(s, '400001', NOW), { day: '2027-01-08', zone: 'state' });
  assert.deepEqual(arrivalDay(s, '560001', NOW), { day: '2027-01-12', zone: 'rest' }, 'Sunday the 10th is not counted');
  assert.equal(arrivalDay(s, '411045', new Date('2027-01-05T10:31:00Z')).day, '2027-01-07', 'after 4 in the afternoon it leaves the next day');
  assert.equal(arrivalDay(s, '411045', new Date('2027-01-09T12:00:00Z')).day, '2027-01-12', 'Saturday evening leaves on Monday');
  assert.equal(arrivalDay(s, '411045', new Date('2027-01-05T19:00:00Z')).day, '2027-01-07', 'past midnight in India it is already Wednesday');
  for (const bad of ['', '12', '000000', '411 0', null, '999999']) assert.equal(arrivalDay(s, bad, NOW), null, String(bad));
  assert.deepEqual(['403001', '248001', '834001', '110001', '500001', '682001'].map(pinState), ['GA', 'UK', 'JH', 'DL', 'TS', 'KL']);
  assert.equal(on('arrival', { pin: '12' }), undefined); assert.deepEqual(on('arrival', { pin: '411001', off: [0, 0, 9, 'x', 1, 2, 3, 4, 5, 6] }).off.length, 6, 'never closed on all seven days');
  assert.match(dayWords('2027-01-06'), /Wednesday/);
});

test('a festival shows only on its days, and the list is in order and complete', () => {
  const set = { art: 'kites', say: 'Hello', from: '2027-01-05', to: '2027-01-06' };
  assert.deepEqual(on('festive', set), { art: 'kites', say: 'Hello' });
  assert.equal(on('festive', set, SHOP, new Date('2027-01-04T18:00:00Z')), undefined); assert.ok(on('festive', set, SHOP, new Date('2027-01-04T18:30:00Z')), 'from midnight in India'); assert.equal(on('festive', set, SHOP, new Date('2027-01-06T18:30:00Z')), undefined);
  for (const bad of [{ art: 'x' }, { from: '5 Jan' }, { to: '2027-13-40' }]) assert.equal(on('festive', { ...set, ...bad }), undefined);
  assert.deepEqual([readyApp('festive', { ...set, from: '2027-10-18', to: '2027-10-31' }), readyApp('festive', { ...set, from: '2027-10-31', to: '2027-10-18' })], [true, false]);
  const arts = ARTS.map((a) => a[0]); for (const [name, from, to, art, say] of FESTIVALS) { assert.ok(arts.includes(art), name); assert.ok(say && from <= to, name); if (from) assert.ok(readyApp('festive', { art, say, from, to }), name); }
  assert.equal(nextFestivals('2027-01-05')[0][0], 'Makar Sankranti'); assert.equal(nextFestivals('2028-05-01')[0][1], '', 'when the list is over, the one without a date is left');
  assert.equal(indiaDay(new Date('2027-01-04T18:30:00Z')), '2027-01-05');
});

test('a video is known from any YouTube link, and from nothing else', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [`https://www.youtube.com/watch?v=${id}`, `https://youtu.be/${id}?si=abc`, `youtube.com/watch?list=1&v=${id}&t=3`, `https://m.youtube.com/live/${id}`, id]) assert.deepEqual(youtube(u), { id, tall: false }, u);
  assert.deepEqual(youtube(`https://youtube.com/shorts/${id}`), { id, tall: true });
  for (const u of ['', 'https://vimeo.com/1', `https://evil.test/watch?v=${id}`, `https://youtube.com.evil.test/watch?v=${id}`, 'https://youtu.be/short', `javascript:alert(1)//youtu.be/${id}`]) assert.equal(youtube(u), null, u);
  assert.equal(on('videos', { list: [{ u: 'x' }] }), undefined);
});

test('photos are on https or our own, and words are cut to what fits', () => {
  const pair = (a) => on('before-after', { list: [{ a, b: 'https://x.test/b.jpg' }] }, { businessType: 'service' });
  assert.ok(pair('https://x.test/a.jpg') && pair('/a.jpg')); for (const a of ['http://x.test/a.jpg', 'javascript:alert(1)', '//x.test/a.jpg', 'https://x.test/a"onerror=1', '', null, 5]) assert.equal(pair(a), undefined, String(a));
  const s = on('story', { title: 'x'.repeat(200), text: `One.\n\n\n\nTwo ${'y'.repeat(2000)}`, since: '12', sign: '  Asha  ' }); assert.equal(s.title.length, 60); assert.equal(s.text.length, 900); assert.match(s.text, /^One\.\n\nTwo/); assert.deepEqual([s.since, s.sign, s.photo], ['', 'Asha', '']);
  assert.deepEqual(on('questions', { list: [{ q: 'Only asked', a: '' }, { q: 'Q', a: 'A' }] }).list, [{ q: 'Q', a: 'A' }]);
  const t = on('sizes', { tables: [{ title: 'T', head: ['Size', 'cm'], rows: [['M', 38, 'more'], ['', '']], cats: ['men'] }, { title: '', head: ['a', 'b'], rows: [['1', '2']] }] }).tables; assert.deepEqual(t, [{ title: 'T', note: '', cats: ['men'], head: ['Size', 'cm'], rows: [['M', '38']] }]);
  assert.deepEqual([sizesFor({ tables: t }, { category: 'men' }).length, sizesFor({ tables: t }, { category: 'women' }).length, sizesFor(null, {}).length], [1, 0, 0]);
});

test('the numbers of Google and Microsoft are taken out of whatever is pasted, and checked', () => {
  const ok = { 'google-analytics': ['<script async src="https://www.googletagmanager.com/gtag/js?id=G-AB12CD34EF"></script>', 'id', 'G-AB12CD34EF'], 'google-ads': ["gtag('event', 'conversion', {'send_to': 'AW-123456789/AbC-D_efG-h12_34-567',", 'id', 'AW-123456789'],
    clarity: ['(window, document, "clarity", "script", "abcd1234ef");', 'id', 'abcd1234ef'], 'google-search': ['<meta name="google-site-verification" content="AbCdEf0123456789_-AbCdEf0123456789" />', 'token', 'AbCdEf0123456789_-AbCdEf0123456789'] };
  for (const [id, [pasted, key, want]] of Object.entries(ok)) { const set = { [key]: readId(id, pasted) }; assert.equal(cleanApp(id, set)?.[key], want, id); assert.equal(cleanApp(id, { [key]: '"><script>' }), null); assert.equal(cleanApp(id, { [key]: '' }), null); }
  assert.equal(cleanApp('google-ads', { id: readId('google-ads', ok['google-ads'][0]) }).label, 'AbC-D_efG-h12_34-567'); assert.equal(cleanApp('google-ads', { id: 'AW-123456789' }), null, 'without its label no order can be told');
  assert.equal(readId('google-analytics', ' g-ab12cd34ef '), 'G-AB12CD34EF');
});

test('the forms start from the shop’s own settings, and everything can be tried or says what is needed', () => {
  for (const a of Object.values(APPS).filter((x) => x.kind === 'widget')) {
    const c = a.fits.includes('product') ? SHOP : a.fits.includes('hotel') ? HOTEL : { ...SHOP, businessType: 'service' };
    const set = startOf(a.id, c, NOW); const tried = tryOf(a.id, set, c, NOW);
    if (a.id === 'videos') { assert.equal(tried, null); assert.match(needs('videos'), /YouTube/); } else assert.ok(tried && appsOf(c, { tried: { id: a.id, set: tried }, now: NOW })[a.id], `${a.id} can be tried at once`);
  }
  assert.equal(tryOf('scratch', startOf('scratch', { ...SHOP, coupons: [] }, NOW), { ...SHOP, coupons: [] }, NOW), null); assert.match(needs('scratch'), /coupon/i); assert.ok(needs('sizes'));
  assert.equal(startOf('offer-card', SHOP, NOW).code, 'NEW10'); assert.equal(startOf('arrival', SHOP, NOW).pin, '411001'); assert.equal(startOf('festive', SHOP, NOW).art, 'kites');
  assert.equal(tryOf('festive', { art: 'diyas', say: '', from: '2027-10-18', to: '2027-10-31' }, SHOP, NOW).from, '2027-01-05', 'Diwali can be seen in January');
  const t = startOf('sizes', { ...SHOP, category: 'Footwear' }, NOW).tables; assert.deepEqual(t.map((x) => [x.title, x.cats]), [['Men’s shoes', ['men']], ['Women’s shoes', ['women']]]); assert.ok(SIZE_TABLES.every((x) => x.rows.every((r) => r.length === x.head.length)));
  assert.deepEqual(shopPhotos(SHOP), ['https://x.test/a.jpg', '/b.jpg']); assert.deepEqual(shopPhotos(HOTEL), ['https://x.test/r1.jpg', 'https://x.test/r2.jpg']);
  assert.equal(tryPath('sizes', 's', SHOP, { tables: [{ cats: ['women'] }] }), '/s/p/2?tryapp=sizes'); assert.equal(tryPath('saved', 's', SHOP, {}), '/s?tryapp=saved'); assert.equal(tryPath('arrival', 's', { products: [] }, {}), '/s?tryapp=arrival');
});

test('the first answers say what the shop really does', () => {
  const say = (c) => firstQuestions(c).map((x) => x.a).join(' | ');
  assert.match(say({}), /Delivery is free.*Cash when it reaches you/); assert.match(say({ cart: { shippingCharge: 40, freeShippingAbove: 1499 } }), /Delivery is ₹40\. On orders above ₹1,499 it is free/);
  const pick = say({ delivery: { mode: 'pickup' }, address: 'Main road' }); assert.match(pick, /pick it up from the shop: Main road/); assert.doesNotMatch(pick, /Cash when/); assert.doesNotMatch(say({}), /WhatsApp/); assert.match(say(SHOP), /WhatsApp/);
});

test('how a bought thing is doing is said in words', () => {
  const st = (id, set) => stateOf(id, { on: true, ...set }, SHOP, NOW).key; const f = { art: 'diyas', say: 'x' };
  assert.equal(stateOf('saved', undefined, SHOP, NOW).key, 'off'); assert.deepEqual([st('saved'), st('festive', { ...f, from: '2027-10-18', to: '2027-10-31' }), st('festive', { ...f, from: '2026-10-18', to: '2026-10-31' }), st('scratch', { codes: ['OLD'] }), st('videos', { list: [] })], ['on', 'later', 'over', 'fix', 'fix']);
  assert.match(stateOf('scratch', { on: true, codes: ['OLD'] }, SHOP, NOW).text, /coupon has ended/);
});

test('Google hears the order’s value and never who ordered', () => {
  const src = read('src/apps/tags.js'); const fn = vm.runInNewContext(`${src.slice(src.indexOf('const NAMES'), src.indexOf('let running')).replace('export function', 'function')}; googleEvents`);
  const plain = (x) => JSON.parse(JSON.stringify(x)); const ga = { id: 'G-AB12CD34EF' }, ads = { id: 'AW-123456789', label: 'abc_DEF1' };
  const e = plain(fn([ga, ads], 'Purchase', { value: 500, currency: 'INR', content_ids: [7], content_name: 'A', phone: '9', name: 'B' }, 'ord1'));
  assert.deepEqual(e.map((x) => [x[0], x[1].send_to, x[1].value, x[1].transaction_id]), [['purchase', 'G-AB12CD34EF', 500, 'ord1'], ['conversion', 'AW-123456789/abc_DEF1', 500, 'ord1']]); assert.doesNotMatch(JSON.stringify(e), /phone|"name"/);
  assert.deepEqual(plain(fn([null, ads], 'AddToCart', { value: 5 })), [], 'Google Ads hears only orders'); assert.deepEqual(plain(fn([ga, null], 'Something', {})), []);
  assert.match(read('src/apps/useApps.js'), /parts && !tryingOn && !demo \? parts\.startTags/, 'never while trying on, never for a sample shop');
  for (const f of ['src/components/cart/CheckoutSheet.jsx', 'src/components/booking/parts.jsx', 'src/components/stay/GuestParts.jsx']) assert.match(read(f), /data-clarity-mask="true"/, `${f}: not recorded`);
});

/* ── orders out ─────────────────────────────────────────────────────────── */
const SHEET = `https://script.google.com/macros/s/${'A1b2'.repeat(8)}/exec`; const ZAP = 'https://hooks.zapier.com/hooks/catch/123/abc/';
const ORDER = { id: '1e234567-aaaa-4bbb-8ccc-000000000000', at: '2027-01-05T18:40:00Z', name: '=HYPERLINK("http://x")', phone: '+91 90000 00000', address: '12  Main\nroad', pincode: '411001', items: [{ name: 'Shoe', size: '8', color: 'Red', qty: 2, price: 250 }, { name: 'Lace' }], count: 3, total: 520, paid: false, advance: 100, notes: '' };
const res = (status, { to = null, text = '' } = {}) => ({ status, headers: { get: (h) => (h === 'location' ? to : null) }, text: async () => text });

test('orders go only to the tools we know', () => {
  assert.ok(urlOk('orders-sheet', SHEET) && urlOk('orders-zapier', ZAP) && urlOk('orders-zapier', 'https://hook.eu2.make.com/abcdefgh12345') && urlOk('orders-zapier', 'https://connect.pabbly.com/workflow/sendwebhookdata/abc'));
  for (const [id, u] of [['orders-sheet', ZAP], ['orders-zapier', SHEET], ['orders-sheet', `${SHEET}?x=1`], ['orders-zapier', 'http://hooks.zapier.com/hooks/catch/1/2/'], ['orders-zapier', 'https://hooks.zapier.com.evil.test/a/b/c/d'], ['orders-zapier', 'https://hooks.zapier.com@127.0.0.1/abcdef'], ['orders-zapier', 'https://127.0.0.1/abcdef'], ['saved', ZAP], ['orders-zapier', null]]) assert.equal(urlOk(id, u), false, `${id} ${u}`);
});

test('an order as a line of the sheet: India’s time, and a customer’s words are never a formula', () => {
  const l = orderLine({ order: ORDER, shop: 'S' }); assert.equal(l.id, '#1E234567'); assert.equal(l.columns, COLUMNS); assert.equal(l.row.length, COLUMNS.length);
  assert.deepEqual(l.row, ['#1E234567', '2027-01-06 00:10', '\'=HYPERLINK("http://x")', '\'+91 90000 00000', '12 Main road', '411001', 'Shoe - 8, Red x 2; Lace x 1', 3, 520, 'Advance 100 paid, rest on delivery', '']);
  assert.equal(indiaTime('2027-01-05T08:35:00Z'), '2027-01-05 14:05'); assert.deepEqual([payText({ paid: true }), payText({})], ['Paid online', 'Cash on delivery']);
  const j = orderJson({ order: ORDER, shop: 'S' }); assert.deepEqual([j.event, j.test, j.total, j.items.length, j.payment], ['order.new', false, 520, 2, 'Advance 100 paid, rest on delivery']); assert.equal(orderJson({ test: true, shop: 'S' }).customer_name, 'Test order');
});

test('sent means the tool said so: a sheet that is not open to us is a no', async () => {
  const calls = []; const via = (...answers) => async (url, o) => { calls.push([url, o]); const a = answers.shift(); if (a instanceof Error) throw a; return a; };
  const sheet = { item: 'orders-sheet', url: SHEET, order: ORDER, shop: 'S' }, zap = { item: 'orders-zapier', url: ZAP, order: ORDER, shop: 'S' }; const back = 'https://script.googleusercontent.com/macros/echo?x=1';
  assert.deepEqual(await sendOrder(sheet, via(res(302, { to: back }), res(200, { text: 'ok\n' }))), { ok: true, status: 200 });
  assert.equal(calls[0][1].redirect, 'manual'); assert.equal(calls[1][0], back); assert.equal(calls[1][1].body, undefined, 'the order is sent once');
  assert.deepEqual(await sendOrder(sheet, via(res(302, { to: 'https://accounts.google.com/signin' }))), { ok: false, status: 401 }); assert.deepEqual(await sendOrder(sheet, via(res(302, { to: back }), res(200, { text: '<html>Error</html>' }))), { ok: false, status: 200 });
  assert.deepEqual(await sendOrder(sheet, via(res(404))), { ok: false, status: 404 }); assert.deepEqual(await sendOrder(zap, via(res(200))), { ok: true, status: 200 }); assert.deepEqual(await sendOrder(zap, via(res(302, { to: 'http://127.0.0.1' }))), { ok: false, status: 302 }, 'we never follow it elsewhere');
  assert.deepEqual(await sendOrder(zap, via(new Error('slow'))), { ok: false, status: 0 });
  const n = calls.length; for (const j of [{ ...zap, url: 'https://x.test/abcdef' }, { ...zap, order: null }]) assert.deepEqual(await sendOrder(j, via(res(200))), { ok: false, status: 0 }); assert.equal(calls.length, n, 'nothing was sent');
});

test('the script for the owner’s sheet adds an order once, with the heading first', () => {
  const rows = []; let locked = 0; let frozen = 0;
  const sheet = { getLastRow: () => rows.length, appendRow: (r) => rows.push(r), setFrozenRows: (n) => { frozen = n; }, getRange: (r, c, n) => ({ getDisplayValues: () => rows.slice(r - 1, r - 1 + n).map((x) => [String(x[c - 1])]) }) };
  const box = { LockService: { getScriptLock: () => ({ waitLock: () => { locked += 1; }, releaseLock: () => { locked -= 1; } }) }, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheets: () => [sheet] }) }, ContentService: { createTextOutput: (t) => t } };
  const doPost = vm.runInNewContext(`${SHEET_SCRIPT}; doPost`, box); const post = (job) => doPost({ postData: { contents: JSON.stringify(orderLine(job)) } });
  const one = { order: ORDER, shop: 'S' }, two = { order: { ...ORDER, id: '99999999-aaaa' }, shop: 'S' };
  assert.equal(post(one), 'ok'); assert.equal(post(one), 'ok'); assert.equal(post(two), 'ok');
  assert.deepEqual(rows.map((r) => r[0]), ['Order', '#1E234567', '#99999999']); assert.equal(frozen, 1); assert.equal(locked, 0);
  assert.throws(() => doPost({ postData: { contents: 'x' } })); assert.equal(locked, 0, 'the lock is let go when something is wrong');
});

/* ── money nobody came back for ─────────────────────────────────────────── */
test('the timer gives a shop only what Razorpay says was paid', async () => {
  const o = (id, more = {}) => ({ razorpay_order_id: id, amount_paise: 69900, account: 'pocketlink', item_id: id, ...more }); const pay = (order_id, more = {}) => ({ id: `pay_${order_id}`, status: 'captured', order_id, currency: 'INR', amount: 69900, ...more });
  const said = { a: [pay('a', { status: 'failed' }), pay('a')], b: [pay('b', { status: 'authorized' })], c: [pay('c', { amount: 100 })], d: null, f: [pay('a')], g: [pay('g')] }; const got = [];
  const r = await settle([o('a'), o('b'), o('c'), o('d'), o('e'), o('f'), o('g')], { paymentsOf: async (id) => { if (id === 'e') throw new Error('no net'); return said[id]; }, record: async (...x) => { got.push(x); return x[0] !== 'g'; } });
  assert.deepEqual(r, { got: ['a'], waiting: 6 }); assert.deepEqual(got.map((x) => x[0]), ['a', 'g'], 'not recorded = asked again later'); assert.deepEqual(await settle(null, {}), { got: [], waiting: 0 }); assert.equal(paidOf(null, o('a')), null);
  const fn = read('supabase/functions/app-store-run/index.ts');
  assert.match(fn, /sameSecret\(String\(cfg\?\.secret \|\| ''\), req\.headers\.get\('x-sweep-secret'\) \|\| ''\)\) return json\(\{ error: 'unauthorized' \}, 401\)/); assert.ok(fn.indexOf("'unauthorized'") < fn.indexOf("rpc('app_store_due'"), 'the secret comes first');
  assert.doesNotMatch(fn, /console\.\w+\([^)]*(\bjobs?\b(?!Err)|\.url|\.order\b)/, 'no address and no customer in the logs');
});
