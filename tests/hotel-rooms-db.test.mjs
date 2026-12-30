// Hotel rooms: supabase/hotel-rooms-*.sql on a real Postgres (in memory), with
// the live restaurant, order, alert and review rules around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { base, db, one, rpc, own, set, change, day, today, dow, setCfg, phone, priceOf, read, hash, HOTEL } from './helpers/stay-db.mjs';

const book = (over = {}) => rpc('stay_book', { p_slug: over.slug || 'panch', p: { from: day(3), to: day(5), guests: 2, rooms: ['201'], name: 'Neha Joshi', phone: phone(), city: 'Pune', pay: 'desk', total: priceOf(['dlx'], 3, 5), ...over } });
const add = (over = {}) => own('stay_add', { p: { src: 'phone', name: 'Vijay Shinde', phone: phone(), guests: 2, from: today, to: day(2), rooms: ['101'], ...over } });
const board = async () => own('stay_board');
const full = async (id) => (await board()).bookings.find((b) => b.id === id || b.token === id || b.no === id);
const row = (id) => one('select * from public.stay_bookings where id = $1', [id]);
const wipe = () => db.exec('delete from public.stay_bookings; delete from public.stay_rooms; delete from public.dine_tables; delete from public.orders; delete from public.push_outbox;');
const online = (on) => db.exec(on ? "insert into public.store_payment_accounts values ('panch', 'connected') on conflict do nothing" : 'delete from public.store_payment_accounts');
const ok = (r) => { assert.equal(r?.ERROR, undefined, r?.ERROR); return r; };

test.before(async () => {
  await base();
  await db.exec(read('hotel-rooms-forward.sql'));
  await db.exec(read('hotel-rooms-forward.sql'));   // twice: safe to run again
  for (const f of globalThis.LATER || []) await db.exec(read(f));   // tests/resort-old-ways.test.mjs
});
test.beforeEach(async () => { await wipe(); await setCfg(); await online(false); });

test('every line of the verify file passes', { skip: Boolean(globalThis.LATER) }, async () => {
  const rows = (await db.exec(read('hotel-rooms-verify.sql'))).at(-1).rows;
  assert.equal(rows.length, 7);
  for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
});

test('a restaurant without rooms is untouched, and a paused shop takes no bookings', async () => {
  assert.equal(await rpc('stay_shop', { p_slug: 'dhaba' }), null);
  assert.match((await book({ slug: 'dhaba' })).ERROR, /not taking bookings/);
  assert.match((await own('stay_add', { p: { name: 'A B' } }, 'dhaba')).ERROR, /Turn room bookings on/);
  await setCfg({ adminStatus: 'paused' });
  assert.match((await book()).ERROR, /not taking bookings/);
  assert.equal((await rpc('stay_shop', { p_slug: 'panch' })).open, false);
});

test('the price: weekends, special days, extra bed, breakfast, pick up, and never the browser’s own', async () => {
  const r = ok(await book());
  assert.equal(r.st, 'booked'); assert.equal(r.no, 1001); assert.ok(r.token);
  assert.equal(r.bill.total, priceOf(['dlx'], 3, 5));
  assert.equal(r.bill.gst, Math.round((r.bill.total - r.bill.total / 1.05) * 100) / 100, 'GST is inside the price');
  const cheap = await book({ total: 100, from: day(8), to: day(9) });
  assert.match(cheap.ERROR, /price has changed/); assert.equal(cheap.detail, 'price');
  assert.equal((await one('select count(*)::int as n from public.stay_bookings')).n, 1, 'a refused booking leaves nothing behind');
  assert.equal((await one('select count(*)::int as n from public.stay_nights')).n, 2);
  // Three people, breakfast, pick up, one night on a special day (25% more, to the nearest 10).
  await setCfg({ stay: { special: [{ name: 'Long weekend', from: day(20), to: day(20), pct: 25 }] } });
  const night = Math.round((([5, 6].includes(dow(20)) ? 1800 : 1400) * 125) / 1000) * 10;
  const x = ok(await book({ from: day(20), to: day(21), rooms: ['101'], guests: 3, bf: true, pick: true, total: night + 400 + 3 * 120 + 150 }));
  assert.deepEqual(x.bill.lines.map((l) => [l.k, l.amt]), [['room', night], ['bed', 400], ['bf', 360], ['pick', 150]]);
  assert.match((await book({ guests: 4, from: day(6), to: day(7), total: 1 })).ERROR, /3 persons can stay/);
});

test('one room, one night, one guest', async () => {
  ok(await book());
  const again = await book({ from: day(4), to: day(6), total: priceOf(['dlx'], 4, 6) });
  assert.match(again.ERROR, /just taken/); assert.equal(again.detail, 'taken');
  ok(await book({ from: day(5), to: day(6), total: priceOf(['dlx'], 5, 6) }));   // the day they leave, the next one comes
  ok(await book({ from: day(2), to: day(3), total: priceOf(['dlx'], 2, 3) }));
  const s = await rpc('stay_shop', { p_slug: 'panch' });
  assert.deepEqual(s.taken, [{ r: '201', a: day(2), z: day(6) }], 'three bookings in a row read as one block: nobody sees who');
  assert.ok(!JSON.stringify(s).includes('Neha'));
  // "Any deluxe room" takes the free one, and says so when there is none.
  const any = ok(await book({ rooms: [], types: [{ id: 'dlx', n: 1 }] })); assert.deepEqual(any.rooms, ['202']);
  assert.match((await book({ rooms: [], types: [{ id: 'dlx', n: 1 }] })).ERROR, /just taken/);
  // Even a direct write cannot do it.
  await assert.rejects(db.query("insert into public.stay_nights select store_slug, room, night, booking_id from public.stay_nights where room = '201' limit 1"), /duplicate key/);
});

test('the same tap twice is one booking, by room number and by type', async () => {
  const from = day(40); const to = day(41); const n = () => one("select count(*)::int as n from public.stay_bookings where store_slug = 'panch'").then((x) => x.n);
  const before = await n();
  const byRoom = { from, to, total: priceOf(['dlx'], 40, 41), rooms: ['201'], phone: '9822000401' };
  assert.equal(ok(await book(byRoom)).token, ok(await book(byRoom)).token); assert.equal(await n(), before + 1);
  const byType = { from, to, total: priceOf(['std'], 40, 41), rooms: [], types: [{ id: 'std', n: 1 }], phone: '9822000402' };
  const a = ok(await book(byType)); const b = ok(await book(byType));
  assert.deepEqual([b.token, b.rooms], [a.token, a.rooms]); assert.equal(await n(), before + 2, 'the lost answer did not take one more room');
  const two = ok(await book({ ...byType, types: [{ id: 'std', n: 2 }], total: 2 * priceOf(['std'], 40, 41) }));
  assert.notEqual(two.token, a.token); assert.equal(two.rooms.length, 2, 'asking for two rooms is another wish');
});

test('silly and unfriendly requests are refused in plain words', async () => {
  const no = async (over, re) => assert.match((await book(over)).ERROR, re);
  await no({ name: 'N' }, /your name/); await no({ phone: '12345' }, /10-digit/); await no({ to: day(3) }, /day you leave/);
  await no({ from: day(-2), to: day(1) }, /already over/); await no({ to: day(40) }, /more than 30 nights/); await no({ from: day(200), to: day(201) }, /not open for booking/);
  await no({ rooms: ['999'] }, /not offered/); await no({ rooms: [], types: [] }, /choose/i); await no({ from: '2026-13-45' }, /choose the day/);
  const p = phone();
  const one1 = ok(await book({ phone: p })); const two = ok(await book({ phone: p }));
  assert.equal(two.token, one1.token, 'the same tap twice is one booking');
  for (const n of [10, 12]) ok(await book({ phone: p, from: day(n), to: day(n + 1), total: priceOf(['dlx'], n, n + 1) }));
  await no({ phone: p, from: day(14), to: day(15), total: priceOf(['dlx'], 14, 15) }, /already have 3 bookings/);
});

test('paying online: the room is kept for 15 minutes, then goes back; a late payment is not lost', async () => {
  await online(true);
  const T = priceOf(['dlx'], 3, 5); const part = Math.ceil(T * 0.2 / 50) * 50;
  const r = ok(await book({ pay: 'part' }));
  assert.equal(r.st, 'unpaid'); assert.equal(r.advDue, part);
  assert.equal((await board()).bookings.length, 1);
  const info = await rpc('stay_pay_info', { p_token: r.token }, 'service_role');
  assert.deepEqual([info.kind, info.amount, info.slug], ['advance', part, 'panch']);
  assert.ok((await rpc('stay_pay_info', { p_token: r.token })).ERROR, 'a browser cannot ask or write payments');
  assert.ok((await rpc('stay_paid_online', { p_id: info.id, p_kind: 'advance', p_amount: part, p_ref: 'pay_x' })).ERROR);
  const pay = (id, amt, ref) => rpc('stay_paid_online', { p_id: id, p_kind: 'advance', p_amount: amt, p_ref: ref }, 'service_role');
  assert.deepEqual(await pay(info.id, part, 'pay_1'), { ok: true });
  assert.deepEqual(await pay(info.id, part, 'pay_1'), { ok: true, again: true });
  let b = await rpc('stay_booking', { p_token: r.token });
  assert.equal(b.st, 'booked'); assert.equal(b.bill.paid, part); assert.equal(b.bill.due, T - part);
  assert.equal(b.pays[0].ref, undefined, 'the guest sees no payment number');
  // Not paid in time: somebody else gets it, and the late money shows as "give back".
  const slow = ok(await book({ pay: 'all', rooms: ['202'] }));
  assert.equal(slow.advDue, T);
  await db.exec("update public.stay_bookings set hold_until = now() - interval '1 minute' where status = 'unpaid'");
  const quick = ok(await book({ rooms: ['202'], pay: 'desk' }));
  assert.equal(quick.st, 'booked');
  const late = await row((await one("select id from public.stay_bookings where token = $1", [slow.token])).id);
  assert.equal(late.status, 'cancelled');
  ok(await pay(late.id, T, 'pay_2'));
  b = await full(late.id);
  assert.equal(b.bill.back, T); assert.match(b.news, /too late, the room was taken/);
  // Late, but the room is still free: the booking stands.
  const third = ok(await book({ pay: 'part', from: day(9), to: day(10), total: priceOf(['dlx'], 9, 10) }));
  await db.exec("update public.stay_bookings set hold_until = now() - interval '1 minute' where status = 'unpaid'"); await board();
  const tid = (await one('select id from public.stay_bookings where token = $1', [third.token])).id;
  assert.equal((await row(tid)).status, 'cancelled');
  ok(await pay(tid, third.advDue, 'pay_3'));
  assert.equal((await row(tid)).status, 'booked');
  assert.equal((await one('select count(*)::int as n from public.stay_nights where booking_id = $1', [tid])).n, 1);
  // "Pay at the hotel" only when the hotel allows it.
  await setCfg({ stay: { atHotel: false } });
  assert.equal(ok(await book({ rooms: ['101'], total: priceOf(['std'], 3, 5) })).st, 'unpaid');
});

test('the guest cancels: early gets everything back, late leaves the first part', async () => {
  await online(true);
  const T = priceOf(['dlx'], 3, 5);
  const paid = async (over = {}) => { const r = ok(await book({ pay: 'all', ...over })); const id = (await one('select id from public.stay_bookings where token = $1', [r.token])).id; await rpc('stay_paid_online', { p_id: id, p_kind: 'advance', p_amount: r.advDue, p_ref: `pay_${id.slice(0, 8)}` }, 'service_role'); return { ...r, id }; };
  const a = await paid();
  assert.equal((await rpc('stay_booking', { p_token: a.token })).keep, 0);
  let g = ok(await change(a.token, 'cancel', { why: 'Plan changed' }));
  assert.equal(g.st, 'cancelled'); assert.equal(g.bill.back, T); assert.equal(g.bill.total, 0);
  assert.match((await full(a.id)).news, /Give back/);
  assert.equal((await one('select count(*)::int as n from public.stay_nights')).n, 0, 'the room is free again');
  await set(a.id, 'money', { how: 'upi', amt: -T });
  assert.equal((await full(a.id)).bill.back, 0);
  // Tomorrow is too late for "free": the hotel keeps what it asked for as the first part.
  await setCfg({ stay: { cancel: 5 } });
  const b = await paid();
  await db.query('update public.stay_bookings set adv_due = 900 where id = $1', [b.id]);
  g = ok(await change(b.token, 'cancel'));
  assert.equal(g.bill.total, 900); assert.equal(g.bill.back, T - 900);
  const o = await one('select * from public.orders');
  assert.deepEqual([Number(o.total), o.status, o.paid, o.items[0].name], [900, 'delivered', true, 'Cancelled stay, advance kept']);
  assert.match((await change(b.token, 'cancel')).ERROR, /no longer be cancelled/);
});

test('check-in: the right day, a ready room, an ID without its number', async () => {
  const later = ok(await add({ from: day(1), to: day(2) })).added;
  assert.match((await set(later, 'in')).ERROR, /starts on/);
  const id = ok(await add({ rooms: ['102'] })).added;
  await own('stay_room', { p_room: '102', p_action: 'dirty' });
  assert.match((await set(id, 'in')).ERROR, /not cleaned/);
  await own('stay_room', { p_room: '102', p_action: 'clean' });
  ok(await set(id, 'in', { kyc: { t: 'Aadhaar', no: '1234 5678 9012' }, city: 'Satara', others: 'Meena Shinde' }));
  const b = await full(id);
  assert.equal(b.st, 'in'); assert.deepEqual(b.kyc, { t: 'Aadhaar', no: '9012' }); assert.equal(b.others, 'Meena Shinde');
  assert.ok(!JSON.stringify(await row(id)).includes('5678'), 'the full number is written nowhere');
  const g = await rpc('stay_booking', { p_token: b.token });
  assert.equal(g.kyc, undefined); assert.equal(g.menu.length, 1); assert.equal(g.menu[0].room, '102');
  assert.match((await set(id, 'in')).ERROR, /not waiting/);
  assert.match((await set(id, 'cancel')).ERROR, /Use check out/);
  ok(await set(id, 'notin')); assert.equal((await full(id)).st, 'booked');
  // Somebody who was here before the hotel started with this.
  const old = ok(await add({ rooms: ['103'], from: day(-4), to: day(1), in: true })).added;
  assert.equal((await full(old)).bill.lines[0].n, 5);
  assert.match((await add({ rooms: ['202'], from: day(-4), to: day(1) })).ERROR, /already over/);
});

test('food from the room is on the bill, and check-out settles all of it', async () => {
  const id = ok(await add({ in: true, pay: { how: 'cash', amt: 1000 } })).added;
  const b0 = await full(id);
  const { menu } = await rpc('stay_booking', { p_token: b0.token });
  const table = await one('select * from public.dine_tables where code = $1', [menu[0].code]);
  assert.deepEqual([table.label, table.kind], ['101', 'room']);
  await own('dine_staff_order', { p_table_id: table.id, p_items: [{ id: 'thali', qty: 2 }, { id: 'tea', qty: 2 }], p_note: null, p_name: null, p_phone: null });
  let b = await full(id); const room = priceOf(['std'], 0, 2);
  assert.equal(b.bill.food, 400); assert.equal(b.bill.total, room + 400); assert.equal(b.bill.due, room + 400 - 1000);
  assert.match(b.bill.lines.at(-1).t, /Veg thali x 2/);
  assert.match((await set(id, 'out')).ERROR, /How did they pay the last/);
  assert.match((await set(id, 'out', { how: 'upi', amt: 5 })).ERROR, /bill has changed/);
  // An order nobody said yes to yet stops the check-out.
  await db.exec("update public.dine_rounds set created_at = created_at - interval '1 minute'");
  ok(await rpc('dine_order', { p_slug: 'panch', p_code: menu[0].code, p_items: [{ id: 'poha', qty: 1 }], p_note: null, p_name: 'Vijay', p_phone: '9811112222' }));
  b = await full(id); assert.equal(b.bill.food, 400, 'what nobody said yes to is not on the bill'); assert.equal(b.bill.lines.at(-1).wait, 1);
  const wait = await set(id, 'out', { how: 'upi' }); assert.match(wait.ERROR, /waiting for your OK/); assert.equal(wait.detail, 'food');
  await db.exec("update public.dine_rounds set status = 'cancelled' where status = 'held'");
  b = (ok(await set(id, 'out', { how: 'upi', amt: room + 400 - 1000 }))).bookings.find((x) => x.id === id);
  assert.equal(b.st, 'out'); assert.equal(b.bill.due, 0); assert.equal(b.bill.total, room + 400);
  const orders = (await db.query('select * from public.orders order by total')).rows;
  assert.deepEqual(orders.map((o) => [Number(o.total), o.status, o.paid, o.payment_method]), [[400, 'delivered', true, 'upi'], [room, 'delivered', true, 'upi']]);
  const stay = orders[1];
  assert.match(stay.destination, /^Room 101 . Hotel stay$/); assert.equal(stay.notes, 'Stay 1001'); assert.equal(stay.items[0].name, 'Standard room');
  assert.equal(Number(stay.subtotal) + Number(stay.tax), Number(stay.total));
  assert.equal((await one("select status from public.dine_sessions where table_id = $1", [table.id])).status, 'closed');
  const after = await board();
  assert.deepEqual(after.rooms.map((x) => [x.r, x.st]), [['101', 'dirty']]);
  assert.deepEqual((await rpc('stay_shop', { p_slug: 'panch' })).taken, [], 'the rest of the nights are free again');
  // The guest gives stars: a verified review like every other order.
  const g = await rpc('stay_booking', { p_token: b.token }); assert.equal(g.canReview, true); assert.equal(g.menu.length, 0);
  assert.equal(ok(await change(b.token, 'review', { stars: 5, words: 'Clean room' })).stars, 5);
  assert.equal((await one('select count(*)::int as n from public.product_reviews')).n, 1);
});

test('leaving early, staying longer, paying later', async () => {
  // Early: only the nights they slept here, and the money that is too much.
  const a = ok(await add({ from: day(-1), to: day(3), in: true, pay: { how: 'upi', amt: 9000 } })).added;
  const slept = priceOf(['std'], -1, 0);
  let b = ok(await set(a, 'out', { bill: 'stayed', how: 'cash' })).bookings.find((x) => x.id === a);
  assert.equal(b.bill.total, slept); assert.equal(b.bill.back, 0); assert.deepEqual(b.pays.map((p) => p.amt), [9000, -(9000 - slept)]);
  assert.equal(b.to, today);
  // One more night, when it is free.
  const c = ok(await add({ rooms: ['102'], from: today, to: day(1), in: true })).added;
  ok(await add({ rooms: ['102'], from: day(2), to: day(3) }));
  ok(await set(c, 'dates', { to: day(2) }));
  assert.equal((await full(c)).bill.total, priceOf(['std'], 0, 2));
  const x = await set(c, 'dates', { to: day(3) }); assert.match(x.ERROR, /Room 102 is taken/); assert.equal(x.detail, 'taken');
  // Their company pays later: no order until the money is there.
  b = ok(await set(c, 'out', { later: true })).bookings.find((q) => q.id === c);
  assert.equal(b.later, true); assert.equal(b.bill.due, priceOf(['std'], 0, 2));
  const n0 = (await one('select count(*)::int as n from public.orders')).n;
  assert.match((await set(c, 'money', { how: 'upi', amt: 99999 })).ERROR, /Only/);
  ok(await set(c, 'money', { how: 'upi', amt: b.bill.due }));
  b = await full(c); assert.equal(b.later, false); assert.equal(b.bill.due, 0);
  assert.equal((await one('select count(*)::int as n from public.orders')).n, n0 + 1);
});

test('another room: from today on, with the food bill and without a gap', async () => {
  const id = ok(await add({ rooms: ['101'], from: day(-1), to: day(2), in: true })).added;
  const t1 = await one("select id from public.dine_tables where label = '101' and active");
  await own('dine_staff_order', { p_table_id: t1.id, p_items: [{ id: 'tea', qty: 1 }], p_note: null, p_name: null, p_phone: null });
  ok(await set(id, 'move', { a: '101', b: '201' }));
  let b = await full(id);
  assert.deepEqual(b.rooms, ['201']); assert.equal(b.bill.food, 20, 'the food bill went with them');
  assert.equal(b.bill.room, priceOf(['std'], -1, 0) + priceOf(['dlx'], 0, 2));
  assert.deepEqual((await board()).rooms.map((x) => x.r), ['101']);
  // Same price in the better room.
  ok(await set(id, 'move', { a: '201', b: '305', keep: true }));
  b = await full(id); assert.equal(b.bill.room, priceOf(['std'], -1, 0) + priceOf(['dlx'], 0, 2));
  ok(await add({ rooms: ['102'], from: day(1), to: day(2) }));
  assert.match((await set(id, 'move', { a: '305', b: '102' })).ERROR, /taken on these days/);
  assert.match((await set(id, 'move', { a: '305', b: '201' })).ERROR, /not ready/);
  // A longer stay keeps the nights in the other rooms.
  ok(await set(id, 'dates', { to: day(3) }));
  assert.equal((await full(id)).nights.length, 4);
});

test('the front desk: extras, discount, money, wrong entries, a price of its own', async () => {
  const id = ok(await add({ rate: 1000, guests: 3 })).added;
  let b = await full(id); assert.equal(b.bill.total, 2000, 'an agreed price is the whole price');
  ok(await set(id, 'charge', { t: 'Laundry', amt: 150 })); ok(await set(id, 'charge', { t: 'Discount', amt: -200 }));
  b = await full(id); assert.equal(b.bill.total, 1950);
  assert.match((await set(id, 'charge', { t: 'Discount', amt: -5000 })).ERROR, /more than the bill/);
  ok(await set(id, 'uncharge', { id: 1 })); assert.equal((await full(id)).bill.total, 1800);
  ok(await set(id, 'money', { how: 'cash', amt: 500 })); ok(await set(id, 'money', { how: 'cash', amt: 5000 }));
  ok(await set(id, 'unmoney', { i: 1 }));
  assert.deepEqual((await full(id)).pays.map((p) => p.amt), [500]);
  assert.match((await set(id, 'money', { how: 'gold', amt: 5 })).ERROR, /Paid by/);
  ok(await set(id, 'dates', { from: day(4), to: day(7) }));
  assert.equal((await full(id)).bill.room, 3000 - 200, 'the agreed price holds for the new days too');
  ok(await set(id, 'cancel', { keep: 300, how: 'cash', why: 'Did not come' }));
  b = await full(id); assert.deepEqual([b.st, b.bill.total, b.bill.paid, b.bill.back], ['cancelled', 300, 300, 0]);
  // A travel site paid for it already.
  const m = ok(await add({ src: 'mmt', rooms: ['202'], to: day(1), rate: 1900, in: true, pay: { how: 'site', amt: 1900 } })).added;
  ok(await set(m, 'out'));
  const o = await one("select * from public.orders where notes = 'Stay ' || (select no from public.stay_bookings where id = $1)", [m]);
  assert.deepEqual([Number(o.total), o.payment_method, o.paid_via], [1900, 'online', 'seller']);
});

test('things a guest asks for, and paying by UPI without Razorpay', async () => {
  const r = ok(await book()); assert.equal(r.advDue, Math.ceil(priceOf(['dlx'], 3, 5) * 0.2 / 50) * 50, 'the first part by UPI');
  assert.match((await change(r.token, 'ask', { t: 'Fresh towels' })).ERROR, /in your room/);
  let g = ok(await change(r.token, 'said', { amt: r.advDue })); assert.equal(g.saidAmt, r.advDue); assert.equal(g.bill.paid, 0, 'only the hotel can say it came');
  const id = (await one('select id from public.stay_bookings where token = $1', [r.token])).id;
  ok(await set(id, 'got')); assert.equal((await full(id)).bill.paid, r.advDue);
  ok(await change(r.token, 'eta', { eta: 'After 8 pm' })); assert.match((await full(id)).news, /After 8 pm/);
  const alerts = await own('stay_alerts'); assert.equal(alerts.length, 1); assert.match(alerts[0].news, /After 8 pm/);
  ok(await set(id, 'seen')); assert.deepEqual(await own('stay_alerts'), []);
  const c = await full(ok(await add({ in: true })).added);
  g = ok(await change(c.token, 'ask', { t: 'Fresh towels' })); ok(await change(c.token, 'ask', { t: 'Fresh towels' }));
  assert.equal(g.asks.length, 1); assert.equal((await full(c.id)).asks.length, 1, 'asked twice is one');
  ok(await set(c.id, 'askdone', { k: 1 })); assert.ok((await full(c.id)).asks[0].done);
  ok(await change(c.token, 'leave', { t: 'at 10 am' })); assert.equal((await full(c.id)).leaveT, 'at 10 am');
  const pushes = (await db.query("select payload ->> 'title' as title from public.push_outbox order by id")).rows.map((x) => x.title).join('|');
  assert.match(pushes, /New booking/); assert.match(pushes, /Fresh towels/); assert.match(pushes, /wants the bill/);
});

test('a room can be shut, but not over a booking; a repair that is over opens it', async () => {
  ok(await add({ rooms: ['101'], from: day(3), to: day(4) }));
  assert.match((await own('stay_room', { p_room: '101', p_action: 'shut', p: { why: 'Paint' } })).ERROR, /booked for Vijay/);
  ok(await own('stay_room', { p_room: '101', p_action: 'shut', p: { why: 'Paint', till: day(2) } }));
  assert.match((await add({ rooms: ['101'], from: day(1), to: day(2) })).ERROR, /taken/);
  ok(await add({ rooms: ['101'], from: day(2), to: day(3) }));
  await db.query("update public.stay_rooms set till = $1", [today]);
  assert.deepEqual((await board()).rooms, []);
});

test('a guest who should have left blocks tonight, and the next one cannot check in over them', async () => {
  const id = ok(await add({ from: day(-3), to: today, in: true })).added;
  const next = ok(await add({ from: today, to: day(1) })).added;       // they are leaving today: tonight can be sold
  assert.match((await set(next, 'in')).ERROR, /still has a guest/);
  await db.query('delete from public.stay_bookings where id = $1', [next]);
  await db.query('update public.stay_bookings set to_d = $1 where id = $2', [day(-1), id]);
  assert.match((await add({ from: today, to: day(1) })).ERROR, /taken/);
  assert.deepEqual((await rpc('stay_shop', { p_slug: 'panch' })).taken, [{ r: '101', a: today, z: day(1) }]);
});

test('the register, the room cards, and a wrong PIN', async () => {
  const id = ok(await add({ in: true, kyc: { t: 'Passport', no: 'K7742' } })).added;
  const reg = await own('stay_register', { p_from: day(-1), p_to: day(1) });
  assert.equal(reg.length, 1); assert.equal(reg[0].id, id); assert.deepEqual(reg[0].kyc, { t: 'Passport', no: '7742' });
  // A dining table with the same name does not get in the way.
  await db.exec("insert into public.dine_tables (store_slug, label, kind, code) values ('panch', '305', 'table', 'zzzzzzz2')");
  const cards = await own('stay_cards');
  const names = (await db.query("select label from public.dine_tables where kind = 'room' and active order by label")).rows.map((x) => x.label);
  assert.ok(cards.made >= 1); assert.deepEqual(names, ['101', '102', '103', '201', '202', 'R 305'].filter((x) => names.includes(x))); assert.equal(names.length, 6);
  assert.equal((await own('stay_cards')).made, 0);
  for (const [fn, a] of [['stay_board', {}], ['stay_alerts', {}], ['stay_cards', {}], ['stay_register', { p_from: today, p_to: today }], ['stay_add', { p: {} }], ['stay_set', { p_id: id, p_action: 'out', p: {} }], ['stay_room', { p_room: '101', p_action: 'clean', p: {} }]]) {
    assert.equal((await rpc(fn, { p_slug: 'panch', p_hashed_pin: hash('0000'), ...a })).REFUSED, true, fn);
  }
  assert.match((await own('stay_set', { p_id: id, p_action: 'seen', p: {} }, 'dhaba')).ERROR, /not found/, 'another hotel cannot touch it');
  await assert.rejects(db.exec('set role anon; select * from public.stay_bookings'), /permission denied/); await db.exec('reset role');
});

test('a hotel whose plan ended long ago: the stay ends, no order row is written', async () => {
  const id = ok(await add({ in: true })).added;
  await setCfg({ plan: 'premium', planExpiresAt: '2025-01-01T00:00:00Z', planStage: 'paused' });
  const paused = (await one("select public.store_plan_paused(config) as p from public.stores where slug = 'panch'")).p;
  ok(await set(id, 'out', { how: 'cash' }));
  assert.equal((await one('select count(*)::int as n from public.orders')).n, paused ? 0 : 1);
});

test('undo takes the functions away and keeps the guests', { skip: Boolean(globalThis.LATER) }, async () => {
  ok(await add());
  await db.exec(read('hotel-rooms-ROLLBACK.sql'));
  assert.equal((await one("select count(*)::int as n from pg_proc where proname like 'stay\\_%'")).n, 0);
  assert.equal((await one('select count(*)::int as n from public.stay_bookings')).n, 1);
  await db.exec(read('hotel-rooms-forward.sql'));
  assert.equal((await board()).bookings.length, 1);
  assert.ok(HOTEL.stay.on);
});
