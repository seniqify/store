// The resort and the lodge in the browser: settings, the parts of a bill, the
// work of the staff, and the rule that alcohol is never sold for home delivery.
// The money itself is worked out by the database (tests/resort-db.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../src/utils/resort.js';
import { priceOrder } from '../shared/pricing.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const T = '2026-12-30';
const L = (p, k, amt, over = {}) => ({ key: `${k}${amt}`, p, k, amt, g: 0, tax: 0, ...over });
const ROOM = L('room', 'room', 13600, { key: 'room:301', r: '301', n: 4, g: 5, tax: 647.62 });
const BF = L('food', 'bf', 960, { key: 'bf', q: 2, n: 4, g: 5, tax: 45.71 });
const THALI = L('food', 'dish', 360, { key: 'f1', t: 'Veg thali', n: 2, each: 180 });
const BEER = L('bar', 'dish', 560, { key: 'f2', t: 'Beer', n: 2, each: 280 });
const SPA = L('serv', 'spa', 1800, { key: 's1', t: 'Oil massage', d: '2026-12-31', s: 600, g: 18, tax: 274.58 });
const WASH = L('serv', 'house', 150, { key: 'a1', t: 'Laundry, one bag', g: 5, tax: 7.14 });
const stay = (over = {}) => ({ no: 1008, name: 'Asha More', st: 'in', from: '2026-12-29', to: '2027-01-02', today: T, bills: [], serv: [], asks: [], pool: 0,
  nights: ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].map((d) => ['301', d, 3400]), left: [ROOM, BF, THALI, BEER, SPA, WASH], ...over });

test('the boxes to tick: room, restaurant, services, bar, each with its money', () => {
  const parts = R.billParts(stay());
  assert.deepEqual(parts.map((p) => [p.id, p.name, p.sum]), [['room', 'Room bill', 13600], ['food', 'Restaurant bill', 1320], ['serv', 'Services bill', 1950], ['bar', 'Bar bill', 560]]);
  assert.equal(parts[0].sub, '4 nights'); assert.equal(parts[1].sub, 'Breakfast, Veg thali');
  // A part that is on a bill already says on which one.
  const one = { no: 1, parts: ['room', 'food', 'serv'], lines: [ROOM, BF, THALI, SPA, WASH], due: 0 };
  assert.deepEqual(R.billParts(stay({ bills: [one], left: [BEER] })).map((p) => [p.id, p.sum, p.on]), [['room', 0, [1]], ['food', 0, [1]], ['serv', 0, [1]], ['bar', 560, []]]);
  // A lodge has no restaurant and no bar.
  assert.deepEqual(R.billParts(stay({ left: [ROOM, WASH] }), { kind: 'lodge' }).map((p) => p.id), ['room', 'serv']);
  assert.equal(R.partNames({ parts: ['bar', 'room'] }), 'Room, Bar');
});

test('a bill is read group by group, the same dish once, its GST rate by rate', () => {
  const again = { ...THALI, key: 'f9', amt: 180, n: 1 }; const gst = L('food', 'gst', 27, { key: 'g', g: 5 });
  const g = R.billGroups([BEER, gst, THALI, SPA, again, ROOM, WASH, BF]);
  assert.deepEqual(g.map((x) => [x.name, x.sum]), [['Room', 13600], ['Restaurant', 1527], ['Bar', 560], ['Spa', 1800], ['House services', 150]]);
  assert.deepEqual(g[1].lines.map(R.billLine), ['Veg thali x 3', 'Breakfast for 2, 4 days', 'GST 5%']);
  assert.equal(R.billLine({ ...THALI, off: true, n: -1 }), 'Taken back: Veg thali');
  assert.equal(R.billLine({ ...THALI, table: 'T1' }), 'Veg thali x 2, table T1');
  assert.deepEqual(R.billTax([ROOM, BF, SPA, BEER]).map((x) => [x.g, x.tax, x.half]), [[5, 693.33, 346.67], [18, 274.58, 137.29]]);
});

test('leaving early: only the nights they slept here, until the room is on a bill', () => {
  const cut = R.cutLeft(stay(), T);
  assert.deepEqual([cut.n, cut.to], [1, T]);
  assert.deepEqual(cut.lines.map((l) => [l.k, l.amt]).slice(0, 2), [['room', 3400], ['bf', 240]]);
  assert.equal(R.cutLeft(stay({ bills: [{ no: 1, parts: ['room'], lines: [ROOM], due: 0 }] }), T), null);
  assert.equal(R.cutLeft(stay(), '2027-01-02'), null, 'they leave as booked');
});

test('what is on a bill cannot be cancelled with one tap, by the guest or the desk', () => {
  const serv = [{ id: '1', k: 'spa', t: 'Oil massage', n: 1, d: '2026-12-31', s: 600, st: 'ok', who: 'Anita' }, { id: '2', k: 'act', t: 'Boat ride', n: 2, d: '2026-12-31', s: 960, st: 'ok' }, { id: '3', k: 'spa', t: 'Steam bath', n: 1, d: T, s: 700, st: 'no', why: 'Rain' }, { id: '4', k: 'spa', t: 'Foot massage', n: 1, d: T, s: 800, st: 'no', why: 'You cancelled it' }];
  const asks = [{ k: 1, t: 'Laundry, one bag', at: `${T}T10:00:00Z`, amt: 150 }, { k: 2, t: 'Fresh towels', at: `${T}T10:00:00Z`, who: 'Sunita', go: true }];
  const b = stay({ serv, asks, bills: [{ no: 1, parts: ['serv'], lines: [SPA, WASH], due: 0 }] });
  assert.deepEqual(R.stillBooked(b).map((s) => [s.id, s.bill]), [['1', 1], ['2', null]]);
  const l = Object.fromEntries(R.myList(b).map((x) => [x.key, x]));
  assert.equal(l.s1.off, null, 'on bill 1'); assert.deepEqual(l.s2.off, ['unbook', { id: '2' }]); assert.equal(l.s2.t, 'Boat ride, 2 people');
  assert.equal(l.a1.off, null, 'on bill 1'); assert.equal(l.a2.off, null, 'somebody is on the way'); assert.equal(l.a2.word, 'Sunita is coming');
  assert.deepEqual([l.s3.word, l.s3.sub.endsWith('. Rain')], ['Cancelled', true]); assert.equal(l.s4, undefined, 'what they cancelled themselves is gone');
  assert.match(l.s1.sub, /^Tomorrow, 10:00 am, with Anita$/);
});

test('settings: a wrong or empty list is said in words, and saved clean', () => {
  const ok = { kind: 'resort', house: [{ id: 'a', t: 'Towels', price: 0 }], spa: { on: true, items: [{ id: 'o', t: 'Oil', price: 100 }] }, act: { on: true, items: [{ id: 'b', t: 'Boat', times: [960] }] } };
  assert.equal(R.serviceProblem(ok), '');
  assert.match(R.serviceProblem({ ...ok, spa: { on: true, items: [] } }), /first treatment/);
  assert.match(R.serviceProblem({ ...ok, spa: { on: true, items: [{ id: 'o', t: 'Oil', price: '' }] } }), /price of Oil/);
  assert.match(R.serviceProblem({ ...ok, act: { on: true, items: [{ id: 'b', t: 'Boat', times: [] }] } }), /When does Boat/);
  assert.equal(R.serviceProblem({ ...ok, kind: 'lodge', spa: { on: true, items: [] } }), '', 'a lodge has no spa to fix');
  assert.deepEqual(R.cleanServices({ act: { on: true, items: [{ id: 'b', t: ' Boat ', price: '₹1,200', seats: '0', times: [960, 480] }] } }).act.items[0], { id: 'b', t: 'Boat', price: 1200, seats: 1, times: [480, 960] });
});

test('housekeeping: guests who ask come first, a person sees only their own and what nobody has', () => {
  const house = { rooms: [{ room: '205', at: '1' }, { room: '104', at: '2', next: { name: 'Suresh', from: T, eta: '4 pm' } }], asks: [{ b: 'x', k: 1, room: '301', t: 'Towels', at: '3' }, { b: 'x', k: 2, room: '301', t: 'Laundry', at: '4', who: 'Ramesh', amt: 150 }], jobs: [{ id: 'j', room: '106', t: 'Room cleaned', at: '0', done: '5', who: 'Sunita' }] };
  const all = R.houseBoard(house, T);
  assert.deepEqual([all.todo.map((c) => c.room), all.doing.map((c) => c.who), all.done.length], [['301', '104', '205'], ['Ramesh'], 1]);
  assert.equal(R.houseBoard(house, T, 'Sunita').doing.length, 0);
  const w = R.workFor({ who: { role: 'house', name: 'Sunita' }, house }); assert.equal(w.waiting, true); assert.equal(w.all.length, 3);
  assert.deepEqual(R.roleTabs('spa', { spa: {}, act: {} }), ['spa']); assert.ok(!R.roleTabs('desk', null).includes('spa'), 'a lodge');
});

test('the words: what the room page has, one bill on WhatsApp', () => {
  const more = R.serviceRules({ stay: { spa: { on: true, items: [{ id: 'o', t: 'Oil', price: 1 }] } } });
  assert.equal(R.roomPageWords(more, { products: [{ name: 'Tea' }] }), 'food, spa, housekeeping and your bill');
  assert.equal(R.roomPageWords(R.serviceRules({ stay: { kind: 'lodge' } }), { products: [{ name: 'Tea' }] }), 'housekeeping and your bill');
  const t = R.billText(stay(), { no: 2, parts: ['bar'], total: 560, due: 560 }, { hotel: 'Test Resort', link: 'https://x/stay/1' });
  assert.match(t, /Bill 2 of your stay at Test Resort \(bar\): ₹560, ₹560 to pay\.\nhttps:\/\/x\/stay\/1\?bill=2$/);
});

test('alcohol is never sold for delivery or takeaway, on the page or by the server', () => {
  const products = [{ id: 'tea', name: 'Tea', price: 20 }, { id: 'beer', name: 'Beer', price: 280, bar: true }];
  const no = priceOrder({ products }, { lines: [{ productId: 'beer', qty: 1 }] });
  assert.deepEqual([no.ok, no.reason, no.productId], [false, 'product_unavailable', 'beer']);
  assert.match(read('src/templates/HotelTemplate.jsx'), /!p\.bar/);
  assert.match(read('src/pages/Home.jsx'), /dineIn \? allProducts :/);
});
