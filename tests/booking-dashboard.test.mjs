// A service shop's dashboard with bookings: which sections it gets, the words it
// uses, and what stays as it was for every other shop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { navGroups, sectionSubtitle, searchSuggestions } from '../src/utils/dashboardShell.js';
import { storeRoute, pocketlinkTarget } from '../src/utils/customDomainRoutes.js';
import { PAUSED_OPEN_TABS } from '../src/utils/planLadder.js';
import { uniqueSlug } from '../src/utils/slugify.js';
import { isBookingRow } from '../src/utils/booking.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const manage = read('src/pages/ManageStore.jsx');
const services = read('src/components/manage/booking/ServicesTab.jsx');
const orders = read('src/components/manage/OrdersTab.jsx');
const render = read('api/render.js');
const token = '11111111-2222-3333-4444-555555555555';

test('the menu puts bookings, calendar and team in the daily group', () => {
  const g = navGroups(['home', 'bookings', 'calendar', 'team', 'orders', 'payments', 'products', 'rules', 'settings'].map((key) => ({ key, label: key })));
  const keysOf = (title) => g.find((x) => x.title === title).items.map((t) => t.key);
  assert.deepEqual(keysOf('Run'), ['home', 'bookings', 'calendar', 'orders', 'payments', 'products', 'team']);
  assert.deepEqual(keysOf('Set up'), ['rules', 'settings']);
});

test('bookings, calendar and team only when the shop takes bookings; the choice for every service shop', () => {
  assert.match(manage, /\.\.\.\(booking \? \[\s+\{ key: 'bookings'[^\n]+\s+\.\.\.\(bookParts\.calendar \? \[\{ key: 'calendar'[^\n]+\s+\.\.\.\(bookParts\.quotes \? \[\{ key: 'quotes'[^\n]+\s+\.\.\.\(bookParts\.team \? \[\{ key: 'team'/);
  assert.match(manage, /\.\.\.\(isService \? \[\{ key: 'rules', label: booking \? 'Booking rules' : 'Take bookings'/);
  assert.match(manage, /enabled: pinVerified && booking,/);
  // Coupons work in a cart, and a booking has none.
  assert.match(manage, /\.\.\.\(booking \? \[\] : \[\{ key: 'offers'/);
});

test('words: a booking shop reads its own, every other shop keeps the old ones', () => {
  assert.equal(sectionSubtitle('bookings', { isService: true, booking: true }), 'Every booking, and what to do next');
  assert.equal(sectionSubtitle('orders', { isService: true, booking: true }), 'People who asked for a price');
  assert.notEqual(sectionSubtitle('orders', { isService: true }), sectionSubtitle('orders', { isService: true, booking: true }));
  assert.notEqual(sectionSubtitle('products', {}), sectionSubtitle('products', { booking: true }));
});

test('search finds the calendar by the words people use', () => {
  const tabs = [{ key: 'calendar', label: 'Calendar' }, { key: 'team', label: 'Team' }, { key: 'home', label: 'Home' }];
  const hit = (q) => JSON.stringify(searchSuggestions(q, { tabs }));
  assert.match(hit('slot'), /calendar/);
  assert.match(hit('staff'), /team/);
});

test('a paid booking counts in Stats but is not a price request', () => {
  assert.equal(isBookingRow({ status: 'delivered', notes: 'Booking 109' }), true);
  assert.equal(isBookingRow({ status: 'new', notes: 'Booking 109' }), false);
  assert.equal(isBookingRow({ status: 'delivered', notes: 'Booking 109 please call' }), false);
  assert.match(orders, /hideBookings \? rows\.filter\(\(o\) => !isBookingRow\(o\)\) : rows/);
  assert.match(orders, /hideBookings = false, leadWord = 'lead'/);
  assert.match(manage, /hideBookings=\{isService\}/);
});

test('a paused shop can still finish the bookings it has', () => {
  for (const k of ['orders', 'delivery', 'payments', 'bookings', 'calendar', 'quotes']) assert.ok(PAUSED_OPEN_TABS.includes(k), k);
});

test('a new service starts with everybody ticked, and Save is never stuck without a reason', () => {
  assert.match(services, /first\.id == null \|\| canDo\(w, \[String\(id\)\]\)/);
  assert.match(services, /Choose somebody, or customers cannot book it\./);
  const ok = /const ok = ([^\n]+)/.exec(services)[1];
  assert.doesNotMatch(ok, /who\.size/);
});

test('booking and work links belong to PocketLink, never to a shop', () => {
  for (const w of ['booking', 'work']) {
    assert.notEqual(uniqueSlug(w), w);
    assert.match(render, new RegExp(`'${w}'`));
    // On a shop's own domain the link goes to PocketLink's page.
    assert.equal(storeRoute(`/${w}/${token}`), null);
    assert.equal(pocketlinkTarget(`/${w}/${token}`, '', 'someshop'), `https://www.pocketlink.store/${w}/${token}`);
  }
});

test('a save that fails can be tried again, and never looks saved', () => {
  const rules = read('src/components/manage/booking/RulesTab.jsx');
  // The booking sections go back to what is stored.
  assert.match(manage, /const ok = await saveWith\(partial\);\n\s+if \(!ok\) setConfig\(\(prev\) => \(\{ \.\.\.prev, \.\.\.before \}\)\);/);
  assert.match(manage, /onSaveWith=\{saveBookingPart\}/);
  // The timer of an earlier "Saved" is stopped, or it would wipe the error.
  assert.match(manage, /async function persist\(source\) \{\n\s+clearTimeout\(saveTimerRef\.current\);/);
  // The bar is pinned to the screen: "sticky" does nothing inside the dashboard.
  assert.match(rules, /\{bar \? \(\n\s+<div className="fixed /);
  assert.doesNotMatch(rules, /sticky/);
  assert.match(rules, /'Try again'/);
});
