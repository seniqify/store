// The waiter's check, one kitchen card per dish and one paper slip per dish
// (24 December 2026; approved on the founder's test page). The database rules
// (supabase/waiter-check-*.sql) ran against a real Postgres, 156 checks; here
// are the screens' own rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cartFromRound, draftChanges, draftKept, draftOf, draftTotal, floorAlerts, floorKeys, guestChanges, guestStage, kitchenCards, kotLine,
  mmss, needsCheck, partFinder, placeCats, printedKeys, readyTables, slipsToPrint, whyKey, withOff, TAKE_OFF, CANCEL_ORDER, CANCEL_DISH, takenOver } from '../src/utils/dineFlow.js';
import { roundCart, stillHeld } from '../src/utils/dineCart.js';
import { dishAvailable, lineKey, orderPayload, tableState } from '../src/utils/dine.js';
import { LANGS, TEXT } from '../src/utils/menuText.js';
import { waiterManifest } from '../src/pwa/manifest.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const line = (lid, st, over = {}) => ({ lid, st, productId: lid, name: `Dish ${lid}`, price: 100, qty: 1, q0: over.qty ?? 1, ...over });
const round = (id, status, items, over = {}) => ({ id, no: 1, status, items, gone: [], createdAt: '2026-12-24T10:00:00Z', sentAt: status === 'held' ? null : '2026-12-24T10:01:00Z', autoSec: null, ...over });
const table = (label, rounds, over = {}) => ({ id: `t${label}`, label, kind: 'table', session: rounds ? { status: 'open', rounds } : null, ...over });

// ── Who has to act ───────────────────────────────────────────────────────────
test('what waits for a waiter: asks first, then dishes the kitchen cannot make, calls, new orders', () => {
  const tables = [
    table('1', [round('a', 'held', [line('1')])]),
    table('2', [round('b', 'held', [line('1')], { autoSec: 40 })]),
    table('3', [round('c', 'cooking', [line('1', 'new', { ask: { qty: 0, by: 'guest', at: 'x' } }), line('2', 'cooking', { ask: { qty: 1, by: 'guest', at: 'y' } })], { gone: [{ lid: '9', told: false, why: 'cant' }, { lid: '8', told: true }] })]),
    table('4', null, { waiterCalledAt: '2026-12-24T10:03:00Z' }),
  ];
  assert.deepEqual(floorAlerts(tables).map((a) => a.kind + a.table.label), ['ask3', 'ask3', 'cant3', 'waiter4', 'held1'], 'an order that goes by itself needs nobody');
  assert.equal(needsCheck({ status: 'held', autoSec: 0 }), false);
  assert.deepEqual(floorKeys(tables).waiting, ['ask-c-1', 'cant-c-9', 'waiter-t4', 'held-a'], 'a dish already cooking is the owner’s decision, so it does not ring the waiter');
  assert.equal(tableState(tables[0]), 'held');
  assert.notEqual(tableState(tables[1]), 'held');
});

test('ready dishes ring one by one, and say what is still cooking', () => {
  const [x] = readyTables([table('5', [round('a', 'cooking', [line('1', 'ready', { at: '2' }), line('2', 'cooking'), line('3', 'served')])])]);
  assert.deepEqual([x.dishes.map((d) => d.line.lid), x.more], [['1'], 1]);
  assert.deepEqual(floorKeys([x.table]).ready, ['ready-a-1']);
});

// ── The check ────────────────────────────────────────────────────────────────
test('the waiter sends only what is different', () => {
  const d = draftOf(round('a', 'held', [line('1', 'new', { qty: 5 }), line('2', 'new', { asks: ['jain'] }), line('3', 'new')], { rev: 7 }));
  assert.deepEqual(draftChanges(d), [], 'nothing changed: nothing to send');
  d.lines[0].qty = 1; d.lines[1].asks = ['jain', 'no_onion']; d.lines[2].why = 'Sold out';
  d.added.push({ id: 4, qty: 2, price: 50, variant: 'Half', extras: [], asks: [] });
  assert.deepEqual(draftChanges(d), [{ lid: '1', qty: 1 }, { lid: '2', asks: ['jain', 'no_onion'] }, { lid: '3', why: 'Sold out' }, { id: 4, qty: 2, variant: 'Half' }]);
  assert.equal(draftKept(d).length, 3);
  assert.equal(draftTotal(d), 100 + 100 + 100);
  assert.equal(d.rev, 7);
});

// ── The guest ────────────────────────────────────────────────────────────────
test('where an order is, from its dishes', () => {
  const s = (...st) => guestStage(round('a', 'cooking', st.map((x, i) => line(String(i), x))));
  assert.equal(guestStage(round('a', 'held', [line('1', 'new')])), 'held');
  assert.equal(s('new', 'new'), 'new');
  assert.equal(s('cooking', 'new'), 'cooking');
  assert.equal(s('ready', 'cooking', 'served'), 'ready', 'one dish on its way counts');
  assert.equal(s('served', 'served'), 'served');
  assert.equal(s('served', 'new'), 'cooking', 'the bar never goes back');
  assert.equal(s(), 'empty');
  assert.equal(guestStage(null), 'cancelled');
});

test('the guest is told what the restaurant changed, never what they asked for themselves', () => {
  const r = round('a', 'cooking', [line('1', 'new', { qty: 2, q0: 3 }), line('2', 'new', { added: true }), line('3', 'new')], { gone: [{ lid: '4', name: 'X', why: 'soldout' }, { lid: '5', name: 'Y', why: 'Guest asked', mine: true }] });
  assert.deepEqual(guestChanges(r).map((c) => [c.kind, c.line.lid, c.why]), [['off', '4', 'soldout'], ['qty', '1', undefined], ['add', '2', undefined]]);
  assert.deepEqual(guestChanges({ ...r, sentAt: null }), [], 'nothing to say before it is sent');
});

test('every reason a waiter taps has words for the guest, or is only for the staff', () => {
  for (const w of [...TAKE_OFF, 'soldout', 'cant']) assert.ok(TEXT.ta.why[whyKey(w)], w);
  assert.equal(whyKey('Kitchen is closed'), 'closed');
  assert.deepEqual([...CANCEL_ORDER, ...CANCEL_DISH].filter((w) => !whyKey(w)), ['Guest changed their mind', 'Nobody at this table', 'Wrong table']);
  for (const l of LANGS) assert.equal(TEXT[l.code].steps.length, 4, l.code);
});

test('a sent order goes back into the cart with its choices, to be changed', () => {
  const biryani = { id: 7, name: 'Biryani', price: 260, variants: { options: [{ name: 'Half', price: 160 }, { name: 'Half, no rice', price: 150 }] }, variantExtras: [{ label: 'Kind', options: [{ name: 'Boneless' }] }] };
  const r = round('a', 'held', [
    { lid: '1', productId: '7', name: 'Biryani', price: 160, qty: 2, variant: 'Half, Boneless', asks: ['jain'] },
    { lid: '2', productId: '7', name: 'Biryani', price: 150, qty: 1, variant: 'Half, no rice' },
    { lid: '3', productId: '99', name: 'Gone from the menu', price: 10, qty: 1 },
  ]);
  const cart = roundCart(r, [biryani]);
  assert.deepEqual(orderPayload(cart), [{ id: 7, qty: 2, variant: 'Half', extras: ['Boneless'], asks: ['jain'] }, { id: 7, qty: 1, variant: 'Half, no rice' }, { id: '99', qty: 1 }]);
  assert.equal(cart[0].key, lineKey(7, 'Half', ['Boneless'], ['jain']), 'tapping + in the menu adds to the same line');
  assert.equal(roundCart(round('b', 'held', [line('1'), line('1')]), [])[0].qty, 2, 'the same dish twice is one line');
  assert.equal(cartFromRound(null).length, 0);
  assert.equal(stillHeld({ session: { status: 'open', rounds: [r] } }, 'a'), true);
  assert.equal(stillHeld({ session: { status: 'open', rounds: [{ ...r, status: 'new' }] } }, 'a'), false);
  assert.equal(stillHeld({ session: null }, 'a'), false);
});

test('the guest’s page: a late answer never undoes a tap, and Undo counts down', () => {
  assert.deepEqual([mmss(45), mmss(125), mmss(-3)], ['0:45', '2:05', '0:00']);
  const page = read('src/pages/TablePage.jsx');
  assert.match(page, /if \(at !== turn\.current\) return d;/);
  assert.match(page, /setInterval\(tick, waiting \? 4000 : 10000\)/);
});

// ── The kitchen ──────────────────────────────────────────────────────────────
const KITCHEN = {
  parts: [{ id: 'hot', name: 'Hot', cats: ['mains'] }, { id: 'tandoor', name: 'Tandoor', cats: ['breads'] }],
  rounds: [
    { id: 'a', kot: 12, table: '5', kind: 'table', checkedBy: 'Ravi', sentAt: '2026-12-24T10:00:00Z', note: 'fast', items: [
      { lid: '1', productId: '1', name: 'Dal', qty: 2, st: 'new', no: 1, of: 3 }, { lid: '2', productId: '2', name: 'Naan', qty: 1, st: 'cooking', no: 2, of: 3, cut: 4 }, { lid: '3', productId: '3', name: 'Odd', qty: 1, st: 'served', no: 3, of: 3 }],
    stops: [{ lid: '4', productId: '2', name: 'Roti', qty: 2, no: 4, of: 4, why: 'Guest asked', at: '2026-12-24T10:05:00Z' }] },
  ],
  orders: [{ id: 'abcd1234', name: 'Rahul', destination: 'Takeaway', items: [{ name: 'Dal', qty: 1 }, { name: 'Gift', qty: 1, gift: true }, { name: 'Naan', qty: 2 }], lines: { 2: 'ready' }, createdAt: '2026-12-24T09:59:00Z' }],
  waiting: [{ table: '9', kind: 'table' }],
};
const MENU = [{ id: 1, name: 'Dal', category: 'mains' }, { id: 2, name: 'Naan', category: 'breads' }, { id: 3, name: 'Odd', category: 'nowhere' }];

test('one card per dish: table and online together, a served dish leaves', () => {
  const k = kitchenCards(KITCHEN, { products: MENU, now: Date.parse('2026-12-24T10:16:00Z') });
  assert.deepEqual(k.cards.map((c) => c.key), ['o-abcd1234-0', 'o-abcd1234-2', 'r-a-1', 'r-a-2']);
  assert.deepEqual(k.cards.map((c) => c.part), ['hot', 'tandoor', 'hot', 'tandoor'], 'an online dish has no id: its name finds the part');
  assert.deepEqual(k.cards.map((c) => c.late), [true, false, true, true], 'late after 15 minutes; a ready dish waits for a waiter, not for the cook');
  assert.equal(kotLine(k.cards[2]), 'KOT 12 · 1 of 3');
  assert.equal(kotLine(k.cards[0]), '#ABCD · 1 of 2', 'gifts are not cooked');
  assert.equal(k.cards[0].place, 'Takeaway · Rahul');
  assert.equal(k.cards[2].note, 'fast');
  assert.deepEqual(k.stops.map((s) => [s.key, s.why]), [['r-a-4', 'Guest asked']]);
  assert.deepEqual(k.waiting, ['Table 9']);
});

test('no dish is on nobody’s screen: a category nobody placed goes to the first part', () => {
  assert.equal(partFinder(MENU, KITCHEN.parts)({ productId: '3' }), 'hot');
  assert.equal(partFinder(MENU, [])({ productId: '1' }), '');
  assert.deepEqual(placeCats([{ id: 'a', cats: [] }, { id: 'b', cats: ['x'] }], [{ id: 'x' }, { id: 'y' }]).map((p) => p.cats), [['y'], ['x']]);
});

test('paper: one slip per dish once, CHANGED and CANCEL only for a slip that is on the rail', () => {
  const k = kitchenCards(KITCHEN, { products: MENU });
  const first = slipsToPrint(k, new Set());
  assert.deepEqual(first.map((s) => [s.slip, s.key]), [['new', 'o-abcd1234-0'], ['new', 'r-a-1'], ['new', 'r-a-2']], 'a ready dish and an unprinted cancel need no paper');
  const done = new Set(printedKeys(first));
  assert.deepEqual(slipsToPrint(k, done), [], 'nothing twice');
  const less = { ...k, cards: k.cards.map((c) => (c.key === 'r-a-1' ? { ...c, was: 2, qty: 1 } : c)) };
  assert.deepEqual(slipsToPrint(less, done).map((s) => [s.slip, s.slipKey]), [['cut', 'r-a-1-1']]);
  const off = { cards: [], stops: [{ key: 'r-a-1', part: 'hot' }] };
  assert.deepEqual(slipsToPrint(off, done).map((s) => [s.slip, s.slipKey]), [['cancel', 'r-a-1-x']]);
  assert.deepEqual(slipsToPrint(k, new Set(), 'tandoor').map((s) => s.key), ['r-a-2'], 'each part prints its own');
});

// ── Sold out for today ───────────────────────────────────────────────────────
test('sold out for today: no screen offers the dish, and the menu itself is not changed', () => {
  const menu = [{ id: 1 }, { id: 2 }];
  assert.deepEqual(withOff(menu, ['2']).map(dishAvailable), [true, false]);
  assert.equal(withOff(menu, []), menu);
  assert.equal(menu[1].inStock, undefined);
  const home = read('src/pages/Home.jsx');
  assert.match(home, /const products = withOff\(dineIn \? allProducts : \(allProducts \|\| \[\]\)\.filter\(\(p\) => !p\?\.bar\), offToday\);/);
});

// ── A wrong PIN ──────────────────────────────────────────────────────────────
test('a wrong PIN gets one answer in every restaurant function', () => {
  const sql = read('supabase/waiter-check-forward.sql');
  assert.match(sql, /set_config\('response\.status', '403', true\)/);
  assert.doesNotMatch(sql, /raise exception '(wrong|invalid|not allowed)[^']*pin/i);
  for (const f of ['src/pages/KitchenPage.jsx', 'src/pages/WaiterPage.jsx', 'src/hooks/useTableAlerts.js', 'src/components/manage/TablesTab.jsx', 'src/components/manage/OrdersTab.jsx']) {
    assert.match(read(f), /42501/, `${f} stops asking after a refusal`);
  }
});

test('the waiter page installs as its own app, without sales or settings on it', () => {
  const m = waiterManifest('swad', { businessName: 'Swad' });
  assert.deepEqual([m.scope, m.name], ['/swad/waiter', 'Waiter · Swad']);
  assert.match(read('src/App.jsx'), /path="\/:businessSlug\/waiter"/);
  assert.doesNotMatch(read('src/pages/WaiterPage.jsx'), /todayPaid|paidTotal|SalesTab/);
});

test('a waiter who opened the same order later is told who sent it', () => {
  const t = (round) => [{ label: '5', kind: 'table', session: { status: 'open', rounds: [round] } }];
  assert.equal(takenOver(t({ id: 'a', status: 'held' }), 'a'), '');
  assert.equal(takenOver(t({ id: 'a', status: 'new', checkedBy: 'Ravi' }), 'a'), 'Ravi already sent Table 5’s order to the kitchen.');
  assert.equal(takenOver(t({ id: 'a', status: 'cancelled' }), 'a'), 'Table 5: this order was cancelled.');
  assert.equal(takenOver([{ label: '5', session: null }], 'a'), 'This order was cancelled.');
  assert.equal(takenOver(t({ id: 'a', status: 'new' }), null), '');
});
