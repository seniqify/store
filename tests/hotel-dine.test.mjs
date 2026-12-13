// Restaurants / hotels (founder, 2026-12-11): "when selected dine in they cant order
// and although they order its still goes to delivery ... they can select table
// number or room number". Founder's answers: the first order from a picked place
// waits for a staff OK; rooms keep a running bill, paid at checkout.
// Then (same day): "why are you showing the customer this where they choose their
// table ... the link: the customer will directly order" -> no picker; orders come
// only from each table's / room's own link (hotel-link-only-forward.sql).
// The SQL runs on local Postgres outside this suite (on top of restaurant-forward.sql).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeName, placeWord, kitchenTickets, billMessage } from '../src/utils/dine.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('tables and rooms in words', () => {
  assert.equal(placeWord('room'), 'Room');
  assert.equal(placeWord('table'), 'Table');
  assert.equal(placeWord(undefined), 'Table', 'a place saved before rooms is a table');
  assert.equal(placeName({ label: '101', kind: 'room' }), 'Room 101');
  assert.equal(placeName({ label: '5' }), 'Table 5');
  assert.equal(placeName('G1', 'table'), 'Table G1');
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

test('link only: the pick functions go, a room bill reads Room service', () => {
  const fwd = read('supabase/hotel-link-only-forward.sql');
  for (const fn of ['dine_places(text)', 'dine_order_pick(text, uuid, jsonb, text, text, text)', 'dine_pick_status(text, text)']) {
    assert.ok(fwd.includes(`drop function if exists public.${fn};`), fn);
  }
  assert.match(fwd, /'Room ' \|\| v_label \|\| ' ' \|\| chr\(183\) \|\| ' Room service'/);
  const back = read('supabase/hotel-link-only-ROLLBACK.sql');
  const orig = read('supabase/restaurant-forward.sql').match(/create or replace function public\.dine_bill_order\([\s\S]*?\n\$fn\$;\n/)[0];
  assert.ok(back.includes(orig), 'rollback has dine_bill_order word for word');
  assert.match(back, /create or replace function public\.dine_order_pick\(/);
  assert.match(read('supabase/hotel-dine-verify.sql'), /or hotel-link-only removed them/);
});

test('screens: dine-in shows how to order from the card / QR, never the delivery checkout; rooms and links in setup', () => {
  const home = read('src/pages/Home.jsx');
  assert.match(home, /if \(dineIn\) \{\n\s+\/\/ Dine-in never uses the delivery checkout: dine-in orders come from the table \/ room link\./);
  assert.match(home, /readOnly=\{dineIn\}/);
  assert.match(home, /<ModeNote mode=\{mode\} primary=\{menuColor\} hint=\{dineIn && dineHint\} \/>/);
  assert.doesNotMatch(home, /DinePlaces|DineSendSheet|useDineIn/, 'no table picker for customers');
  assert.match(read('src/components/store/RestaurantMenu.jsx'), /Tap your phone on the card on your table or in your room, or scan its QR code\./);
  assert.doesNotMatch(read('src/utils/dineService.js'), /dine_places|dine_order_pick|dine_pick_status/);
  const setup = read('src/components/manage/DineSetup.jsx');
  assert.match(setup, /\['room', 'Rooms \(hotel\)'\]/);
  assert.match(setup, /Copy link/);
  assert.doesNotMatch(setup, /pick their table or room on your shop page/);
});
