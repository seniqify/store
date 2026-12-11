// Restaurants / hotels (founder, 2026-12-11): "when selected dine in they cant order
// and although they order its still goes to delivery ... they can select table
// number or room number". Founder's answers: the first order from a picked place
// waits for a staff OK; rooms keep a running bill, paid at checkout.
// The SQL runs on local Postgres outside this suite (on top of restaurant-forward.sql).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeName, placeWord, placeGroups, cartToDineItems, kitchenTickets, billMessage } from '../src/utils/dine.js';
import { buildCartItem } from '../src/utils/variants.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('tables and rooms in words', () => {
  assert.equal(placeWord('room'), 'Room');
  assert.equal(placeWord('table'), 'Table');
  assert.equal(placeWord(undefined), 'Table', 'a place saved before rooms is a table');
  assert.equal(placeName({ label: '101', kind: 'room' }), 'Room 101');
  assert.equal(placeName({ label: '5' }), 'Table 5');
  assert.equal(placeName('G1', 'table'), 'Table G1');
});

test('the picker: tables by area first, then rooms', () => {
  const g = placeGroups([
    { id: 'r1', label: '101', area: 'Floor 1', kind: 'room' }, { id: 't1', label: '1', area: 'AC hall', kind: 'table' },
    { id: 't2', label: 'G1', area: 'Garden', kind: 'table' }, { id: 't3', label: '2', area: 'AC hall', kind: 'table' },
  ]);
  assert.deepEqual(g.map((x) => [x.kind, x.area, x.places.map((p) => p.label)]),
    [['table', 'AC hall', ['1', '2']], ['table', 'Garden', ['G1']], ['room', 'Floor 1', ['101']]]);
});

test('the shop cart becomes the kitchen order: dish, size, extras; free lines left out', () => {
  const biryani = { id: 3, name: 'Biryani', price: 200, variants: { label: 'Size', options: [{ name: 'Half', price: 150 }, { name: 'Full', price: 260 }] } };
  const pizza = { id: 'pz', name: 'Pizza', price: 300, variantExtras: [{ label: 'Cheese', options: [{ name: 'Normal' }, { name: 'Extra', addPrice: 40 }] }] };
  const tea = { id: 7, name: 'Tea', price: 20 };
  const cart = [
    { ...buildCartItem(biryani, 'Full', []), qty: 2 },
    { ...buildCartItem(pizza, null, ['Extra']), qty: 1 },
    { ...tea, qty: 3 },
    { ...tea, id: '7::free', qty: 1, free: true },
  ];
  assert.deepEqual(cartToDineItems(cart, [biryani, pizza, tea]), [
    { id: 3, qty: 2, variant: 'Full' },
    { id: 'pz', qty: 1, extras: ['Extra'] },
    { id: 7, qty: 3 },
  ]);
});

test('kitchen tickets and the WhatsApp bill say Room', () => {
  const t = kitchenTickets({ rounds: [{ id: 'a', no: 1, status: 'new', items: [], createdAt: new Date().toISOString(), table: '101', kind: 'room' }] });
  assert.equal(t[0].title, 'Room 101');
  assert.match(t[0].sub, /^Room service · order 1/);
  assert.equal(kitchenTickets({ rounds: [{ id: 'b', no: 2, status: 'new', items: [], createdAt: new Date().toISOString(), table: '5' }] })[0].title, 'Table 5');
  const m = billMessage({ shop: 'Swad', guest: 'Asha Rao', table: '101', kind: 'room', total: 1240, paid: false, link: 'https://x' });
  assert.match(m, /thank you for staying with Swad/);
  assert.match(m, /Your bill for Room 101: ₹1,240\./);
});

test('SQL: a picked order always waits, the main page never gets a code, undo word for word', () => {
  const fwd = read('supabase/hotel-dine-forward.sql');
  const places = fwd.slice(fwd.indexOf('function public.dine_places'), fwd.indexOf('function public.dine_order_pick'));
  assert.doesNotMatch(places, /t\.code/);
  assert.match(fwd, /set status = 'held', pick_token = v_token/);
  assert.match(fwd, /'code', case when r\.status in \('new', 'cooking', 'ready', 'served'\) and t\.active then t\.code end/);
  assert.match(fwd, /check \(kind in \('table', 'room'\)\)/);
  const back = read('supabase/hotel-dine-ROLLBACK.sql');
  const orig = read('supabase/restaurant-forward.sql').match(/create or replace function public\.dine_round_set\([\s\S]*?\n\$fn\$;\n/)[0];
  assert.ok(back.includes(orig), 'rollback has dine_round_set word for word');
  assert.match(read('supabase/restaurant-verify.sql'), /'dine_places', 'dine_order_pick', 'dine_pick_status'/);
});

test('screens: dine-in never reaches the delivery checkout; tables and rooms in setup', () => {
  const home = read('src/pages/Home.jsx');
  assert.match(home, /if \(dineIn\) \{\n\s+\/\/ Dine-in never uses the delivery checkout/);
  assert.match(home, /readOnly=\{dineIn && !dine\.ready\}/);
  assert.match(home, /ctaLabel=\{dineIn \? 'Send to kitchen' : 'Place Order'\}/);
  assert.match(home, /<DineSendSheet dine=\{dine\}/);
  const hook = read('src/hooks/useDineIn.js');
  assert.match(hook, /navigate\(`\/\$\{slug\}\/t\/\$\{tableKey\(r\.label, r\.code\)\}`\)/, 'after the OK the phone opens the place page');
  const setup = read('src/components/manage/DineSetup.jsx');
  assert.match(setup, /\['room', 'Rooms \(hotel\)'\]/);
  assert.match(setup, /kind: r\.kind, seats:/);
  assert.match(read('src/components/manage/TablesTab.jsx'), /picked on the shop page/);
});
