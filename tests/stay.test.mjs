// Hotel rooms: the rules both screens share (src/utils/stay.js), and that they
// say the same as the database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { base, db, one, rpc, own, setCfg, phone, day, today, read, HOTEL } from './helpers/stay-db.mjs';
import * as S from '../src/utils/stay.js';
import { isPickup, isStayBill, isTableBill, kindTabs, orderKind, paidWhere } from '../src/utils/orderKind.js';
import { collectedChannel, KIND_LABEL } from '../src/utils/paymentsLedger.js';
import { orderEconomics } from '../src/utils/hisaabMetrics.js';
import { buildStatement } from '../src/utils/salesStatement.js';
import { storeSeo } from '../api/_seo.js';

test.before(async () => { await base(); await db.exec(read('hotel-rooms-forward.sql')); });

const cfg = (stay = {}) => ({ ...HOTEL, stay: { ...HOTEL.stay, ...stay } });

test('the hotel’s day changes at 5 in the morning', () => {
  assert.equal(S.stayToday(Date.parse('2026-12-28T19:30:00Z')), '2026-12-28', '1 am in India is still last night');
  assert.equal(S.stayToday(Date.parse('2026-12-28T23:31:00Z')), '2026-12-29', 'just after 5');
  assert.equal(S.dayNear('2026-12-29', '2026-12-28'), 'Tomorrow'); assert.equal(S.dayText('2026-12-26'), 'Sat 26 Dec');
  assert.equal(S.nightsBetween('2026-12-30', '2027-01-02'), 3);
});

test('broken settings never break the page, and read the same in the database', async () => {
  const odd = [
    cfg(), cfg({ on: false }), cfg({ types: 'x' }), cfg({ types: [null, 7, { id: 'a' }, { id: 'b', name: '', price: '900', rooms: ['1', ' 1', '', null, 2, 'x'.repeat(13)], base: 9, max: 2 }] }),
    cfg({ adv: 33, gst: 7, cancel: -4, bed: 'free', bf: 0, pick: { from: '  ' }, ahead: 9999, atHotel: false, pickKey: false }),
    cfg({ special: [{ from: '2026-02-30', to: '2026-03-02', pct: 9 }, { from: '2026-03-05', to: '2026-03-02', pct: 9 }, { name: 'Holi', from: '2026-03-01', to: '2026-03-04', pct: 12.6 }] }),
    { businessType: 'product', stay: HOTEL.stay }, { businessType: 'restaurant' },
  ];
  for (const c of odd) {
    const mine = S.stayRules(c); const theirs = (await one('select public.stay_rules($1) as r', [JSON.stringify(c)])).r;
    for (const k of Object.keys(theirs)) {
      const a = k === 'types' ? mine.types.map(({ id, name, price, wknd, base: b, max, rooms }) => ({ id, name, price, wknd, base: b, max, rooms })) : mine[k];
      assert.deepEqual(a, theirs[k], `${k} of ${JSON.stringify(c.stay)?.slice(0, 80)}`);
    }
  }
});

test('every price the page shows is the price the server takes', async () => {
  const special = [{ name: 'Long weekend', from: day(5), to: day(8), pct: 25 }, { name: 'Quiet days', from: day(8), to: day(12), pct: -15 }];
  await setCfg({ stay: { special, types: HOTEL.stay.types.map((t, i) => ({ ...t, price: t.price + i * 7, wknd: i === 1 ? 0 : t.wknd })) } });
  const rules = S.stayRules((await one("select config from public.stores where slug = 'panch'")).config);
  const cases = [[['101'], 1, 2, 2], [['201', '202'], 3, 9, 5], [['305'], 6, 13, 6], [['101', '305'], 13, 20, 7], [['103'], 4, 12, 3]];
  for (const [rooms, a, z, guests] of cases) for (const extra of [{}, { bf: true, pick: true }]) {
    const d = { rooms, from: day(a), to: day(z), guests, ...extra }; const bill = S.draftBill(rules, d);
    const r = await rpc('stay_book', { p_slug: 'panch', p: { ...d, name: 'Neha Joshi', phone: phone(), pay: 'desk', total: bill.total } });
    assert.equal(r.ERROR, undefined, r.ERROR); assert.equal(r.bill.total, bill.total);
    assert.deepEqual(r.bill.lines.map((l) => [l.k, l.amt]), bill.lines.map((l) => [l.k, l.amt]));
    assert.equal(r.advDue, S.firstPart(rules, bill.total));
    await db.exec('delete from public.stay_bookings');
  }
});

test('room bookings that were switched off can be switched on again', () => {
  const off = { ...HOTEL, stay: { ...HOTEL.stay, on: false } };
  assert.equal(S.stayOn(off), false);
  assert.equal(S.staySetUp(off), true, 'the rooms are still written down, so the switch stays on the screen');
  assert.equal(S.stayOn({ ...off, stay: { ...off.stay, on: true } }), true);
  // nothing to switch before the first room is written
  assert.equal(S.staySetUp({ businessType: 'restaurant' }), false);
  assert.equal(S.staySetUp({ businessType: 'restaurant', stay: { on: false, types: [{ id: 'a', name: 'Room', price: 900, rooms: [] }] } }), false);
  assert.equal(S.staySetUp({ ...HOTEL, businessType: 'product' }), false);
  const screen = read('../src/components/manage/stay/SetupTab.jsx');
  assert.match(screen, /\{ready \? <Switch on=\{draft\.on !== false\} label="Take room bookings"/);
});

test('free rooms, the next free days, and the same answer from the board', async () => {
  await setCfg(); await db.exec('delete from public.stay_bookings');
  const add = (rooms, a, z, x = {}) => own('stay_add', { p: { name: 'Vijay Shinde', guests: 1, from: day(a), to: day(z), rooms, ...x } });
  await add(['101'], 0, 2, { in: true }); await add(['102'], 1, 4); await add(['103'], 0, 3); await add(['201', '202'], 2, 5);
  await own('stay_room', { p_room: '305', p_action: 'shut', p: { why: 'Paint', till: day(2) } });
  const shop = await rpc('stay_shop', { p_slug: 'panch' }); const board = await own('stay_board'); const mine = S.takenOf(board);
  const rooms = S.allRooms(S.stayRules(HOTEL));
  for (let a = 0; a < 6; a += 1) for (let z = a + 1; z < 7; z += 1) assert.deepEqual(S.freeRooms(shop.taken, rooms, day(a), day(z)), S.freeRooms(mine, rooms, day(a), day(z)), `${a} to ${z}`);
  assert.deepEqual(S.freeRooms(shop.taken, rooms, day(0), day(1)), ['102', '201', '202']);
  assert.equal(S.nextOpen(shop.taken, ['101', '102', '103'], today, 2), day(2));
  assert.deepEqual(rooms.map((r) => S.roomState(board, r)), ['guest', 'free', 'coming', 'free', 'free', 'shut']);
  assert.deepEqual(S.freeTonight(board, S.stayRules(HOTEL)), ['102', '201', '202']);
});

test('what needs you: asks, bills, money to give back, and people who did not come', () => {
  const b = (x) => ({ id: x.no, name: 'Neha Joshi', rooms: ['101'], from: '2026-12-26', to: '2026-12-28', nights: [], asks: [], pays: [], bill: { total: 0, paid: 0, due: 0, back: 0 }, st: 'in', ...x });
  const board = { today: '2026-12-27', rooms: [], bookings: [
    b({ no: 1, asks: [{ k: 1, t: 'Fresh towels', at: '2026-12-27T05:00:00Z', done: null }, { k: 2, t: 'Tea', done: '2026-12-27T05:00:00Z' }], news: 'x' }), b({ no: 2, leaveAt: '2026-12-27T06:00:00Z', leaveT: 'at 10 am' }),
    b({ no: 3, st: 'cancelled', bill: { back: 900 }, news: 'cancelled' }), b({ no: 4, st: 'booked' }), b({ no: 5, to: '2026-12-26' }), b({ no: 6, st: 'booked', from: '2026-12-28', to: '2026-12-29', fresh: true }), b({ no: 7 }),
  ] };
  const n = S.needsYou(board, [{ id: 9, room: '102', title: 'Room 102: check the order', at: '2026-12-27T06:00:00Z' }]);
  assert.deepEqual(n.map((x) => [x.kind, x.b?.no]), [['food', undefined], ['leave', 2], ['ask', 1], ['news', 6], ['late', 5], ['back', 3], ['noshow', 4]]);
  assert.match(n[1].sub, /leaving at 10 am/); assert.match(n[5].title, /Give back ₹900/);
});

test('room numbers are quick to write, and mistakes are named', () => {
  assert.deepEqual(S.readRooms('101-103, 201, A1-A3, 201'), ['101', '102', '103', '201', 'A1', 'A2', 'A3']);
  assert.deepEqual(S.readRooms('01 to 03\nGarden Suite'), ['01', '02', '03', 'Garden Suite']);
  assert.match(S.setupProblem([]), /first room type/); assert.match(S.setupProblem([{ name: 'AC', price: 0, rooms: ['1'] }]), /price of AC/);
  assert.match(S.setupProblem([{ name: 'AC', price: 9, rooms: ['1'] }, { name: 'B', price: 9, rooms: ['2', '1'] }]), /Room 1 is written twice/);
  assert.equal(S.setupProblem([{ name: 'AC', price: 9, rooms: ['1'] }]), '');
  assert.deepEqual(S.roomsInUse({ bookings: [{ st: 'booked', rooms: ['101', '102'] }, { st: 'out', rooms: ['109'] }] }, [{ rooms: ['101'] }]), ['102']);
});

test('the register and the messages', () => {
  const b = { no: 1042, name: 'Neha Joshi', phone: '9811111111', city: 'Pune', others: 'Amit', guests: 2, rooms: ['101', '102'], from: '2026-12-26', to: '2026-12-28', inAt: '2026-12-26T08:00:00Z', outAt: null, kyc: { t: 'Aadhaar', no: '1234' }, src: 'mmt', bill: { total: 4000, paid: 1000, due: 3000, back: 0 }, token: 'tok' };
  const rows = S.registerRows([b]); assert.equal(rows[0].length, rows[1].length); assert.equal(rows[1][8], 'Still here'); assert.equal(rows[1].at(-1), 'MakeMyTrip');
  const ctx = { hotel: 'Hotel Test', rules: S.stayRules(HOTEL), address: 'Main road' };
  const t = S.stayMessage('booked', b, ctx); assert.match(t, /rooms 101, 102, Sat 26 Dec to Mon 28 Dec \(2 nights\)/); assert.match(t, /to pay at the hotel ₹3,000/); assert.match(t, /\/stay\/tok$/);
  for (const k of ['room', 'pay', 'bill', 'cancelled']) assert.match(S.stayMessage(k, b, ctx), /^Hello Neha,/);
  assert.equal(S.stayFaq({}, S.stayRules(HOTEL)).length, 4); assert.equal(S.stayFaq({ stay: { faq: [{ q: 'A', a: 'B' }] } }, S.stayRules(HOTEL)).length, 1);
});

test('a stay in the money pages: its own kind, no packing or delivery cost, paid at the front desk', () => {
  const o = { id: 'a1', destination: 'Rooms 101, 102 · Hotel stay', status: 'delivered', paid: true, paid_via: 'seller', paid_at: '2026-12-27T05:00:00Z', payment_method: 'upi', total: 4240, created_at: '2026-12-27T05:00:00Z', customer_name: 'Guest', items: [{ name: 'Deluxe room', qty: 1, price: 4240 }] };
  assert.deepEqual(orderKind(o), { key: 'stay', group: 'stay', label: 'Rooms 101, 102, stay' });
  assert.ok(isStayBill(o) && isTableBill(o) && !isPickup(o)); assert.equal(paidWhere(o), 'at the front desk');
  for (const other of ['Room 101 · Room service', 'Table 5 · Dine-in', 'Hotel stay, MG Road', 'Room 4, near Hotel stay', '', null]) assert.ok(!isStayBill({ destination: other }), String(other));
  assert.equal(KIND_LABEL[collectedChannel(o)], 'Paid at the front desk');
  assert.equal(KIND_LABEL[collectedChannel({ ...o, paid_via: 'razorpay' })], 'Paid online · Razorpay');
  const costs = { byName: new Map(), packagingCost: 10, deliveryCost: 40 };
  const e = orderEconomics(o, costs); assert.deepEqual([e.courier, e.packing, e.contribution], [0, 0, 424000]);
  assert.deepEqual([orderEconomics({ ...o, destination: '12 MG Road' }, costs).courier], [4000], 'a parcel still costs money');
  const st = buildStatement({ orders: [o, { ...o, id: 'a2', destination: 'Table 5 · Dine-in', total: 300 }], from: '2026-12-01', to: '2026-12-31', now: Date.parse('2026-12-28T05:00:00Z') });
  assert.deepEqual(st.kinds.map((k) => [k.key, k.count, k.amount]), [['table', 1, 300], ['stay', 1, 4240]]);
  assert.deepEqual(kindTabs([o]).map((k) => k.n), [0, 0, 0], 'never a chip in Orders, which leaves stays out');
  assert.match(read('../src/components/manage/OrdersTab.jsx'), /listableRows\(raw\)\.filter\(\(o\) => !isStayBill\(o\)\)/);
});

test('leaving early: the bill for the nights slept, and why a key cannot be given', () => {
  const b = { id: 'x', st: 'in', from: '2026-12-25', to: '2026-12-29', rooms: ['301'], nights: [['301', '2026-12-25', 4000], ['301', '2026-12-26', 4000], ['301', '2026-12-27', 3200], ['301', '2026-12-28', 3200]], guests: 2, bill: { lines: [{ k: 'room', r: '301', n: 4, amt: 14400 }], total: 14400, paid: 3000, due: 11400, back: 0 } };
  const cut = S.cutBill(b, '2026-12-26');
  assert.deepEqual([cut.total, cut.due, cut.back, cut.n], [4000, 1000, 0, 1]);
  assert.equal(S.cutBill(b, '2026-12-29'), null, 'the last day: nothing to cut');
  assert.deepEqual(S.roomGroups({ types: [{ id: 'a', name: 'A', rooms: ['201', '101'] }] }).map((g) => [g.name, g.rooms]), [['First floor', ['101']], ['Second floor', ['201']]]);
});

test('Google and WhatsApp see a hotel, not a food shop', () => {
  const s = storeSeo({ ...cfg(), businessName: 'Hotel Test', city: 'Wai' }, 'hotel-test', 'https://www.pocketlink.store');
  assert.equal(s.title, 'Hotel Test in Wai | Book a room'); assert.match(s.description, /From ₹[\d,]+ a night\. See which rooms are free/);
  assert.equal(s.ld['@graph'][0]['@type'], 'LodgingBusiness');
  assert.match(storeSeo({ ...cfg({ on: false }), businessName: 'Hotel Test', city: 'Wai' }, 'hotel-test', 'https://www.pocketlink.store').title, /Order on WhatsApp$/);
});

test('the dashboard: a hotel starts at the front desk, a restaurant keeps its Home', () => {
  const m = read('../src/pages/ManageStore.jsx');
  assert.match(m, /const tab = lodge && FOOD_TABS\.has\(tabNow\) \? 'desk' : tabNow === 'start' \? \(hotel \? 'desk' : 'home'\)/);
  assert.match(m, /: hotel \? \(tabNow === 'stay' \? 'prices' : tabNow\)/);
  assert.match(m, /enabled: pinVerified && hotel,/, 'other shops never ask for rooms');
  assert.match(m, /\{isRestaurant && !hotel && <StayIntroCard /);
  assert.match(m, /const stayTab = hotel \? HOTEL_TABS\.has\(tab\) : isRestaurant && tab === 'stay';/);
});
