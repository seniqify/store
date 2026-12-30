// What kind of order it is (24 December 2026): a restaurant saw tables,
// takeaways and deliveries as one list where nearly everything said "COD".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orderKind, isPickup, isTableBill, tablePaidBy, kindTabs, openTables } from '../src/utils/orderKind.js';
import { paymentChip, paymentShort, foodPill } from '../src/utils/orderCard.js';
import { collectedChannel, KIND_LABEL } from '../src/utils/paymentsLedger.js';
import { buildHisaab, hisaabCsv } from '../src/utils/hisaabMetrics.js';
import { buildStatement, statementCsv } from '../src/utils/salesStatement.js';
import { statementHtml } from '../src/utils/statementPdf.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const TABLE = 'Table 5 · Dine-in';
const ROOM = 'Room 101 · Room service';
const TAKE = '🥡 Takeaway';
const ADDR = 'Hotgi Road, Solapur - 413004';
let n = 0;
const order = (o) => ({ id: `00000000-0000-0000-0000-${String(n += 1).padStart(12, '0')}`, customer_name: 'Meena', customer_phone: '9822000033',
  destination: ADDR, payment_method: 'cod', status: 'new', paid: false, total: 270, items: [{ name: 'Poha', qty: 1, price: 270 }],
  created_at: '2026-12-24T06:00:00Z', ...o });
const bill = (by, o = {}) => order({ destination: TABLE, payment_method: by, status: 'delivered', paid: true, paid_at: '2026-12-24T07:00:00Z', paid_via: by === 'online' ? 'razorpay' : 'seller', ...o });
const given = (o) => order({ destination: TAKE, status: 'delivered', paid: true, paid_at: '2026-12-24T07:00:00Z', paid_via: 'cod_delivery', ...o });

test('the kind is read from how the order was made, and an address stays a delivery', () => {
  assert.deepEqual(orderKind({ destination: TABLE }), { key: 'table', group: 'table', label: 'Table 5' });
  assert.deepEqual(orderKind({ destination: ROOM }), { key: 'room', group: 'table', label: 'Room 101' });
  assert.deepEqual(orderKind({ destination: 'Table Garden 2 · Dine-in' }).label, 'Table Garden 2');
  assert.deepEqual(orderKind({ destination: TAKE }), { key: 'takeaway', group: 'takeaway', label: 'Takeaway' });
  assert.equal(orderKind({ destination: '🏪 Pickup' }).label, 'Pickup');
  for (const d of [ADDR, '', null, undefined, 'Near Pickup Point, MG Road, Pune', 'Table Land Society, Panchgani', 'Takeawayz Colony']) {
    assert.equal(orderKind({ destination: d }).key, 'delivery', String(d));
    assert.equal(isPickup({ destination: d }), false);
    assert.equal(isTableBill({ destination: d }), false);
  }
  assert.equal(orderKind(null).key, 'delivery');
  // A hotel: the bill of a guest, and somebody from outside who came for the spa or a boat ride.
  for (const [d, label] of [['Room 101 · Hotel stay', 'Room 101, stay'], ['Rooms 101, 102 · Hotel stay', 'Rooms 101, 102, stay'], ['Spa · Hotel stay', 'Spa'], ['Activities · Hotel stay', 'Activities']]) {
    assert.deepEqual(orderKind({ destination: d }), { key: 'stay', group: 'stay', label });
    assert.equal(isTableBill({ destination: d }), true, 'nothing is sent anywhere');
  }
  assert.equal(orderKind({ destination: 'Spa Road, near Hotel Stay Inn' }).key, 'delivery');
});

test('only a delivery says COD', () => {
  assert.equal(paymentChip(order()).text, 'COD · collect ₹270');
  assert.deepEqual(paymentChip(order({ destination: TAKE })), { tone: 'due', text: 'Pay at the counter · ₹270' });
  assert.deepEqual(paymentChip(given()), { tone: 'paid', text: 'Paid · at the counter' });
  for (const [by, word] of [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['online', 'Online']]) {
    assert.deepEqual(paymentChip(bill(by)), { tone: 'paid', text: `Paid · ${word}` });
    assert.equal(paymentShort(bill(by)), `Paid · ${word}`);
  }
  assert.equal(tablePaidBy(bill('cash', { paid_via: 'payment_link' })), 'Online');
  assert.deepEqual(paymentChip(bill('online', { paid: false, paid_via: null })), { tone: 'bad', text: 'Not paid' });
  assert.deepEqual([paymentShort(order()), paymentShort(order({ destination: TAKE })), paymentShort(given())], ['COD', 'Pay at the counter', 'Paid']);
});

test('a collected takeaway is picked up, a delivery is delivered', () => {
  assert.equal(foodPill(given()).label, 'Picked up');
  assert.equal(foodPill(bill('cash')).label, 'Served');
  assert.equal(foodPill(given({ destination: ADDR })), null, 'the usual "Delivered"');
});

test('the chips over the list count each kind, and hide a way of ordering that is not used', () => {
  const rows = [bill('cash'), bill('upi', { destination: ROOM }), order({ destination: TAKE }), order(), order()];
  assert.deepEqual(kindTabs(rows), [{ key: 'table', label: 'Tables & rooms', n: 2 }, { key: 'takeaway', label: 'Takeaway', n: 1 }, { key: 'delivery', label: 'Delivery', n: 2 }]);
  assert.deepEqual(kindTabs([bill('cash')], ['dinein', 'takeaway']).map((t) => t.label), ['Tables', 'Takeaway']);
  assert.deepEqual(kindTabs([order()], ['dinein', 'takeaway']).map((t) => t.key), ['table', 'takeaway', 'delivery'], 'an old delivery is never hidden');
  assert.deepEqual(kindTabs(null, ['delivery']), [{ key: 'delivery', label: 'Delivery', n: 0 }]);
});

test('tables eating now: open ones with food, cancelled rounds left out', () => {
  const t = (label, session, more = {}) => ({ id: label, label, kind: 'table', session, ...more });
  const s = (o) => ({ status: 'open', guestName: 'Asha', openedAt: '2026-12-24T06:00:00Z', total: 620, rounds: [{ status: 'cooking', items: [{ qty: 2 }, { qty: 1 }] }, { status: 'cancelled', items: [{ qty: 9 }] }], ...o });
  const out = openTables({ tables: [t('5', s()), t('6', null), t('7', s({ status: 'paid' })), t('8', s({ rounds: [] })), t('101', s({ guestName: null }), { kind: 'room', billAskedAt: 'x' })] });
  assert.deepEqual(out.map((x) => [x.label, x.key, x.guest, x.dishes, x.total, x.billAsked]), [['Table 5', 'table', 'Asha', 3, 620, false], ['Room 101', 'room', '', 3, 620, true]]);
  assert.deepEqual(openTables(null), []);
});

test('money: a table and a takeaway are never called cash on delivery', () => {
  assert.equal(KIND_LABEL[collectedChannel(bill('cash'))], 'Paid at the table');
  assert.equal(KIND_LABEL[collectedChannel(bill('online'))], 'Paid online · Razorpay');
  assert.equal(KIND_LABEL[collectedChannel(given())], 'Paid at the counter');
  assert.equal(KIND_LABEL[collectedChannel(given({ destination: ADDR }))], 'COD collected on delivery');
  const orders = [bill('cash'), given(), order({ status: 'delivered', paid: true, paid_via: 'cod_delivery', paid_at: '2026-12-24T07:00:00Z' })];
  const now = Date.parse('2026-12-24T12:00:00Z');
  const csv = hisaabCsv({ hisaab: buildHisaab({ orders, now, month: '2026-12' }), orders });
  assert.deepEqual(csv.split('\r\n').filter((l) => l.includes(',Sale,')).map((l) => l.split(',')[3]), ['Cash at the table', 'At the counter', 'Cash on delivery']);
});

test('the sales statement: tables, takeaway and delivery apart, and a choice of one', () => {
  const orders = [bill('cash'), bill('upi', { destination: ROOM, total: 500 }), given(), order({ destination: TAKE }), order({ total: 100 })];
  const now = Date.parse('2026-12-24T12:00:00Z');
  const make = (kind) => buildStatement({ orders, from: '2026-12-01', to: '2026-12-24', now, kind });
  const st = make('all');
  assert.deepEqual(st.kinds, [{ key: 'table', label: 'Tables', count: 2, amount: 770 }, { key: 'takeaway', label: 'Takeaway', count: 2, amount: 540 }, { key: 'delivery', label: 'Delivery', count: 1, amount: 100 }]);
  assert.equal(st.kinds.reduce((s, k) => s + k.amount, 0), st.totals.sold);
  assert.deepEqual(st.rows.map((r) => [r.kindLabel, r.methodLabel, r.state]), [['Table 5', 'Cash at the table', 'paid'], ['Room 101', 'UPI at the table', 'paid'],
    ['Takeaway', 'At the counter', 'paid'], ['Takeaway', 'At the counter', 'not_paid'], ['Delivery', 'Cash on delivery', 'not_sent']]);
  assert.deepEqual(['table', 'takeaway', 'delivery'].map((k) => make(k).totals.count), [2, 2, 1]);
  const csv = statementCsv(st, { food: true }).split('\r\n');
  assert.equal(csv[0].replace('\ufeff', '').split(',')[3], 'Order type');
  assert.equal(csv[1].split(',')[3], 'Table 5');
  assert.equal(csv[0].split(',').length, csv[1].split(',').length);
  assert.ok(!statementCsv(st).includes('Order type'), 'other shops keep their file');
  const html = statementHtml(st, { food: true });
  assert.match(html, /Tables, takeaway and delivery<\/h4>/);
  assert.match(statementHtml(make('takeaway'), { food: true }), /Showing <b>Takeaway only<\/b>/);
  assert.ok(!statementHtml(st).includes('Tables, takeaway and delivery'), 'other shops keep their page');
});

test('the screens use it', () => {
  const orders = read('src/components/manage/OrdersTab.jsx');
  assert.match(orders, /food && !shipOnly && kinds\.length > 1/);
  assert.match(orders, /\{kind && <OrderKindTag kind=\{kind\} \/>\}/);
  assert.match(orders, /\{orderIs && <OrderKindTag kind=\{orderIs\} big \/>\}/);
  assert.match(orders, /<TablesNow tables=\{tablesNow\.list\}/);
  assert.match(read('src/components/manage/HomeLatestOrders.jsx'), /food && <OrderKindTag kind=\{orderKind\(o\)\} \/>/);
  assert.match(read('src/components/manage/OverviewTab.jsx'), /food=\{isRestaurant\} kitchen=\{tableAlerts\?\.kitchen\}/);
  const slip = read('src/utils/deliverySlip.js');
  assert.match(slip, /pickup \? 'PAY AT THE COUNTER' : 'CASH ON DELIVERY'/);
  assert.match(read('src/utils/generateWhatsAppMessage.js'), /pickup && customerDetails\.paymentMethod === 'cod' \? 'At the counter'/);
});

test('phone alerts say Takeaway or Delivery; the SQL changes one function and nothing else', () => {
  const fwd = read('supabase/order-kind-alerts-forward.sql');
  assert.deepEqual([...fwd.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]), ['orders_push_events']);
  assert.doesNotMatch(fwd, /\b(drop|grant|revoke|alter|truncate|delete from)\b/i);
  assert.match(fwd, /set local lock_timeout = '3s'/);
  assert.match(fwd, /when v_pickup then 'Pay at the counter' else 'Cash on delivery' end/);
  const body = (s) => s.slice(s.indexOf('create or replace function public.orders_push_events'), s.indexOf('\n$fn$;'));
  assert.equal(body(read('supabase/order-kind-alerts-ROLLBACK.sql')), body(read('supabase/hotel-fixes-forward.sql').slice(read('supabase/hotel-fixes-forward.sql').indexOf('create or replace function public.orders_push_events'))));
});
