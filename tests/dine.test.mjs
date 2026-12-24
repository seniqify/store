// PocketLink Restaurant (founder, 2026-11-30: "ok start"): NFC table cards,
// table ordering, the kitchen screen, the table bill. The SQL is tested on
// local Postgres outside this suite (89 checks: pricing from the menu, the
// kitchen PIN, paying online and at the counter, clearing, moving, security).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  codeFromKey, tableKey, tableUrl, qrSrc, inr, gstHalves, cleanPhone, minutesSince, agoLabel, tableState, TABLE_LOOK,
  boardAlerts, boardSummary, areasOf, dishAvailable, menuSections, lineKey, cartTotals, mergedLines, orderPayload,
  kitchenTickets, KITCHEN_NEXT, KITCHEN_BUTTON, billMessage, waLink, instagramUrl, ROUND_LOOK,
  restaurantModes, restaurantDeliveryMode, defaultMode,
} from '../src/utils/dine.js';
import { NAV_GROUPS, navGroups, sectionSubtitle } from '../src/utils/dashboardShell.js';
import { uniqueSlug } from '../src/utils/slugify.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SQL = read('supabase/restaurant-forward.sql');
const SERVICE = read('src/utils/dineService.js');
const MANAGE = read('src/pages/ManageStore.jsx');
const APP = read('src/App.jsx');
const TABLE_PAGE = read('src/pages/TablePage.jsx');

test('table links: the secret code is all that counts; the table name is for people', () => {
  assert.equal(codeFromKey('5-k8f2m9xq'), 'k8f2m9xq');
  assert.equal(codeFromKey('G1-K8F2M9XQ'), 'k8f2m9xq', 'case does not matter');
  assert.equal(codeFromKey('k8f2m9xq'), 'k8f2m9xq');
  assert.equal(codeFromKey('family-room-k8f2m9xq'), 'k8f2m9xq');
  assert.equal(codeFromKey('5-k8f2m9x'), null, 'seven letters is not a code');
  assert.equal(codeFromKey('5-k8f2m9x0'), null, 'no 0, 1, i, l or o in codes');
  assert.equal(codeFromKey(''), null);
  assert.equal(tableKey('Table 5', 'k8f2m9xq'), 'table5-k8f2m9xq');
  assert.equal(tableKey('G-1', 'k8f2m9xq'), 'g1-k8f2m9xq');
  assert.equal(tableKey('', 'k8f2m9xq'), 'k8f2m9xq');
  assert.equal(tableUrl('swad', '5', 'k8f2m9xq'), 'https://www.pocketlink.store/swad/t/5-k8f2m9xq');
  assert.equal(codeFromKey(tableUrl('swad', 'AC 12', 'abcdefgh').split('/t/')[1]), 'abcdefgh');
  assert.match(qrSrc('https://x.y/a b'), /data=https%3A%2F%2Fx\.y%2Fa%20b$/);
});

test('the SQL code alphabet and the browser agree', () => {
  const alphabet = SQL.match(/a constant text := '([a-z0-9]+)'/)[1];
  assert.equal(alphabet, 'abcdefghjkmnpqrstuvwxyz23456789');
  for (const ch of alphabet) assert.equal(codeFromKey(`x-${ch.repeat(8)}`), ch.repeat(8), ch);
  for (const ch of '01ilo') assert.equal(codeFromKey(`x-${ch.repeat(8)}`), null, ch);
});

test('money: rupees the Indian way, GST split into CGST and SGST', () => {
  assert.equal(inr(1240), '₹1,240');
  assert.equal(inr(22.5), '₹22.50');
  assert.equal(inr(150000), '₹1,50,000');
  assert.deepEqual(gstHalves(45), [22.5, 22.5]);
  assert.deepEqual(gstHalves(105.5), [52.75, 52.75]);
  assert.deepEqual(gstHalves(0.05), [0.02, 0.03]);
});

test('phones: the same 10-digit rule as dine_phone', () => {
  assert.equal(cleanPhone('+91 98220 45118'), '9822045118');
  assert.equal(cleanPhone('09822045118'), '9822045118');
  assert.equal(cleanPhone('5822045118'), null);
  assert.equal(cleanPhone('12345'), null);
  assert.match(SQL, /\^\[6-9\]\[0-9\]\{9\}\$/);
});

test('time labels', () => {
  const now = Date.parse('2026-11-30T15:00:00Z');
  assert.equal(minutesSince('2026-11-30T14:28:00Z', now), 32);
  assert.equal(agoLabel('2026-11-30T14:59:40Z', now), 'just now');
  assert.equal(agoLabel('2026-11-30T14:28:00Z', now), '32 min');
  assert.equal(agoLabel('2026-11-30T13:10:00Z', now), '1 h 50 min');
});

const R = (status, extra = {}) => ({ id: `r-${status}-${Math.random()}`, status, items: [{ name: 'Thali', qty: 1, price: 220 }], createdAt: '2026-11-30T14:00:00Z', ...extra });
const T = (label, session, extra = {}) => ({ id: `t${label}`, label, area: '', session, ...extra });

test('table state: every state has a word, not just a colour', () => {
  assert.equal(tableState(T('1', null)), 'free');
  assert.equal(tableState(T('2', { status: 'open', rounds: [R('held')] })), 'held');
  assert.equal(tableState(T('3', { status: 'open', rounds: [R('served'), R('cooking')] })), 'cooking');
  assert.equal(tableState(T('4', { status: 'open', rounds: [R('served'), R('cancelled')] })), 'eating');
  assert.equal(tableState(T('5', { status: 'open', rounds: [R('served')] }, { billAskedAt: '2026-11-30T14:10:00Z' })), 'bill');
  assert.equal(tableState(T('6', { status: 'paid', rounds: [R('served')] })), 'paid');
  for (const [k, v] of Object.entries(TABLE_LOOK)) assert.ok(v.label && v.tile && v.pill, k);
  for (const [k, v] of Object.entries(ROUND_LOOK)) assert.ok(v.label && v.chip, k);
});

test('board: alerts newest first, summary counts', () => {
  const tables = [
    T('1', null, { waiterCalledAt: '2026-11-30T14:05:00Z' }),
    T('2', { status: 'open', total: 945, rounds: [R('held', { createdAt: '2026-11-30T14:09:00Z' })] }),
    T('3', { status: 'open', total: 1512, rounds: [R('served')] }, { billAskedAt: '2026-11-30T14:07:00Z' }),
    T('4', { status: 'paid', total: 300, rounds: [R('served')] }, { billAskedAt: '2026-11-30T14:01:00Z' }),
    T('5', { status: 'open', total: 600, rounds: [R('cooking')] }),
  ];
  const a = boardAlerts(tables);
  assert.deepEqual(a.map((x) => x.kind + x.table.label), ['held2', 'bill3', 'waiter1'], 'a paid table asks for nothing');
  const s = boardSummary(tables, { bills: 3, total: '2400' });
  assert.deepEqual(s, { busy: 3, open: 945 + 1512 + 600, cooking: 1, paidBills: 3, paidTotal: 2400 });
  assert.deepEqual(areasOf([{ area: 'AC' }, { area: '' }, { area: 'AC' }, { area: 'Garden' }]), ['AC', '', 'Garden']);
});

const PRODUCTS = [
  { id: 1, name: 'Paneer Tikka', price: 240, category: 'starters', foodType: 'veg', description: 'Char-grilled' },
  { id: 2, name: 'Chicken 65', price: 260, category: 'starters', foodType: 'nonveg' },
  { id: 3, name: 'Veg Thali', price: 220, category: 'mains', foodType: 'veg' },
  { id: 4, name: 'Soup', price: 90, category: 'gone', foodType: 'veg' },
  { id: 5, name: 'Cake', price: 100, category: 'desserts', stock: 0 },
  { id: 6, name: 'Lassi', price: 60, category: 'drinks', inStock: false },
];
const CATS = [{ id: 'all', label: 'All' }, { id: 'starters', label: 'Starters' }, { id: 'mains', label: 'Main course' }, { id: 'desserts', label: 'Desserts' }, { id: 'drinks', label: 'Drinks' }];

test('menu: sections in the shop order, unknown category under More, veg only, search', () => {
  const s = menuSections(PRODUCTS, CATS);
  assert.deepEqual(s.map((x) => x.name), ['Starters', 'Main course', 'Desserts', 'Drinks', 'More']);
  assert.deepEqual(menuSections(PRODUCTS, CATS, { vegOnly: true }).flatMap((x) => x.items.map((p) => p.id)), [1, 3, 4]);
  assert.deepEqual(menuSections(PRODUCTS, CATS, { cat: 'mains' }).map((x) => x.id), ['mains']);
  assert.deepEqual(menuSections(PRODUCTS, CATS, { query: 'grill' }).flatMap((x) => x.items.map((p) => p.id)), [1]);
  assert.deepEqual(menuSections(PRODUCTS, []).map((x) => x.name), ['Menu'], 'no categories: one Menu section');
  assert.equal(dishAvailable(PRODUCTS[0]), true);
  assert.equal(dishAvailable(PRODUCTS[4]), false, 'stock 0 is sold out');
  assert.equal(dishAvailable(PRODUCTS[5]), false, 'out of stock');
  assert.equal(dishAvailable({ stock: '' }), true, 'blank stock is not tracked');
});

test('the order sent to the server carries ids, quantities and options, never a price', () => {
  const cart = [
    { key: lineKey(1, '', []), id: 1, name: 'Paneer Tikka', price: 1, qty: 2 },
    { key: lineKey(7, 'Full', ['Extra']), id: 7, name: 'Biryani', price: 260, qty: 1, variant: 'Full', extras: ['Extra'] },
    { key: 'x', id: 9, name: 'Gone', price: 9, qty: 0 },
  ];
  assert.deepEqual(orderPayload(cart), [{ id: 1, qty: 2 }, { id: 7, qty: 1, variant: 'Full', extras: ['Extra'] }]);
  assert.ok(!JSON.stringify(orderPayload(cart)).includes('price'));
  assert.deepEqual(cartTotals(cart), { count: 3, subtotal: 262 });
  assert.notEqual(lineKey(7, 'Full', []), lineKey(7, 'Half', []));
  // The server prices it: dine_price_items reads stores.config.products.
  assert.match(SQL, /select s\.config -> 'products' into v_products from public\.stores s where s\.slug = p_slug/);
  assert.ok(!/p_items[^\n]*->> 'price'/.test(SQL), 'the SQL never reads a price from the request');
});

test('bill lines: accepted orders only, same dish merged, first-ordered first', () => {
  const rounds = [
    { status: 'served', items: [{ productId: '1', name: 'Tikka', price: 240, qty: 1 }, { productId: '3', name: 'Thali', price: 220, qty: 2 }] },
    { status: 'held', items: [{ productId: '9', name: 'Held', price: 50, qty: 1 }] },
    { status: 'cancelled', items: [{ productId: '1', name: 'Tikka', price: 240, qty: 5 }] },
    { status: 'cooking', items: [{ productId: '1', name: 'Tikka', price: 240, qty: 2 }] },
  ];
  assert.deepEqual(mergedLines(rounds).map((l) => [l.name, l.qty]), [['Tikka', 3], ['Thali', 2]]);
});

test('kitchen tickets: table and online orders together, oldest first, late after 20 minutes', () => {
  const now = Date.parse('2026-11-30T15:00:00Z');
  const t = kitchenTickets({
    rounds: [
      { id: 'a', no: 2, status: 'new', table: '5', items: [{ name: 'Gulab Jamun', qty: 2, productId: '9' }], createdAt: '2026-11-30T14:59:00Z' },
      { id: 'b', no: 1, status: 'cooking', table: '5', items: [{ name: 'Thali', qty: 2 }], note: 'less spicy', createdAt: '2026-11-30T14:32:00Z' },
      { id: 'c', no: 1, status: 'served', table: '2', items: [], createdAt: '2026-11-30T14:00:00Z' },
      { id: 'd', no: 1, status: 'ready', table: '9', byStaff: true, items: [], createdAt: '2026-11-30T14:10:00Z' },
    ],
    orders: [{ id: 'abcd1234', name: 'Rahul', paymentMethod: 'cod', kitchen: 'new', items: [{ name: 'Biryani', qty: 1 }, { name: 'Free gift', qty: 1, gift: true }], createdAt: '2026-11-30T14:57:00Z' }],
  }, now);
  assert.deepEqual(t.map((x) => x.key), ['r-d', 'r-b', 'o-abcd1234', 'r-a'], 'served orders leave; oldest first');
  assert.equal(t.find((x) => x.id === 'b').late, true);
  assert.equal(t.find((x) => x.id === 'd').late, false, 'ready is not late: it waits for a waiter');
  assert.equal(t.find((x) => x.id === 'd').sub, 'Dine-in · order 1 · waiter');
  const online = t.find((x) => x.kind === 'online');
  assert.equal(online.title, 'Delivery #ABCD');
  assert.equal(online.sub, 'Rahul · Cash on delivery');
  const pick = kitchenTickets({ orders: [{ id: 'ffff0000', name: 'Asha', paymentMethod: 'cod', destination: '🥡 Takeaway', items: [], createdAt: '2026-11-30T14:58:00Z' }] }, now)[0];
  assert.equal(pick.title, 'Takeaway #FFFF');
  assert.equal(pick.sub, 'Asha · Pay at the counter');
  assert.deepEqual(online.items.map((i) => i.name), ['Biryani'], 'gifts are not cooked');
  assert.equal(t.find((x) => x.id === 'a').items[0].productId, '9');
  assert.deepEqual(KITCHEN_NEXT, { new: 'cooking', cooking: 'ready', ready: 'served' });
  for (const k of Object.keys(KITCHEN_NEXT)) assert.ok(KITCHEN_BUTTON[k], k);
});

test('bill on WhatsApp from the shop\'s own WhatsApp; Instagram link', () => {
  const m = billMessage({ shop: 'Swad', guest: 'Rahul Deshmukh', table: '5', total: 945, paid: true, link: 'https://www.pocketlink.store/bill/abc' });
  assert.equal(m, 'Hi Rahul, thank you for dining at Swad.\nYour bill for Table 5: ₹945, paid.\nSee your bill: https://www.pocketlink.store/bill/abc');
  assert.equal(waLink('9822045118', 'a b'), 'https://wa.me/919822045118?text=a%20b');
  assert.equal(instagramUrl('@swad.solapur'), 'https://instagram.com/swad.solapur');
  assert.equal(instagramUrl(''), '');
});

test('every call in dineService matches a dine_* function and its argument names', () => {
  const fns = {};
  // hotel-dine-forward.sql (2026-12-11) adds dine_places, dine_order_pick, dine_pick_status;
  // hotel-fixes-forward.sql (2026-12-24) adds dine_alerts, dine_bill_fix.
  for (const m of (SQL + read('supabase/hotel-dine-forward.sql') + read('supabase/hotel-fixes-forward.sql')).matchAll(/create or replace function public\.(dine_[a-z_]+)\(([^)]*)\)/g)) {
    fns[m[1]] = m[2].split(',').map((a) => a.trim().split(/\s+/)[0]).filter(Boolean);
  }
  // One exported statement per call.
  const statements = SERVICE.split(/\nexport /).map((s) => s.split(/\n\n|\n\/\/|\nconst /)[0])
    .filter((s) => /(?:call|owner)\('dine_/.test(s));
  assert.ok(statements.length >= 18, `found ${statements.length} calls`);
  for (const st of statements) {
    const [, how, fn] = st.match(/(call|owner)\('(dine_[a-z_]+)'/);
    assert.ok(fns[fn], `${fn} exists in the SQL`);
    const keys = [...st.matchAll(/(p_[a-z_]+):/g)].map((x) => x[1]);
    const sent = how === 'owner' ? ['p_slug', 'p_hashed_pin', ...keys] : keys;
    assert.deepEqual([...sent].sort(), [...fns[fn]].sort(), fn);
  }
});

test('grants: the app may call the 18 functions, none of the helpers', () => {
  const granted = [...SQL.matchAll(/grant execute on function public\.(dine_[a-z_]+)\(/g)].map((m) => m[1]);
  assert.equal(new Set(granted).size, 18);
  for (const g of granted) assert.match(SQL, new RegExp(`revoke all on function public\\.${g}\\(`), g);
  for (const helper of ['dine_price_items', 'dine_bill_order', 'dine_add_round', 'dine_kitchen_ok', 'dine_sync_paid']) {
    assert.ok(!granted.includes(helper), helper);
    assert.match(SQL, new RegExp(`revoke all on function public\\.${helper}\\(`), helper);
  }
  // Every dine function is SECURITY DEFINER with a pinned search_path (dine_phone is plain SQL).
  const blocks = SQL.split('create or replace function public.').slice(1);
  for (const b of blocks) {
    const name = b.split('(')[0];
    assert.match(b.split('as $fn$')[0], /set search_path = public, pg_temp/, name);
    if (name !== 'dine_phone') assert.match(b.split('as $fn$')[0], /security definer/, name);
  }
  assert.match(SQL, /alter table public\.dine_sessions\s+enable row level security/);
});

test('the bill row goes through the orders guard, then becomes delivered; counter payments are marked paid', () => {
  const body = SQL.split('create or replace function public.dine_bill_order')[1].split('$fn$;')[0];
  assert.match(body, /p_method, v_notes, v_lines, v_count[\s\S]*'new'\);/, 'inserted as new, like every order');
  assert.match(body, /update public\.orders set status = 'delivered' where id = v_id;/);
  assert.match(body, /where id = v_id and paid is not true;/, 'a paid bill row is never rewritten');
  const paid = SQL.split('create or replace function public.dine_paid')[1].split('$fn$;')[0];
  // Production allows only razorpay, payment_link, seller, cod_delivery (orders_paid_via_known).
  assert.match(paid, /paid_via = 'seller'/);
  const allowed = read('supabase/payments-automation.sql').match(/orders_paid_via_known[\s\S]*?check \(paid_via is null or paid_via in \(([^)]*)\)\)/i);
  assert.ok(allowed, 'the constraint is in payments-automation.sql');
  assert.match(allowed[1], /'seller'/);
  assert.match(paid, /not in \('cash', 'upi', 'card'\)/);
});

test('Manage: a Tables section for restaurants only, in the Run group and the phone bar', () => {
  assert.match(MANAGE, /\.\.\.\(isRestaurant \? \[\{ key: 'tables', label: 'Tables', icon: UtensilsCrossed \}\] : \[\]\)/);
  assert.match(MANAGE, /tab === 'tables' && isRestaurant \?/);
  assert.match(MANAGE, /const bottomTabs = isRestaurant \? \[/);
  assert.ok(NAV_GROUPS[0].keys.includes('tables'));
  const g = navGroups([{ key: 'home' }, { key: 'tables' }, { key: 'orders' }]);
  assert.deepEqual(g[0].items.map((t) => t.key), ['home', 'tables', 'orders']);
  assert.deepEqual(navGroups([{ key: 'home' }, { key: 'orders' }])[0].items.map((t) => t.key), ['home', 'orders'], 'shops without tables are unchanged');
  assert.equal(sectionSubtitle('tables'), 'Table orders, kitchen and bills');
});

test('routes: the table page, the kitchen screen and the bill page', () => {
  assert.match(APP, /<Route path="\/:businessSlug\/t\/:tableKey" element=\{<ErrorBoundary><TablePage \/><\/ErrorBoundary>\} \/>/);
  assert.match(APP, /<Route path="\/:businessSlug\/kitchen" element=\{<ErrorBoundary><KitchenPage \/><\/ErrorBoundary>\} \/>/);
  assert.match(APP, /<Route path="\/bill\/:token"\s+element=\{<DineBill \/>\} \/>/);
  assert.ok(APP.indexOf('/:businessSlug/t/:tableKey') < APP.indexOf('path="/:businessSlug"'), 'before the shop route');
  assert.notEqual(uniqueSlug('Bill'), 'bill', 'no shop can take /bill');
});

test('restaurant main page: dine-in, takeaway, delivery; takeaway needs no address', () => {
  // A restaurant with no delivery setting offers both takeaway and delivery.
  assert.deepEqual(restaurantModes({ businessType: 'restaurant' }), ['dinein', 'takeaway', 'delivery']);
  assert.equal(restaurantDeliveryMode({ businessType: 'restaurant' }), 'both');
  assert.equal(restaurantDeliveryMode({ businessType: 'product' }), 'delivery', 'other shops unchanged');
  assert.deepEqual(restaurantModes({ businessType: 'restaurant', delivery: { mode: 'pickup' } }), ['dinein', 'takeaway']);
  assert.deepEqual(restaurantModes({ businessType: 'restaurant', delivery: { mode: 'delivery' } }), ['dinein', 'delivery']);
  assert.deepEqual(restaurantModes({ businessType: 'restaurant', category: 'Cloud Kitchen' }), ['takeaway', 'delivery'], 'no tables in a cloud kitchen');
  assert.deepEqual(restaurantModes({ businessType: 'restaurant', category: 'Tiffin & Mess' }), ['takeaway', 'delivery']);
  assert.deepEqual(restaurantModes({ businessType: 'restaurant', dineIn: false }), ['takeaway', 'delivery']);
  assert.equal(defaultMode(['dinein', 'takeaway', 'delivery']), 'delivery');
  assert.equal(defaultMode(['dinein', 'takeaway']), 'takeaway');
  assert.equal(defaultMode(['dinein']), 'dinein');

  const HOME = read('src/pages/Home.jsx');
  assert.match(HOME, /\{isRestaurant \? \(\s*<div lang=\{lang\} style=\{menuFont\}>\s*<RestaurantMenu/, 'restaurants get the menu list, not product cards');
  assert.match(HOME, /readOnly=\{dineIn\}/, 'dine-in: order from the table / room link (card or QR), 2026-12-11');
  assert.match(HOME, /fulfillment: m === 'takeaway' \? 'pickup' : 'delivery'/, 'the choice sets the checkout');
  assert.match(HOME, /\{!isRestaurant && mostLoved\.length > 3/);
  const FORM = read('src/components/form/CustomerDetailsForm.jsx');
  assert.match(FORM, /const dlvMode  = restaurantDeliveryMode\(config\);/);
  assert.match(FORM, /'💵 Pay at the counter'/);
  assert.match(FORM, /destination: isFood \? '🥡 Takeaway' : '🏪 Pickup'/);
});

test('the guest page shows a paid bill only on the phone that ordered or paid', () => {
  assert.match(TABLE_PAGE, /session\.status === 'paid' && mine\.includes\(session\.id\)/);
  assert.match(TABLE_PAGE, /remember\(d\?\.session\?\.id\)/);
  assert.match(TABLE_PAGE, /remember\(session\.id\);\n\s+const start = await dinePayStart/);
});
