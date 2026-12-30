// Restaurant, lodge, resort: supabase/resort-*.sql on a real Postgres (in
// memory), on top of the live hotel and restaurant rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceRules, spaTimes, spaWho } from '../src/utils/resort.js';
import { base, db, one, rpc, own, set, change, day, today, setCfg, phone, priceOf, read, hash, fnOf, HOTEL } from './helpers/stay-db.mjs';

const STAY = {
  kind: 'resort',
  house: [{ id: 'towels', t: 'Fresh towels', price: 0 }, { id: 'laundry', t: 'Laundry, one bag', price: 150 }],
  spa: { on: true, from: 600, to: 1140, l1: 780, l2: 840, items: [{ id: 'oil', t: 'Full body oil massage', mins: 60, price: 1800 }, { id: 'foot', t: 'Foot massage', mins: 30, price: 700 }, { id: 'old', t: 'Old one', mins: 30, price: 10, on: false }] },
  act: { on: true, items: [{ id: 'boat', t: 'Boat ride', price: 300, seats: 8, times: [960, 1020] }, { id: 'walk', t: 'Sunrise walk', price: 0, seats: 12, times: [390] }] },
};
const PRODUCTS = [...HOTEL.products, { id: 'beer', name: 'Beer, 650 ml', price: 280, category: 'c2', bar: true }];
const cfg = (stay = {}, over = {}) => setCfg({ products: PRODUCTS, ...over, stay: { ...STAY, ...stay } });
const ok = (r) => { assert.equal(r?.ERROR, undefined, r?.ERROR); return r; };
const row = (id) => one('select * from public.stay_bookings where id = $1', [id]);
const wipe = () => db.exec('delete from public.stay_bookings; delete from public.stay_services; delete from public.stay_stops; delete from public.stay_jobs; delete from public.stay_rooms; delete from public.dine_tables; delete from public.dine_staff; delete from public.orders; delete from public.push_outbox;');
const add = async (over = {}) => { const r = ok(await own('stay_add', { p: { src: 'phone', name: 'Vijay Shinde', phone: phone(), guests: 2, from: today, to: day(2), rooms: ['101'], in: true, ...over } })); return r.bookings.find((b) => b.id === r.added); };
const see = async (id) => (await own('stay_board')).bookings.find((b) => b.id === id);
const doIt = async (id, a, p) => { ok(await set(id, a, p)); return see(id); };
const no = async (id, a, p, re) => { const r = await set(id, a, p); assert.match(r.ERROR || '', re); return r; };
const tid = async (label) => (await one('select id from public.dine_tables where label = $1', [label]))?.id;
const table = async (label) => { ok(await own('dine_tables_save', { p_tables: [{ label, area: 'Hall', kind: 'table', seats: 4 }] })); return (await one("select id from public.dine_tables where label = $1 and kind = 'table'", [label])).id; };
const eat = async (t, items) => ok(await own('dine_staff_order', { p_table_id: t, p_items: items, p_note: null, p_name: null, p_phone: null }));
const team = (action, p = {}, pin = null) => rpc('stay_team_do', { p_slug: 'panch', p_hashed_pin: pin || hash('1234'), p_action: action, p });
const orders = async () => (await db.query('select * from public.orders order by created_at, notes')).rows;
const sum = (l, k = 'amt') => l.reduce((a, x) => a + Number(x[k]), 0);
const parts = (b) => b.left.reduce((a, l) => ({ ...a, [l.p]: (a[l.p] || 0) + Number(l.amt) }), {});
/** Nothing lost, nothing twice: bills + what is left = the whole stay. */
const whole = (b) => assert.ok(Math.abs(sum(b.bills, 'total') + sum(b.left) - Number(b.bill.total)) < 0.001, `${sum(b.bills, 'total')} + ${sum(b.left)} <> ${b.bill.total}`);
const staff = async (p) => { const l = ok(await own('stay_staff', { p_action: 'add', p: { ...p, pin: p.pin ? hash(p.pin) : null } })); return l.find((x) => x.name === p.name); };

test.before(async () => {
  await base();
  await db.exec(read('hotel-rooms-forward.sql'));
  await db.exec(read('resort-forward.sql'));
  await db.exec(read('resort-forward.sql'));   // twice: safe to run again
});
test.beforeEach(async () => { await wipe(); await cfg(); await db.exec("update public.dine_settings set gst_on = false where store_slug = 'panch'"); });

test('the settings: lodge, resort, lists, and what the owner wrote wrong', async () => {
  const more = async (stay) => { await setCfg({ stay }); return (await one("select public.stay_more(config) as r from public.stores where slug = 'panch'")).r; };
  const old = await more({});
  assert.equal(old.kind, 'resort'); assert.equal(old.spa, null); assert.equal(old.act, null); assert.equal(old.gst, 5);
  assert.equal(old.house.length, 6); assert.ok(old.house.every((h) => h.price === 0), 'a hotel of today asks for nothing new');
  const r = await more(STAY);
  assert.deepEqual(r.spa.items.map((i) => [i.id, i.mins, i.price, i.on]), [['oil', 60, 1800, true], ['foot', 30, 700, true], ['old', 30, 10, false]]);
  assert.deepEqual(r.act.items[0].times, [960, 1020]);
  const l = await more({ ...STAY, kind: 'lodge', sgst: 18 });
  assert.deepEqual([l.kind, l.spa, l.act, l.gst, l.house.length], ['lodge', null, null, 18, 2]);
  const bad = await more({ house: 'x', spa: { on: true, from: 'a', items: [{ t: 'no id' }, 5, { id: 'a', t: 'A', mins: 9999, price: -5 }] }, act: { on: true, items: [{ id: 'b', t: 'B', times: ['9', 9999, 540, 540] }] } });
  // The page reads the same settings the same way.
  for (const stay of [{}, STAY, { ...STAY, kind: 'lodge', sgst: 18 }, { ...STAY, sgst: 7, gst: 12 }, { house: [], spa: { on: false }, act: { on: true, items: [] } }, { spa: { on: true, from: 1400, to: 5, l1: 900, l2: 100, items: [{ id: 'x', t: '  Two   words ', price: 12.5, mins: 5 }] }, act: { on: true, items: [{ id: 'y', t: 'Y', seats: 0, times: [900, 60] }] } }]) {
    const page = serviceRules({ ...HOTEL, stay: { ...HOTEL.stay, ...stay } }); const db_ = await more(stay); const bare = (p) => (p ? { ...p, items: p.items.map(({ photo: _p, about: _a, ...x }) => x) } : null);
    for (const k of ['kind', 'house', 'gst']) assert.deepEqual(page[k], db_[k], `${k} of ${JSON.stringify(stay).slice(0, 80)}`);
    for (const k of ['spa', 'act']) assert.deepEqual(bare(page[k]), db_[k], `${k} of ${JSON.stringify(stay).slice(0, 80)}`);
  }
  assert.equal(bad.house.length, 6); assert.deepEqual(bad.spa.items, [{ id: 'a', t: 'A', mins: 300, on: true, price: 0 }]); assert.deepEqual(bad.act.items[0].times, [540]);
});

test('two bills: everything for the office, the bar for the guest', async () => {
  let b = await add({ from: today, to: day(1), rooms: ['201'], pay: { how: 'cash', amt: 1000 } });
  const room = Number(b.bill.total);
  await eat(await tid('201'), [{ id: 'thali', qty: 2 }, { id: 'beer', qty: 2 }]);
  ok(await team('house.add', { room: '201', item: 'laundry' }));
  ok(await team('spa.book', { b: b.id, item: 'foot', day: day(1), s: 600 }));
  b = await see(b.id); whole(b);
  assert.deepEqual(parts(b), { room, serv: 850, food: 360, bar: 560 });
  await no(b.id, 'bill', { parts: [] }, /Choose what goes/);
  await no(b.id, 'bill', { parts: ['room'], amt: 1 }, /changed to/);
  await no(b.id, 'bill', { parts: ['room'], gst: '27ABC' }, /15 letters/);
  b = await doIt(b.id, 'bill', { parts: ['room', 'food', 'serv'], amt: room + 1210, name: '  Shree  Traders ', gst: '27abcde1234f1z5' });
  whole(b);
  const [one1] = b.bills;
  assert.deepEqual([one1.no, one1.parts, one1.name, one1.gst, one1.total, one1.before, one1.due], [1, ['room', 'food', 'serv'], 'Shree Traders', '27ABCDE1234F1Z5', room + 1210, 1000, room + 210]);
  assert.ok(!JSON.stringify(one1.lines).includes('Beer'), 'the office bill says nothing about drinks');
  assert.deepEqual(parts(b), { bar: 560 });
  await no(b.id, 'bill', { parts: ['room', 'food'] }, /nothing left/);
  await no(b.id, 'out', {}, /not on a bill yet/);
  b = await doIt(b.id, 'bill', { parts: ['bar'] }); whole(b);
  assert.deepEqual([b.bills[1].no, b.bills[1].parts, b.bills[1].total, b.bills[1].tax, b.bills[1].name], [2, ['bar'], 560, 0, 'Vijay Shinde']);
  assert.equal(b.left.length, 0);
  await no(b.id, 'out', {}, /Bill 1: .* is still to pay/);
  await no(b.id, 'money', { n: 1, how: 'card', amt: room + 999 }, /is left to pay/);
  b = await doIt(b.id, 'money', { n: 1, how: 'card', amt: room + 210 });
  await no(b.id, 'money', { n: 1, how: 'cash', amt: 5 }, /already paid/);
  await no(b.id, 'unbill', { n: 1 }, /Money is already taken/);
  b = await doIt(b.id, 'money', { n: 2, how: 'cash', amt: 560 });
  assert.deepEqual(b.bills.map((x) => x.due), [0, 0]);
  b = await doIt(b.id, 'out');
  assert.equal(b.st, 'out'); assert.equal(b.bill.due, 0); assert.equal(b.bill.back, 0);
  const o = (await orders()).filter((x) => Number(x.total) > 0);
  assert.deepEqual(o.map((x) => [x.notes, Number(x.total), x.payment_method, x.status, x.paid]), [['Stay 1001 · Bill 1', room + 1210, 'card', 'delivered', true], ['Stay 1001 · Bill 2', 560, 'cash', 'delivered', true]]);
  assert.equal(o.length, 2, 'the food has no third row');
  assert.equal(sum(o, 'total'), Number(b.bill.total));
  assert.equal((await row(b.id)).order_id, o[0].id, 'the review hangs on the bill with the room');
  assert.equal(Number(o[1].tax), 0, 'no GST on drinks');
  assert.ok((await one("select count(*)::int as n from public.dine_sessions where status = 'open'")).n === 0);
});

test('one bill for everything, and check-out without any bill, as before', async () => {
  let b = await add({ rooms: ['102'] });
  await eat(await tid('102'), [{ id: 'tea', qty: 3 }]);
  b = await see(b.id); const total = Number(b.bill.total);
  b = await doIt(b.id, 'bill', { parts: ['room', 'food', 'serv', 'bar'], bill: 'all' });
  assert.deepEqual(b.bills[0].parts, ['room', 'food'], 'only what is there');
  b = await doIt(b.id, 'money', { n: 1, how: 'upi', amt: total }); b = await doIt(b.id, 'out');
  assert.equal((await orders()).filter((x) => Number(x.total) > 0).length, 1);
  // The old way still works for a page that was open since yesterday.
  let c = await add({ rooms: ['103'] }); await eat(await tid('103'), [{ id: 'beer', qty: 1 }]);
  ok(await team('act.book', { b: c.id, item: 'boat', day: day(1), s: 960, n: 2 }));
  c = await see(c.id); assert.equal(c.bill.serv, 600);
  c = await doIt(c.id, 'out', { how: 'cash', amt: Number(c.bill.due) });
  const o = (await orders()).filter((x) => x.notes !== 'Stay 1001 · Bill 1' && Number(x.total) > 0); assert.equal(o.length, 2, 'the food keeps its own row');
  assert.equal(sum(o, 'total'), Number(c.bill.total)); assert.deepEqual(c.bills, []);
});

test('leaving early: the nights are cut on the first bill, and the room is free again', async () => {
  let b = await add({ from: today, to: day(3), rooms: ['101'] });
  b = await doIt(b.id, 'bill', { parts: ['room'], bill: 'stayed', amt: priceOf(['std'], 0, 1) });
  assert.equal(b.to, day(1)); assert.equal(Number(b.bills[0].total), priceOf(['std'], 0, 1)); whole(b);
  assert.equal((await one("select count(*)::int as n from public.stay_nights where room = '101'")).n, 1);
});

test('what is on a bill stays as it is; one more night comes on the next one', async () => {
  let b = await add({ to: day(1) });
  b = await doIt(b.id, 'charge', { t: 'Late leaving', amt: 300 }); b = await doIt(b.id, 'charge', { t: 'Cot for the baby', amt: 100 });
  b = await doIt(b.id, 'charge', { t: 'Whisky', amt: 320, part: 'bar' });
  assert.deepEqual(b.left.map((l) => l.p), ['room', 'room', 'serv', 'bar']);
  b = await doIt(b.id, 'bill', { parts: ['room'] });
  await no(b.id, 'edit', { guests: 3 }, /already on bill 1/); await no(b.id, 'edit', { bf: true }, /already on bill 1/);
  await no(b.id, 'move', { a: '101', b: '102' }, /already on bill 1/); await no(b.id, 'uncharge', { id: 1 }, /already on bill 1/);
  await no(b.id, 'charge', { t: 'Discount', amt: -100 }, /already on bill 1/);
  ok(await set(b.id, 'edit', { note: 'Quiet room' }));
  b = await doIt(b.id, 'dates', { to: day(3) }); whole(b);
  assert.deepEqual(b.left.filter((l) => l.k === 'room').map((l) => [l.n, Number(l.amt)]), [[2, priceOf(['std'], 1, 3)]]);
  await no(b.id, 'dates', { to: day(2) }, /already on bill 1/);
  b = await doIt(b.id, 'unbill', { n: 1 }); assert.deepEqual(b.bills, []); whole(b);
  b = await doIt(b.id, 'uncharge', { id: 1 });
  b = await doIt(b.id, 'bill', { parts: ['room', 'serv', 'bar'] });
  assert.equal(b.bills[0].no, 2, 'a number is never given twice');
});

test('more food after the bill, a dish the kitchen takes back, GST and rounding', async () => {
  await db.exec("insert into public.dine_settings (store_slug, gst_on, gst_rate) values ('panch', true, 5) on conflict (store_slug) do update set gst_on = true, gst_rate = 5");
  let b = await add({ rooms: ['202'], to: day(1) }); const t = await tid('202');
  await eat(t, [{ id: 'poha', qty: 1 }, { id: 'beer', qty: 1 }]);
  b = await see(b.id); assert.deepEqual([parts(b).food, parts(b).bar], [63, 280]); whole(b);
  assert.equal(Number((await one('select public.dine_totals(id) as t from public.dine_sessions')).t.gst), 3, 'GST on the food, not on the beer');
  b = await doIt(b.id, 'bill', { parts: ['food', 'bar'] }); assert.equal(Number(b.bills[0].total), 343); assert.equal(Number(b.bills[0].tax), 3);
  await eat(t, [{ id: 'tea', qty: 1 }]);
  b = await see(b.id); assert.equal(parts(b).food, 21); whole(b);
  b = await doIt(b.id, 'bill', { parts: ['food'] }); assert.equal(Number(b.bills[1].total), 21);
  // The tea is not made after all: 21 comes off, as a line of its own.
  const r = await one("select id from public.dine_rounds where items::text like '%Tea%'");
  ok(await own('dine_round_set', { p_round_id: r.id, p_status: 'cancelled' }));
  b = await see(b.id); assert.equal(parts(b).food, -21); assert.ok(b.left.filter((l) => l.p === 'food').every((l) => l.off)); whole(b);
  b = await doIt(b.id, 'unbill', { n: 2 }); assert.equal(parts(b).food, undefined); whole(b);
});

test('money: the advance goes on the room first, the rest on the others, too much comes back', async () => {
  let b = await add({ to: day(1), pay: { how: 'upi', amt: 2000 } }); const room = Number(b.bill.total);
  await eat(await tid('101'), [{ id: 'thali', qty: 1 }]);
  b = await doIt(b.id, 'bill', { parts: ['food'] });
  assert.deepEqual([b.bills[0].before, b.bills[0].due, b.pool], [0, 180, 2000], 'it waits for the bill with the room');
  b = await doIt(b.id, 'bill', { parts: ['room'] });
  assert.deepEqual(b.bills.map((x) => [x.no, x.before, x.due]), [[1, 180, 0], [2, room, 0]]); assert.equal(b.pool, 2000 - room - 180); assert.equal(b.bill.back, b.pool);
  b = await doIt(b.id, 'out', { how: 'cash' });
  assert.equal(b.bill.back, 0);
  assert.deepEqual((await orders()).filter((x) => Number(x.total) > 0).map((x) => x.payment_method), ['upi', 'upi']);
});

test('the company pays later: the guest’s own bill is a sale today, the other when it is paid', async () => {
  let b = await add({ to: day(1) }); await eat(await tid('101'), [{ id: 'beer', qty: 1 }]); const room = Number(b.bill.total);
  await doIt(b.id, 'bill', { parts: ['room'], name: 'Shree Traders' }); await doIt(b.id, 'bill', { parts: ['bar'] });
  await doIt(b.id, 'money', { n: 2, how: 'cash', amt: 280 });
  b = await doIt(b.id, 'out', { later: true });
  assert.deepEqual([b.later, b.bill.due], [true, room]); assert.equal((await orders()).filter((x) => Number(x.total) > 0).length, 1);
  b = await doIt(b.id, 'money', { n: 1, how: 'upi', amt: room });
  assert.deepEqual([b.later, b.bill.due], [false, 0]);
  const o = (await orders()).filter((x) => Number(x.total) > 0); assert.deepEqual(o.map((x) => x.notes), ['Stay 1001 · Bill 1', 'Stay 1001 · Bill 2'].sort((x, y) => o.findIndex((q) => q.notes === x) - o.findIndex((q) => q.notes === y))); assert.equal(o.length, 2);
  assert.equal((await rpc('stay_booking', { p_token: b.token })).canReview, true);
});

test('online: one payment for all open bills, written once', async () => {
  let b = await add({ to: day(1) }); await eat(await tid('101'), [{ id: 'beer', qty: 1 }]); const room = Number(b.bill.total);
  await doIt(b.id, 'bill', { parts: ['room'] });
  const info = () => rpc('stay_pay_info', { p_token: b.token }, 'service_role');
  assert.deepEqual([(await info()).kind, (await info()).amount], ['bill', room]);
  await doIt(b.id, 'bill', { parts: ['bar'] }); assert.equal((await info()).amount, room + 280);
  const pay = (amt, ref) => rpc('stay_paid_online', { p_id: b.id, p_kind: 'bill', p_amount: amt, p_ref: ref }, 'service_role');
  ok(await pay(room + 300, 'pay_1')); assert.equal((await pay(room + 300, 'pay_1')).again, true);
  b = await see(b.id); assert.deepEqual(b.bills.map((x) => x.due), [0, 0]); assert.equal(b.pool, 20); assert.equal(b.bill.paid, room + 300);
  // A bill paid online can still be made again: the money stays with the stay.
  b = await doIt(b.id, 'unbill', { n: 2 }); assert.equal(b.pool, 300);
  b = await doIt(b.id, 'bill', { parts: ['bar'] }); assert.equal(b.bills[1].due, 0);
  assert.ok((await info()).kind == null);
});

test('the guest says a bill is paid by UPI', async () => {
  let b = await add({ to: day(1) }); const room = Number(b.bill.total);
  ok(await team('house.add', { room: '101', item: 'laundry' }));
  await doIt(b.id, 'bill', { parts: ['room'] }); await doIt(b.id, 'bill', { parts: ['serv'] });
  assert.match((await change(b.token, 'said', { amt: 100, bill: 2 })).ERROR, /bill has changed/);
  ok(await change(b.token, 'said', { amt: 150, bill: 2 }));
  // Money for bill 1 does not wipe what the guest said about bill 2; money for bill 2 does.
  b = await doIt(b.id, 'money', { n: 1, how: 'cash', amt: 100 }); assert.deepEqual([b.saidBill, Number(b.saidAmt)], [2, 150]);
  b = await doIt(b.id, 'got'); assert.deepEqual(b.bills.map((x) => x.due), [room - 100, 0]);
  ok(await change(b.token, 'said', { amt: room - 100, bill: 1 }));
  b = await doIt(b.id, 'money', { n: 1, how: 'cash', amt: room - 100 }); assert.deepEqual([b.saidAt, b.saidAmt, b.saidBill], [null, null, null]);
});

test('a table’s bill on the room, and back', async () => {
  const t = await table('4'); await eat(t, [{ id: 'thali', qty: 2 }, { id: 'beer', qty: 1 }]);
  let b = await add({ to: day(1) }); const s = (await one("select id from public.dine_sessions where status = 'open' and table_id = $1", [t])).id;
  const w = await one("insert into public.dine_staff (store_slug, name, pin_hash) values ('panch', 'Ramesh', $1) returning id", [hash('7777')]); assert.ok(w.id);
  const waiter = (fn, a) => rpc(fn, { p_slug: 'panch', p_hashed_pin: hash('7777'), ...a });
  assert.deepEqual((await waiter('stay_guests', {})).map((g) => [g.rooms, g.name]), [[['101'], 'Vijay']]);
  assert.ok((await waiter('stay_board', {})).REFUSED, 'a waiter never sees the front desk');
  const v = ok(await waiter('stay_table_bill', { p_session_id: s, p_booking: b.id }));
  assert.equal(v.tables.find((x) => x.id === t).session.paidBy, 'room');
  b = await see(b.id); assert.deepEqual([parts(b).food, parts(b).bar], [360, 280]); whole(b);
  assert.equal(b.bill.lines.find((l) => l.k === 'food').table, '4');
  assert.match((await own('dine_bill_fix', { p_session_id: s, p_action: 'unpaid' })).ERROR || '', /./, 'only the room can give it back');
  ok(await waiter('stay_table_bill', { p_session_id: s, p_booking: null })); b = await see(b.id); assert.equal(parts(b).food, undefined);
  ok(await waiter('stay_table_bill', { p_session_id: s, p_booking: b.id }));
  ok(await own('dine_clear', { p_table_id: t, p_cancel: false }));      // the table is free, the bill stays with the room
  b = await see(b.id); assert.equal(parts(b).food, 360);
  await doIt(b.id, 'bill', { parts: ['room', 'food'] });
  assert.match((await waiter('stay_table_bill', { p_session_id: s, p_booking: null })).ERROR, /already on a bill/);
  b = await doIt(b.id, 'bill', { parts: ['bar'] }); for (const x of b.bills) b = await doIt(b.id, 'money', { n: x.no, how: 'cash', amt: Number(x.due) });
  await doIt(b.id, 'out'); assert.equal((await orders()).filter((x) => Number(x.total) > 0).length, 2);
});

test('spa: nobody is booked twice, lunch is free, the guest chooses', async () => {
  const lata = await staff({ name: 'Lata', role: 'spa', sex: 'f' }); await staff({ name: 'Joseph', role: 'spa', sex: 'm', pin: '4444' }); assert.equal(lata.pin, false);
  let b = await add(); const c = await add({ rooms: ['102'], name: 'Priya Nair' }); const d = day(1);
  const free = (item = 'oil') => rpc('stay_free', { p_token: b.token, p_kind: 'spa', p_item: item, p_day: d });
  const slots = await free(); assert.deepEqual(slots[0], { s: 600, any: true, f: true, m: true });
  assert.ok(!slots.some((x) => x.s > 720 && x.s < 840), 'a massage never runs into lunch'); assert.equal(slots.at(-1).s, 1080);
  ok(await change(b.token, 'spa', { item: 'oil', day: d, s: 600, sex: 'f' }));
  assert.deepEqual((await free()).slice(0, 3).map((x) => [x.s, x.f, x.m]), [[600, false, true], [630, false, true], [660, true, true]]);
  assert.match((await change(c.token, 'spa', { item: 'foot', day: d, s: 630, sex: 'f' })).ERROR, /just taken/);
  ok(await change(c.token, 'spa', { item: 'foot', day: d, s: 630 }));
  assert.match((await change(c.token, 'spa', { item: 'foot', day: d, s: 630 })).ERROR, /just taken/);
  assert.match((await change(c.token, 'spa', { item: 'old', day: d, s: 900 })).ERROR, /not offered/);
  assert.match((await change(c.token, 'spa', { item: 'oil', day: d, s: 750 })).ERROR, /just taken/);
  assert.match((await change(c.token, 'spa', { item: 'oil', day: day(9), s: 900 })).ERROR, /choose the day/);
  // The desk's own list (spaWho) and the database find the same free times and people.
  const t = ok(await own('stay_team')); const spa = serviceRules({ stay: STAY }).spa;
  for (const item of spa.items.filter((i) => i.on)) for (const sex of ['f', 'm', null]) {
    const mine = spaTimes(spa, item.mins).filter((m) => spaWho({ spa, staff: t.staff, serv: t.serv, day: d, today, min: t.min }, m, item.mins, { sex }) !== null);
    assert.deepEqual((await free(item.id)).filter((q) => q[sex || 'any']).map((q) => q.s), mine, `${item.id} ${sex}`);
  }
  // The page never decides the price or the person.
  const x = ok(await change(c.token, 'spa', { item: 'oil', day: d, s: 900, price: 1, who: 'Boss' })); assert.equal(x.serv.find((q) => q.s === 900).price, 1800);
  b = await see(b.id); assert.equal(parts(b).serv, 1800); assert.equal(b.serv[0].who, 'Lata');
  ok(await change(b.token, 'unbook', { id: b.serv[0].id })); assert.equal((await see(b.id)).left.filter((l) => l.p === 'serv').length, 0);
  // A new name keeps the bookings.
  const l2 = (await own('stay_staff', { p_action: 'list' })).find((q) => q.name === 'Joseph');
  ok(await own('stay_staff', { p_action: 'set', p: { id: l2.id, name: 'Joseph D' } }));
  assert.ok((await one("select count(*)::int as n from public.stay_services where who = 'Joseph D'")).n >= 1);
});

test('activities: seats, a stop for rain, and the money comes off', async () => {
  let b = await add(); let c = await add({ rooms: ['102'], name: 'Priya Nair' }); const d = day(1);
  ok(await change(b.token, 'act', { item: 'boat', day: d, s: 960, n: 5 }));
  assert.match((await change(c.token, 'act', { item: 'boat', day: d, s: 960, n: 4 })).ERROR, /Only 3 seats are left/);
  ok(await change(c.token, 'act', { item: 'boat', day: d, s: 960, n: 3 })); ok(await change(c.token, 'act', { item: 'walk', day: d, s: 390, n: 2 }));
  assert.match((await change(b.token, 'act', { item: 'boat', day: d, s: 960, n: 1 })).ERROR, /full/);
  assert.match((await change(b.token, 'act', { item: 'boat', day: d, s: 965, n: 1 })).ERROR, /another time/);
  assert.equal((await rpc('stay_free', { p_token: b.token, p_kind: 'act', p_item: 'boat', p_day: d }))[0].left, 0);
  b = await see(b.id); assert.equal(parts(b).serv, 1500);
  await doIt(b.id, 'bill', { parts: ['serv'] });
  const t = ok(await team('act.stop', { item: 'boat', day: d, why: 'Rain' })); assert.equal(t.stops.length, 1);
  c = await see(c.id); assert.equal(c.left.filter((l) => l.p === 'serv').length, 0); assert.equal(c.serv.find((s) => s.item === 'boat').why, 'Rain'); assert.equal(c.serv.find((s) => s.item === 'walk').st, 'ok');
  b = await see(b.id); assert.equal(parts(b).serv, -1500, 'it was on a bill already: it comes back with a minus'); whole(b);
  assert.match((await change(c.token, 'act', { item: 'boat', day: d, s: 1020, n: 1 })).ERROR, /does not take place that day \(rain\)/);
  ok(await team('act.open', { item: 'boat', day: d })); ok(await change(c.token, 'act', { item: 'boat', day: d, s: 1020, n: 1 }));
});

test('somebody who does not stay here pays at the counter', async () => {
  ok(await team('spa.book', { item: 'foot', day: day(1), s: 600, name: 'Dr Apte', phone: '9822011122' }));
  const s = (await rpc('stay_team', { p_slug: 'panch', p_hashed_pin: hash('1234') })).serv[0]; assert.equal(s.b, null);
  assert.match((await team('spa.book', { item: 'foot', day: day(1), s: 630 })).ERROR, /guest's name/);
  ok(await team('spa.paid', { id: s.id, how: 'upi' })); ok(await team('spa.paid', { id: s.id, how: 'upi' }));
  const o = await orders(); assert.equal(o.length, 1); assert.deepEqual([Number(o[0].total), o[0].payment_method, o[0].paid, o[0].status], [700, 'upi', true, 'delivered']);
  assert.match((await team('spa.no', { id: s.id })).ERROR, /already paid/);
});

test('housekeeping: ask, give, start, done; what costs money is on the bill', async () => {
  let b = await add(); await staff({ name: 'Kavita', role: 'house', pin: '5555' });
  ok(await change(b.token, 'ask', { id: 'laundry' })); ok(await change(b.token, 'ask', { t: 'A pillow please' }));
  assert.match((await change(b.token, 'ask', { id: 'gold', t: 'x' })).ERROR, /not offered/);
  b = await see(b.id); assert.equal(parts(b).serv, 150); assert.equal(b.asks[1].amt, 0);
  const kavita = (a, p) => team(a, p, hash('5555'));
  let t = ok(await kavita('house.start', { what: 'ask', b: b.id, k: 1 })); assert.equal(t.house.asks[0].who, 'Kavita'); assert.ok(t.house.asks[0].go); assert.equal(t.house.asks[0].name, 'Vijay'); assert.equal(t.earn, undefined);
  assert.match((await change(b.token, 'unask', { k: 1 })).ERROR, /already doing/);
  t = ok(await kavita('house.done', { what: 'ask', b: b.id, k: 1 })); assert.ok(t.house.asks.find((a) => a.k === 1).done);
  ok(await kavita('house.no', { what: 'ask', b: b.id, k: 2 })); assert.equal((await see(b.id)).asks.length, 1);
  // A room to clean, and work in an empty room.
  ok(await own('stay_room', { p_room: '305', p_action: 'dirty' }));
  ok(await team('house.give', { what: 'clean', room: '305', who: 'Kavita' })); ok(await kavita('house.start', { what: 'clean', room: '305' }));
  t = ok(await kavita('house.done', { what: 'clean', room: '305' })); assert.equal(t.house.rooms.length, 0); assert.deepEqual(t.house.jobs.map((j) => [j.room, j.t, j.who]), [['305', 'Room cleaned', 'Kavita']]);
  t = ok(await team('house.add', { room: '305', t: 'Fix the tap' })); const j = t.house.jobs.find((x) => x.t === 'Fix the tap'); ok(await kavita('house.done', { what: 'job', id: j.id }));
  assert.ok((await kavita('spa.book', { item: 'foot' })).REFUSED); assert.ok((await rpc('stay_board', { p_slug: 'panch', p_hashed_pin: hash('5555') })).REFUSED);
});

test('staff: their own PIN, their own part, and the waiters as before', async () => {
  await staff({ name: 'Anita', role: 'desk', pin: '6666' }); await staff({ name: 'Lata', role: 'spa', sex: 'f', pin: '4444' });
  const as = (pin, fn, a = {}) => rpc(fn, { p_slug: 'panch', p_hashed_pin: hash(pin), ...a });
  assert.match((await own('stay_staff', { p_action: 'add', p: { name: 'Sunil', role: 'house', pin: hash('6666') } })).ERROR, /already uses that PIN/);
  assert.match((await own('stay_staff', { p_action: 'add', p: { name: 'lata', role: 'house' } })).ERROR, /already a lata/);
  assert.match((await own('stay_staff', { p_action: 'add', p: { name: 'Om', role: 'desk' } })).ERROR, /needs a PIN/);
  assert.ok((await as('6666', 'stay_staff', { p_action: 'list' })).REFUSED, 'only the owner');
  const b = await add(); ok(await as('6666', 'stay_board')); ok(await as('6666', 'stay_set', { p_id: b.id, p_action: 'charge', p: { t: 'Taxi', amt: 500, _who: 'Somebody else' } }));
  assert.equal((await see(b.id)).log.at(-1).who, 'Anita', 'who did it is written down, not what the page says');
  const t = ok(await as('6666', 'stay_team')); assert.equal(t.earn, undefined); assert.ok(t.house && t.serv);
  assert.ok((await as('4444', 'stay_board')).REFUSED); const s = ok(await as('4444', 'stay_team')); assert.equal(s.house, undefined); assert.equal(s.who.name, 'Lata');
  assert.ok((await as('4444', 'dine_floor')).REFUSED, 'the spa is not a waiter'); assert.ok((await as('6666', 'dine_floor')).REFUSED);
  const set1 = ok(await own('dine_staff_save', { p_action: 'add', p_id: null, p_name: 'Ramesh', p_pin_hash: hash('7777'), p_active: null })); assert.deepEqual(set1.waiters.map((w) => w.name), ['Ramesh']);
  ok(await as('7777', 'dine_floor')); assert.equal((await one("select public.dine_on_duty('panch') as d")).d, true);
  await db.exec("update public.dine_staff set seen_at = now() where role <> 'waiter'; update public.dine_staff set seen_at = null where role = 'waiter'"); assert.equal((await one("select public.dine_on_duty('panch') as d")).d, false);
  const off = (await own('stay_staff', { p_action: 'list' })).find((x) => x.name === 'Lata'); ok(await own('stay_staff', { p_action: 'set', p: { id: off.id, active: false } })); assert.ok((await as('4444', 'stay_team')).REFUSED);
});

test('earned today, part by part, for the owner', async () => {
  const b = await add({ rooms: ['101'] }); await eat(await tid('101'), [{ id: 'thali', qty: 1 }, { id: 'beer', qty: 1 }]); ok(await team('house.add', { room: '101', item: 'laundry' })); ok(await team('act.book', { b: b.id, item: 'boat', day: day(1), s: 960, n: 2 }));
  const t = ok(await own('stay_team')); assert.deepEqual(t.earn, { room: priceOf(['std'], 0, 1), food: 180, bar: 280, spa: 0, act: 0, house: 150 });
});

test('a lodge: rooms and services, no restaurant, no spa', async () => {
  await cfg({ kind: 'lodge', bf: 120 }); const b = await add({ bf: true });
  assert.deepEqual(Object.keys(parts(b)), ['room'], 'breakfast stands with the room');
  assert.deepEqual((await rpc('stay_booking', { p_token: b.token })).menu, [], 'no kitchen, no menu');
  assert.match((await change(b.token, 'spa', { item: 'oil', day: day(1), s: 600 })).ERROR, /not offered/);
});

test('nobody reads the tables, every new function is closed or checks the PIN', async () => {
  const rows = (await db.exec(read('resort-verify.sql'))).at(-1).rows; assert.ok(rows.length >= 8);
  for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
  for (const fn of ['stay_team', 'stay_board', 'stay_guests']) assert.ok((await rpc(fn, { p_slug: 'panch', p_hashed_pin: hash('0000') })).REFUSED, fn);
  assert.match((await rpc('stay_lines', {})).ERROR, /does not exist|permission/); assert.match((await rpc('stay_who', { p_slug: 'panch', p_hashed_pin: hash('1234') })).ERROR, /permission denied/);
  await db.exec('delete from public.pin_attempts');
});

test('the undo puts every function back, word for word', async () => {
  await db.exec(read('resort-ROLLBACK.sql'));
  const live = async (n) => (await one("select prosrc from pg_proc where proname = $1", [n]))?.prosrc;
  const body = (f, n) => { const t = fnOf(f, n); return t.slice(t.indexOf('$fn$') + 4, t.lastIndexOf('$fn$')); };
  for (const n of ['stay_do', 'stay_bill', 'stay_order', 'stay_change', 'stay_food', 'stay_booking']) assert.equal(await live(n), body('hotel-rooms-forward.sql', n), n);
  assert.equal(await live('dine_who'), body('waiter-check-forward.sql', 'dine_who')); assert.equal(await live('dine_totals'), body('restaurant-forward.sql', 'dine_totals'));
  assert.equal(await live('stay_team'), undefined);
  let b = await add({ rooms: ['103'] }); b = await doIt(b.id, 'out', { how: 'cash', amt: Number(b.bill.due) }); assert.equal(b.st, 'out');
});
