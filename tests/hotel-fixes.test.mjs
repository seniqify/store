// The restaurant part after the audit of 24 December 2026: a table that calls or
// orders rings everywhere, the waiter button tells the truth, food is not a
// parcel, and the main page's menu speaks the guest's language. The database
// side (supabase/hotel-fixes-*.sql) is read here as text; its rules were run
// against a real Postgres before going live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alertKeys, alertWords, cleanAlerts, freshAlerts, ringAgain, waitedFor, EMPTY } from '../src/utils/tableAlerts.js';
import { sendsParcels, waiterButton, waiterState } from '../src/utils/dine.js';
import { kitchenButton, kitchenCards } from '../src/utils/dineFlow.js';
import { foodPill, foodSteps, isPickup, isTableBill, nextStep, withKitchen } from '../src/utils/orderCard.js';
import { setupSteps } from '../src/utils/shopSetup.js';
import { buildTimeline } from '../src/utils/orderTimeline.js';
import { TEXT, serverText } from '../src/utils/menuText.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FWD = read('supabase/hotel-fixes-forward.sql');
const fn = (name) => { const i = FWD.indexOf(`create or replace function public.${name}(`); assert.ok(i >= 0, name); return FWD.slice(i, FWD.indexOf('create or replace function', i + 10) + 1 || undefined); };

// ── Ringing ──────────────────────────────────────────────────────────────────
const waiter = { key: 'w-1', kind: 'waiter', label: '5', place: 'table', sec: 10 };
const bill = { key: 'b-1', kind: 'bill', label: '101', place: 'room', total: 420, sec: 130 };
const placed = { key: 'r-1', label: '2', place: 'table', total: 300, items: '2 x Dal', sec: 5 };

test('a table that calls: what the owner reads', () => {
  assert.deepEqual(alertWords(waiter), { title: 'Table 5 is calling a waiter', detail: 'just now' });
  assert.deepEqual(alertWords(bill), { title: 'Room 101 wants the bill', detail: '₹420 · waiting 2 min' });
  assert.equal(alertWords(placed).title, 'Table 2 ordered · ₹300');
  assert.equal(waitedFor(59), 'just now');
});

test('opening Manage rings for people waiting now, not for old orders; then for everything new, once', () => {
  const d = cleanAlerts({ waiting: [waiter], orders: [placed] });
  assert.deepEqual(freshAlerts(null, d).map((a) => a.key), ['w-1']);
  const seen = alertKeys(d);
  assert.deepEqual(freshAlerts(seen, d), []);
  assert.deepEqual(freshAlerts(seen, cleanAlerts({ waiting: [waiter, bill], orders: [placed] })).map((a) => a.key), ['b-1']);
});

test('it rings again every 30 seconds, and gives up after 5 minutes', () => {
  assert.equal(ringAgain([waiter], 0, 29000), false);
  assert.equal(ringAgain([waiter], 0, 30000), true);
  assert.equal(ringAgain([{ ...waiter, sec: 301 }], 0, 30000), false);
  assert.equal(ringAgain([], 0, 30000), false);
});

test('a broken answer never breaks the page', () => {
  assert.equal(cleanAlerts(null), EMPTY);
  assert.deepEqual(cleanAlerts({ waiting: 'x', kitchen: 5 }), { waiting: [], orders: [], kitchen: {}, unsettled: 0 });
});

// ── The guest ────────────────────────────────────────────────────────────────
test('"A waiter is coming" only after somebody answered; three quiet minutes offer to call again', () => {
  assert.equal(waiterState({}), 'idle');
  assert.equal(waiterState({ waiterCalled: true, waiterCalledSec: 20 }), 'sent');
  assert.equal(waiterState({ waiterCalled: true, waiterCalledSec: 180 }), 'again');
  assert.equal(waiterState({ waiterCalled: false, waiterComing: true }), 'coming');
  assert.deepEqual(waiterButton('sent', TEXT.en), { on: true, label: 'Waiter called' });
  assert.deepEqual(waiterButton('coming', TEXT.en), { on: true, label: 'A waiter is coming' });
  assert.equal(waiterButton('again', TEXT.mr).label, TEXT.mr.waiterAgain);
});

test('no promise the system does not keep: the bill is not said to be sent by itself', () => {
  assert.match(TEXT.en.billWaSub, /The bill opens here when you pay, and the restaurant can send it on WhatsApp/);
});

test('"Only 2 left" reaches the guest in their language', () => {
  const dal = { name: 'Dal', names: { src: 'Dal', mr: 'डाळ' } };
  assert.equal(serverText('Only 2 left of Dal.', 'en'), 'Only 2 left of Dal.');
  assert.equal(serverText('Only 2 left of Dal.', 'mr', [dal]), 'डाळ: फक्त 2 शिल्लक.');
  assert.equal(serverText('Dal is sold out.', 'mr', [dal]), TEXT.mr.eOut.replace('{name}', 'डाळ'));
});

test('a bill that is not this phone\'s: the guest is told before ordering on it', () => {
  const page = read('src/pages/TablePage.jsx');
  assert.match(page, /const othersBill = liveSession && !edit && !mine\.includes\(liveSession\.id\) \? liveSession : null;/);
  assert.match(page, /t\.openBillSub/);
});

// ── The kitchen ──────────────────────────────────────────────────────────────
test('the kitchen button says who takes the food', () => {
  const items = [{ name: 'Dal', qty: 1 }];
  const { cards } = kitchenCards({ rounds: [{ id: 'r', items: [{ ...items[0], lid: 'x', st: 'ready' }], table: '4', kind: 'table', sentAt: '2026-12-24T10:00:00Z' }],
    orders: [
      { id: 'a', kitchen: 'ready', items, destination: 'Takeaway (pickup)', createdAt: '2026-12-24T10:00:00Z' },
      { id: 'b', kitchen: 'ready', items, destination: 'Hotgi Road, Solapur', createdAt: '2026-12-24T10:00:00Z' },
      { id: 'c', kitchen: 'new', items, destination: 'Hotgi Road, Solapur', createdAt: '2026-12-24T10:00:00Z' }] });
  const words = Object.fromEntries(cards.map((c) => [c.id, kitchenButton(c)]));
  assert.deepEqual(words, { r: 'Waiter took it', a: 'Given to the counter', b: 'Given to the delivery boy', c: 'Start' });
});

test('the kitchen screen: red bar without internet, a tap that failed comes back, sound asked for', () => {
  const k = read('src/pages/KitchenPage.jsx');
  assert.match(k, /No internet\. New orders are not coming in\./);
  assert.match(k, /setUnsaved\([\s\S]*?\}\n\s+turn\.current \+= 1;\n\s+load\(hash\);/, 'the real state is asked for again');
  assert.match(k, /Tap here to turn on the sound/);
});

// ── Orders in food words ─────────────────────────────────────────────────────
const order = (over = {}) => ({ id: 'o1', status: 'new', payment_method: 'cod', paid: false, total: 340, created_at: '2026-12-24T10:00:00Z', destination: 'Hotgi Road, Solapur', ...over });

test('the kitchen moves the order: cooking, ready, on the way; a takeaway waits at the counter', () => {
  const [cooking] = withKitchen([order()], { o1: 'cooking' });
  assert.deepEqual([cooking.status, foodPill(cooking).label], ['confirmed', 'Cooking']);
  assert.equal(withKitchen([order({ status: 'confirmed' })], { o1: 'served' })[0].status, 'dispatched');
  const [take] = withKitchen([order({ destination: 'Takeaway (pickup)' })], { o1: 'served' });
  assert.deepEqual([take.status, foodPill(take).label], ['confirmed', 'Ready at the counter']);
  assert.equal(foodPill(order()).label, 'In the kitchen');
  // Nothing goes back: a cancelled or delivered order stays as it is.
  assert.equal(withKitchen([order({ status: 'cancelled' })], { o1: 'cooking' })[0].status, 'cancelled');
});

test('a takeaway is a pickup, so "Mark picked up" is offered; a table bill is neither', () => {
  assert.ok(isPickup(order({ destination: 'Takeaway (pickup)' })));
  assert.ok(isPickup(order({ destination: 'Takeaway' })));
  assert.ok(isTableBill(order({ destination: 'Table 5 · Dine-in' })));
  assert.ok(isTableBill(order({ destination: 'Room 101 · Room service' })));
  assert.ok(!isTableBill(order()));
  assert.equal(foodSteps(order({ destination: 'Table 5 · Dine-in', status: 'delivered', paid: true })).map((s) => s.label).join(' > '), 'Ordered > Served > Paid');
  assert.ok(nextStep);
});

test('a restaurant without a courier has no parcels; one with a courier keeps everything', () => {
  assert.equal(sendsParcels({ businessType: 'restaurant' }), false);
  assert.equal(sendsParcels({ businessType: 'restaurant', shipping: { shadowfax: true } }), true);
  assert.equal(sendsParcels({ businessType: 'product' }), true);
  assert.deepEqual(setupSteps({ isRestaurant: true }).filter((s) => s.key === 'ship'), []);
  assert.ok(setupSteps({}).some((s) => s.key === 'ship'));
  assert.match(read('src/pages/ManageStore.jsx'), /<select value=\{mode\}/, 'the setting shows what the page really offers');
});

// ── The customer's order page ────────────────────────────────────────────────
const food = (over = {}) => ({ food: true, status: 'new', paymentMethod: 'cod', paid: false, total: 300, placedAt: '2026-12-24T10:00:00Z', takeaway: false, kitchen: null, awb: null, ...over });
const view = (o) => { const t = buildTimeline(o); return `${t.hero.title} | ${t.steps.map((s) => `${s.label}:${s.state}`).join(' ')}`; };

test('food on the order page: cooking, ready, out for delivery, delivered', () => {
  assert.equal(view(food()), 'Order placed | Order placed:done Cooking:todo Ready:todo Out for delivery:todo Delivered:todo');
  assert.equal(view(food({ kitchen: 'cooking' })), 'Being prepared | Order placed:done Cooking:now Ready:todo Out for delivery:todo Delivered:todo');
  assert.equal(view(food({ kitchen: 'ready', status: 'confirmed' })), 'Ready, leaving soon | Order placed:done Cooking:done Ready:now Out for delivery:todo Delivered:todo');
  assert.equal(view(food({ kitchen: 'served', status: 'dispatched' })), 'Out for delivery | Order placed:done Cooking:done Ready:done Out for delivery:now Delivered:todo');
  assert.equal(view(food({ status: 'delivered' })), 'Delivered | Order placed:done Cooking:done Ready:done Out for delivery:done Delivered:done');
});

test('a takeaway is collected at the counter, never "out for delivery"', () => {
  assert.equal(view(food({ takeaway: true, kitchen: 'ready' })), 'Your food is ready | Order placed:done Cooking:done Ready at the counter:now Picked up:todo');
  assert.equal(view(food({ takeaway: true, kitchen: 'served', status: 'confirmed' })), 'Your food is ready | Order placed:done Cooking:done Ready at the counter:now Picked up:todo');
});

test('an unpaid online order is not said to be cooking; other shops keep their own page', () => {
  assert.equal(buildTimeline(food({ paymentMethod: 'online' })).hero.title, 'Payment not received yet');
  assert.equal(buildTimeline({ status: 'new', paymentMethod: 'cod', confirmedAt: 'x' }).hero.title, 'Preparing your order');
  // A restaurant that ships a parcel by courier gets the parcel page.
  assert.equal(buildTimeline(food({ awb: 'SF1', shipmentStatus: 'In Transit' })).hero.title, 'On the way');
});

// ── The main page's menu ─────────────────────────────────────────────────────
test('the main page menu speaks the guest\'s language; the order keeps the kitchen\'s names', () => {
  const home = read('src/pages/Home.jsx');
  assert.match(home, /localStorage\.setItem\('pl_dine_lang'/, 'one choice, shared with the table page');
  assert.match(home, /shown=\{isRestaurant && lang !== 'en'/);
  const menu = read('src/components/store/RestaurantMenu.jsx');
  assert.match(menu, /onAdd\(buildCartItem\(p, null, \[\]\)\)/, 'the cart line is the dish itself, not its translation');
  assert.match(menu, /\{langs\.map\(\(c\) => <option/);
});

// ── The database ─────────────────────────────────────────────────────────────
test('SQL: the kitchen never sees an order nobody paid for', () => {
  const k = fn('dine_kitchen');
  assert.match(k, /coalesce\(o\.payment_method, ''\) <> 'online' or o\.paid is true or o\.payment_ref is not null/);
  assert.match(k, /coalesce\(o\.advance_due, 0\) > 0 and coalesce\(o\.advance_paid, 0\) <= 0 and o\.paid is not true/);
});

test('SQL: only the two PIN-checked functions are new to the browser', () => {
  for (const name of ['dine_alerts', 'dine_bill_fix']) assert.match(fn(name), /raise exception 'wrong PIN' using errcode = '42501'/, name);
  const granted = [...FWD.matchAll(/grant execute on function public\.([a-z_]+)\(/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(granted)].sort(), ['dine_alerts', 'dine_bill_fix']);
});

test('SQL: safe to paste twice, and refuses a database it does not know', () => {
  assert.match(FWD, /set local lock_timeout = '3s'|set lock_timeout = '3s'/);
  assert.match(FWD, /add column if not exists waiter_coming_at/);
  assert.match(FWD, /md5\(/);
});
