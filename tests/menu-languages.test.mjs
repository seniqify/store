// The hotel menu in six languages (2026-12-21): every guest sentence exists in
// every language, dish names follow the dish, and what a guest taps reaches the
// kitchen as a known word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  LANGS, TEXT, ASKS, shopLangs, fontHref, asksFor, cleanAsks, askWords, dishName, dishAbout, catName,
  hasNames, namesChecked, dishMatches, popularDishes, placeText, optionLine, serverText, badgeText, fill,
} from '../src/utils/menuText.js';
import { lineKey, orderPayload, mergedLines } from '../src/utils/dine.js';
import { kitchenCards } from '../src/utils/dineFlow.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r/g, '');
const flat = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${at}${k}.`) : [[at + k, v]]));

test('every language has every sentence, with the same gaps', () => {
  const en = new Map(flat(TEXT.en));
  const gaps = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(TEXT).sort(), LANGS.map((l) => l.code).sort());
  for (const l of LANGS) {
    const words = new Map(flat(TEXT[l.code]));
    assert.deepEqual([...words.keys()].sort(), [...en.keys()].sort(), l.en);
    for (const [k, v] of words) {
      assert.ok(String(v).trim(), `${l.en} ${k} is empty`);
      assert.equal(gaps(v), gaps(en.get(k)), `${l.en} ${k}`);
      if (l.code !== 'en' && k !== 'by.upi') assert.match(v, l.script, `${l.en} ${k} is not written in ${l.en}`);
    }
  }
});

test('no sentence borrows another script', () => {
  const others = { mr: /[\u0B80-\u0DFF\u0C00-\u0CFF]/, hi: /[\u0B80-\u0DFF\u0C00-\u0CFF]/, kn: /[\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F]/, te: /[\u0900-\u097F\u0B80-\u0BFF\u0C80-\u0CFF]/, ta: /[\u0900-\u097F\u0C00-\u0CFF]/ };
  for (const [code, re] of Object.entries(others)) {
    // The danda (।) is Devanagari and belongs only to Hindi.
    for (const [k, v] of flat(TEXT[code])) assert.doesNotMatch(v, re, `${code} ${k}`);
  }
});

test('a restaurant shows its own languages, or all six', () => {
  assert.equal(shopLangs({}).length, 6);
  assert.equal(shopLangs({ menuLangs: [] }).length, 6);
  assert.deepEqual(shopLangs({ menuLangs: ['en', 'mr', 'xx'] }), ['mr', 'en']);
  assert.match(fontHref('ta'), /Anek\+Latin.*Anek\+Tamil/);
  assert.doesNotMatch(fontHref('en'), /Tamil|Devanagari/);
});

test('names follow the dish: a renamed dish shows its own name again', () => {
  const p = { name: 'Special Veg Thali', names: { src: 'Special Veg Thali', mr: 'स्पेशल व्हेज थाळी', ta: 'ஸ்பெஷல் வெஜ் சாப்பாடு', hi: 'थाली', kn: 'ಊಟ', te: 'భోజనం', ok: true }, description: 'Rice', about: { src: 'Rice', mr: 'भात' } };
  assert.equal(dishName(p, 'ta'), 'ஸ்பெஷல் வெஜ் சாப்பாடு');
  assert.equal(dishName(p, 'en'), 'Special Veg Thali');
  assert.equal(dishAbout(p, 'mr'), 'भात');
  assert.equal(dishAbout(p, 'ta'), 'Rice');
  assert.equal(hasNames(p), true);
  assert.equal(namesChecked(p), true);
  const renamed = { ...p, name: 'Mini Thali' };
  assert.equal(dishName(renamed, 'ta'), 'Mini Thali');
  assert.equal(hasNames(renamed), false);
  assert.equal(namesChecked(renamed), false);
  assert.equal(catName({ id: 'a', label: 'Breads', names: { src: 'Breads', mr: 'रोटी, नान' } }, 'mr'), 'रोटी, नान');
  assert.equal(catName({ id: 'a', label: 'Breads' }, 'mr'), 'Breads');
  assert.equal(hasNames({ label: 'Breads', names: { src: 'Breads', mr: 'रोटी' } }, ['mr', 'en']), true);
});

test('search finds a dish in any language', () => {
  const p = { name: 'Chicken Biryani', names: { src: 'Chicken Biryani', ta: 'சிக்கன் பிரியாணி' } };
  assert.ok(dishMatches(p, 'பிரியாணி'));
  assert.ok(dishMatches(p, 'biry'));
  assert.ok(!dishMatches(p, 'dosa'));
});

test('how spicy is asked for curries, not for drinks, sweets or breads', () => {
  assert.equal(asksFor({ name: 'Dal Tadka' }, { label: 'Main course' }).spice, true);
  assert.equal(asksFor({ name: 'Steamed Momos' }, { label: 'Starters' }).spice, true);
  assert.equal(asksFor({ name: 'Paneer Steak' }, { label: 'Main course' }).spice, true);
  for (const [name, label] of [['Masala Chaas', 'Drinks'], ['Gulab Jamun', 'Desserts'], ['Butter Roti', 'Breads'], ['Garlic Naan', 'Main course'], ['Cold Coffee', 'Menu']]) {
    assert.deepEqual(asksFor({ name }, { label }), { spice: false, words: [] }, name);
  }
  assert.ok(!asksFor({ name: 'Chicken 65', foodType: 'nonveg' }, { label: 'Starters' }).words.includes('jain'));
  assert.ok(asksFor({ name: 'Paneer Tikka', foodType: 'veg' }, { label: 'Starters' }).words.includes('jain'));
  assert.equal(asksFor({ name: 'Dal Tadka', askKitchen: false }, { label: 'Main course' }).spice, false);
  assert.equal(asksFor({ name: 'Masala Papad', askKitchen: true }, { label: 'Starters' }).spice, true);
});

test('asks travel with the dish: own cart line, own kitchen line, one bill line', () => {
  assert.deepEqual(cleanAsks(['jain', 'less_spicy', 'free food']), ['less_spicy', 'jain']);
  assert.equal(lineKey(1, 'Half', []), '1::Half');                         // as before
  assert.notEqual(lineKey(1, '', [], ['jain']), lineKey(1, ''));
  assert.equal(lineKey(1, '', [], ['jain', 'no_onion']), lineKey(1, '', [], ['no_onion', 'jain']));
  assert.deepEqual(orderPayload([{ id: 1, qty: 2, asks: ['no_onion', 'x'] }, { id: 2, qty: 1, asks: [] }]), [{ id: 1, qty: 2, asks: ['no_onion'] }, { id: 2, qty: 1 }]);
  const item = { productId: '1', name: 'Dal', price: 100, qty: 1 };
  const { cards: [card] } = kitchenCards({ rounds: [{ id: 'r', table: '5', sentAt: '2026-12-21T10:00:00Z', items: [{ ...item, lid: 'a', st: 'new', asks: ['no_onion'] }] }] });
  assert.deepEqual(card.asks, ['no_onion']);
  assert.equal(mergedLines([{ status: 'new', items: [{ ...item, asks: ['jain'] }, item] }]).length, 1);
  assert.equal(askWords(['no_onion', 'less_spicy'], 'mr'), 'कमी तिखट · कांदा नको');
  assert.equal(askWords(['no_onion']), 'No onion');
});

test('the database knows exactly the same five asks', () => {
  const sql = read('supabase/hotel-asks-forward.sql');
  const list = /a\.ask in \(([^)]*)\)/.exec(sql)[1].match(/[a-z_]+/g);
  assert.deepEqual([...list].sort(), [...ASKS].sort());
  for (const l of LANGS) assert.deepEqual(Object.keys(TEXT[l.code].ask), ASKS);
});

test('"most ordered" is only said when it is true', () => {
  const p = (id, over = {}) => ({ id, name: `D${id}`, image: 'x', category: `c${id}`, ...over });
  const sold = { D1: 9, D2: 30, D3: 2 };
  const a = popularDishes([p(1), p(2), p(3)], (x) => sold[x.name]);
  assert.equal(a.real, true);
  assert.deepEqual(a.dishes.map((d) => d.id), [2, 1]);
  assert.equal(popularDishes([p(1), p(2)]).real, false);
  assert.deepEqual(popularDishes([p(1, { badge: 'Bestseller' }), p(2, { badge: 'Most ordered' }), p(3)]).dishes.map((d) => d.id), [1, 2]);
  assert.equal(popularDishes([p(1, { image: '' })]).dishes.length, 0);
});

test('small words and server messages in the guest language', () => {
  assert.equal(placeText(TEXT.hi, { label: 'G1' }), 'टेबल G1');
  assert.equal(placeText(TEXT.en, { label: '101', kind: 'room' }), 'Room 101');
  assert.equal(optionLine('Half, Boneless', 'mr'), 'हाफ, Boneless');
  assert.equal(optionLine('Half', 'en'), 'Half');
  assert.equal(badgeText('Bestseller', TEXT.mr), TEXT.mr.most);
  assert.equal(badgeText('Chef pick', TEXT.mr), 'Chef pick');
  assert.equal(fill('{a} {b}', { a: 1 }), '1 ');
  const dal = [{ name: 'Dal', names: { src: 'Dal', mr: 'डाळ' } }];
  assert.equal(serverText('Dal is sold out.', 'mr', dal), 'डाळ आत्ता उपलब्ध नाही.');
  assert.equal(serverText('That option of Dal is not available any more.', 'mr', dal), 'डाळ आत्ता उपलब्ध नाही.');
  assert.equal(serverText('Dal is sold out for today.', 'mr', dal), 'डाळ आत्ता उपलब्ध नाही.');
  assert.equal(serverText('Your order was just sent. Wait a few seconds to send more.', 'ta'), TEXT.ta.eWait);
  assert.equal(serverText('TypeError: Failed to fetch', 'kn'), TEXT.kn.eOther);
  assert.equal(serverText('Dal is sold out.', 'en', dal), 'Dal is sold out.');
});

test('every message dine_order can raise has a sentence in the other languages', () => {
  const sql = read('supabase/restaurant-forward.sql') + read('supabase/hotel-asks-forward.sql') + read('supabase/waiter-check-forward.sql');
  const from = (name) => { const i = sql.lastIndexOf(`create or replace function public.${name}(`); return sql.slice(i, sql.indexOf('$fn$;', i)); };
  const said = [...(from('dine_price_items') + from('dine_order') + from('dine_add_round') + from('dine_guest_round') + from('dine_ask')).matchAll(/raise exception '([^']+)'/g)].map((m) => m[1].replace('%', 'Dal'));
  assert.ok(said.length >= 8, `${said.length} messages`);
  const unknown = said.filter((m) => serverText(m, 'mr') === TEXT.mr.eOther);
  assert.deepEqual(unknown.filter((m) => !/Add at least one dish|menu could not be found|unknown change/.test(m)), []);
});

// ── Manage › Menu › Menu languages ───────────────────────────────────────────
import { applyWritten, batchesOf, cleanWritten, namesToWrite, withChecked } from '../src/utils/menuNames.js';
import { addLine, dropLast, frontRound, safeBrand } from '../src/utils/dineCart.js';

const MENU = {
  categories: [{ id: 'all', label: 'All' }, { id: 'm', label: 'Mains' }],
  products: [{ id: 1, name: 'Dal', category: 'm', price: 100, description: 'Yellow lentils' }, { id: 2, name: 'Roti', category: 'm', price: 20 }],
};
const all = (mr) => ({ mr, hi: 'दाल', kn: 'ದಾಲ್', te: 'దాల్', ta: 'தால்' });
const CODES = ['mr', 'hi', 'kn', 'te', 'ta', 'en'];

test('names are written once, and again only after a rename or a new language', () => {
  assert.deepEqual(namesToWrite(MENU, CODES).map((x) => x.id), ['c:m', 'd:1', 'd:2']);
  assert.deepEqual(namesToWrite(MENU, ['en']).length, 3, 'an English menu still needs its source marked');
  const written = { 'c:m': { names: all('मेन'), about: {} }, 'd:1': { names: { ...all('डाळ'), en: 'Dal' }, about: all('पिवळी डाळ') }, 'd:2': { names: all('रोटी'), about: {} } };
  const done = { ...MENU, ...applyWritten(MENU, written, CODES) };
  assert.deepEqual(namesToWrite(done, CODES), []);
  assert.equal(done.products[0].names.src, 'Dal');
  assert.equal(done.products[0].names.en, undefined, 'the same English name is not stored twice');
  assert.equal(done.products[0].names.ok, false, 'the owner has not read it yet');
  assert.equal(done.products[0].about.mr, 'पिवळी डाळ');
  assert.equal(done.categories[0], MENU.categories[0], '"All" is not a category guests see');
  const renamed = { ...done, products: [{ ...done.products[0], name: 'Dal Fry' }, done.products[1]] };
  assert.deepEqual(namesToWrite(renamed, CODES).map((x) => x.id), ['d:1']);
  assert.deepEqual(namesToWrite({ ...done, products: [{ ...done.products[0], description: 'New' }] }, CODES).map((x) => x.id), ['d:1']);
});

test('names the owner corrected are never written over', () => {
  const mine = withChecked(MENU.products[0], { names: { ...all('  वरण '), src: 'x', ok: false }, about: {} }, 'Dal');
  assert.deepEqual(mine.names, { ...all('वरण'), src: 'Dal', ok: true });
  assert.equal(mine.about, undefined);
  // Its description still needs writing; the corrected names stay.
  const after = applyWritten({ products: [mine] }, { 'd:1': { names: all('डाळ'), about: all('पिवळी डाळ') } }, CODES).products[0];
  assert.equal(after.names.mr, 'वरण');
  assert.equal(after.names.ok, true);
  assert.equal(after.about.mr, 'पिवळी डाळ');
});

test('what the writer sends back is made safe to show', () => {
  const w = cleanWritten({ names: { mr: ' डाळ\n तडका ', hi: 'Dal', kn: '', te: 5, ta: 'x'.repeat(500), en: 'Dal' }, about: null }, CODES);
  assert.deepEqual(w, { names: { mr: 'डाळ तडका', en: 'Dal' }, about: {} });
  assert.deepEqual(cleanWritten({ names: { ta: 'தால்', mr: 'डाळ' } }, ['mr']).names, { mr: 'डाळ' });
  assert.deepEqual(batchesOf([1, 2, 3, 4, 5, 6, 7]).map((b) => b.length), [6, 1]);
});

test('api/menu-names checks the PIN, the shop type and the plan before it writes', () => {
  const src = read('api/menu-names.js');
  const at = (s) => { const i = src.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('await verifyOwnerPin(') < at('await loadStore(slug)'));
  assert.ok(at("config.businessType !== 'restaurant'") < at('new Anthropic({'));
  assert.ok(at('!isPaid(config)') < at('new Anthropic({'));
  assert.match(src, /stop_reason === 'refusal'/);
  assert.match(read('vercel.json'), /"api\/menu-names\.js": \{ "maxDuration": 120 \}/);
});

test('the order being put together', () => {
  const dal = { id: 1, name: 'Dal', price: 100, foodType: 'veg' };
  let cart = addLine([], dal);
  cart = addLine(cart, dal, { asks: ['jain'], qty: 2 });
  cart = addLine(cart, dal);
  assert.deepEqual(cart.map((l) => [l.qty, l.asks]), [[2, []], [2, ['jain']]]);
  assert.deepEqual(dropLast(cart, 1).map((l) => l.qty), [2, 1], 'one less comes off the line added last');
  assert.equal(dropLast(dropLast(cart, 1), 1).length, 1);
  assert.equal(addLine(cart, dal, { qty: 99 })[0].qty, 50);
});

test('the status page puts the order still being made in front', () => {
  const r = (no, status) => ({ no, status });
  assert.equal(frontRound([r(1, 'cooking'), r(2, 'served')]).no, 1);
  assert.equal(frontRound([r(1, 'served'), r(2, 'new')]).no, 2);
  assert.equal(frontRound([r(1, 'served'), r(2, 'served'), r(3, 'cancelled')]).no, 2);
  assert.equal(frontRound([]), null);
});

test('white text can be read on every shop colour', () => {
  const lum = (hex) => { const f = (i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
  for (const c of ['#facc15', '#ffffff', '#22c55e', '#38bdf8', '#c2410c', '#000000']) assert.ok(1.05 / (lum(safeBrand(c)) + 0.05) >= 4.45, c);
  assert.equal(safeBrand('#9a3412'), '#9a3412', 'a dark colour stays as it is');
  assert.equal(safeBrand('nonsense'), '#9a3412');
});

test('the owner screen: names save with the menu, the dish keeps them on edit', () => {
  const manage = read('src/pages/ManageStore.jsx');
  assert.match(manage, /<MenuLanguages slug=\{businessSlug\} pin=\{storePin\}/);
  assert.match(manage, /\? mergeLiveStock\(\[\{ \.\.\.p, name:form\.name\.trim\(\)/, 'an edited dish keeps its other fields (names, about)');
  assert.match(manage, /askKitchen: form\.askKitchen \?\? undefined/);
});
