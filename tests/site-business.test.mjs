// The four business pages: each says only what that business really gets, at the
// price the checkout charges, and the parts to try add up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { sitePage, SITE_PATHS } from '../src/site/paths.mjs';
import { renderSite } from '../src/site/pages.mjs';
import { KINDS } from '../src/site/layout.mjs';
import { EN, MR } from '../src/site/home-text.mjs';
import * as play from '../src/site/play.mjs';
import { PACKAGES, BUSINESS_PACKAGES, packagesFor, fromPerMonthFor, FROM_PER_MONTH } from '../src/utils/planLimits.js';
import { rememberBusiness, pickedBusiness, forgetBusiness } from '../src/utils/pickedBusiness.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ASSETS = { css: '/a.css', js: '/a.js', playCss: '/b.css', playJs: '/b.js' };
const html = Object.fromEntries(['/', '/mr', '/pricing', '/about', ...KINDS.map((k) => k.href)].map((p) => [p, renderSite(p, ASSETS)]));
const words = (s) => s.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const pages = KINDS.map((k) => [k, html[k.href]]);

test('four businesses, each with its own page, menu line and sign-up', () => {
  assert.deepEqual(KINDS.map((k) => [k.id, k.href]), [['shop', '/shops'], ['restaurant', '/restaurants'], ['hotel', '/hotels'], ['service', '/services']]);
  for (const [k, page] of pages) {
    assert.ok(SITE_PATHS.includes(k.href));
    assert.ok(page.includes(`href="/start?for=${k.id}"`), `${k.id}: start`);
    assert.match(page, new RegExp(`data-callback="${k.href.slice(1)}"`), `${k.id}: call me`);
    for (const id of ['price', 'call']) assert.ok(page.includes(`id="${id}"`), `${k.id}: #${id}`);
    for (const home of [html['/'], html['/mr']]) assert.ok(home.includes(`href="${k.href}"`) && home.includes(`id="${k.id}"`), `${k.id} on the home page`);
    assert.ok(existsSync(new URL(`../public/site/business/dk-${k.id}.webp`, import.meta.url)));
  }
  assert.deepEqual(sitePage('/business'), { redirect: '/' });
  // The heads say different things: no page is a copy of another.
  assert.equal(new Set(pages.map(([, p]) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(p)[1])).size, 4);
});

test('every business shows the price the checkout charges', () => {
  const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
  assert.deepEqual(Object.keys(BUSINESS_PACKAGES), KINDS.map((k) => k.id));
  for (const [k, page] of pages) {
    // One Razorpay plan per package today. A new price for one business needs its
    // own plan in create-razorpay-subscription (and in the checkout) first.
    assert.deepEqual(packagesFor(k.id).map((p) => [p.key, p.price]), PACKAGES.map((p) => [p.key, p.price]), k.id);
    assert.equal(fromPerMonthFor(k.id), FROM_PER_MONTH);
    for (const p of packagesFor(k.id)) {
      assert.ok(words(page).includes(inr(p.price)), `${k.id}: ${p.label}`);
      for (const at of [page, html['/pricing']]) assert.ok(at.includes(`href="/plans?period=${p.key}&amp;for=${k.id}"`), `${k.id}: choose ${p.label}`);
    }
  }
  assert.equal(packagesFor('nope'), PACKAGES);
  assert.equal(packagesFor('constructor'), PACKAGES);
});

test('nothing is promised that the app does not do', () => {
  const said = Object.values(html).map(words).join(' ');
  for (const no of [/hourly|by the hour|per hour/i, /restaurant plan/i, /remind(?:s|er)[^.]{0,40}(?:appointment|booking)/i, /table (?:booking|reservation)/i, /unlimited/i, /booking\.com|airbnb|makemytrip|oyo\b|zomato|swiggy/i, /guaranteed?/i]) assert.doesNotMatch(said, no);
  // India Post is a sheet to upload, not a courier that is booked with a tap.
  assert.deepEqual(play.COURIERS.map((c) => c[0]), ['Delhivery', 'Shadowfax', 'My delivery boy']);
  // Booking messages of a service shop open in WhatsApp, ready to send.
  assert.match(words(html['/services']), /One tap sends the confirmation on WhatsApp/);
  assert.match(words(html['/hotels']), /Fixed or 24-hour check-out/);
});

test('every picture of every step is in the project', () => {
  const src = read('src/site/play.mjs');
  const drawn = [
    ...Object.keys(play.TRADE).flatMap((t) => { let x = play.shopStart(t); const a = [play.shelf(x), play.shopName(x)]; x = { ...x, cart: play.change({}, 0, 1) }; a.push(play.cart(x)); x = play.placed(x); a.push(play.ownerPhone(x)); return a; }),
    play.dishes(play.foodStart()), play.rooms(play.stayStart()),
    ...[EN, MR].flatMap((t) => play.DEMO.flatMap((_, k) => [0, 1, 2].map((s) => play.demoPhones(k, t.demo[k], t.play, s)))),
    ...Object.values(html),
  ].join('');
  const files = new Set([...drawn.matchAll(/\/site\/business\/[\w-]+\.(?:webp|svg)/g)].map((m) => m[0]));
  assert.ok(files.size > 50, String(files.size));
  for (const f of files) assert.ok(existsSync(new URL(`../public${f}`, import.meta.url)), f);
  assert.doesNotMatch(drawn, /undefined|NaN|\[object/);
  assert.doesNotMatch(src, /\b(?:699|1099|1499)\b/, 'a sample price that looks like an old PocketLink price');
});

test('shop: the basket adds up and the order reaches the owner', () => {
  let x = play.shopStart();
  assert.deepEqual(play.cartOf(x), { n: 0, sum: 0 });
  let cart = play.change({}, 0, 1); cart = play.change(cart, 0, 1); cart = play.change(cart, 2, 1);
  assert.deepEqual(play.cartOf({ ...x, cart }), { n: 3, sum: 1349 * 2 + 999 });
  assert.deepEqual(play.change(play.change({}, 1, 1), 1, -1), {});
  x = play.placed({ ...x, cart });
  assert.deepEqual([x.at, x.n, x.sum, x.cart], ['new', 3, 3697, {}]);
  assert.match(play.ownerPhone(x), /₹3,697/);
  assert.match(play.ownerPhone({ ...x, at: 'gone', by: 'Shadowfax' }), /Shadowfax/);
  for (const t of Object.values(play.TRADE)) for (const [, name, price, was] of t.items) assert.ok(was > price, name);
});

test('restaurant: one slip for each dish, gone when it is ready', () => {
  let x = play.foodStart();
  const before = x.slips.length;
  x = play.cooked({ ...x, cart: { 1: 2, 3: 1 } });
  assert.equal(x.slips.length, before + 2);
  assert.deepEqual(x.cart, {});
  assert.equal(new Set(x.slips.map((s) => s.id)).size, x.slips.length);
  const id = x.slips.at(-1).id;
  x = play.ready(x, id);
  assert.ok(!x.slips.some((s) => s.id === id) && x.slips.length === before + 1);
  assert.match(play.tableBill({ ...x, table: 2, paid: [2] }), /free/i);
  assert.equal(play.LANGS.length, 6);
  for (let lang = 0; lang < 6; lang++) assert.doesNotMatch(play.dishes({ ...x, lang }), /undefined/);
});

test('hotel: nights change the price, and a booked room gives up its key', () => {
  const x = { ...play.stayStart(), nights: 2, guests: 3 };
  assert.equal(play.nightsText(play.stayStart()), '1 night');
  assert.match(play.rooms(x), /₹5,600/);
  const y = { ...x, room: 1 };
  assert.match(play.keys(y), /given/);
  assert.doesNotMatch(play.keys(x), /class="key given/);
  assert.match(play.arrival(y), /₹5,600/);
  assert.match(play.arrival({ ...y, inside: true }), /inside/);
});

test('services: two people never get the same time, and every work has a free one', () => {
  for (const job of Object.keys(play.JOBS)) for (const work of [0, 1, 2]) {
    const x = play.pick(play.workStart(), { job, work, time: null });
    const free = play.TIMES.filter(([h]) => play.fits(x, h));
    assert.ok(free.length > 0, `${job} ${work}`);
    const mine = play.JOBS[job][2][work][2] / 60;
    for (const [h] of free) for (const [at, m] of play.busy(x)) assert.ok(h >= at + m / 60 || h + mine <= at, `${job} ${work}: ${h} meets ${at}`);
  }
  // A longer work that no longer fits lets go of the time.
  const x = play.workStart();
  const last = play.TIMES.findIndex(([h]) => h === 18);
  const long = play.JOBS.salon[2].findIndex((w) => w[2] >= 120);
  assert.equal(play.pick(play.pick(x, { work: 0, time: last }), { work: long }).time, null);
  assert.equal(play.quoteSum(x), 14300);
  assert.match(play.quote({ ...x, sent: true }), /₹14,300/);
});

test('the business picked on the website is kept for the sign-up', () => {
  const kept = new Map(), had = globalThis.sessionStorage;
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, writable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) } });
  try {
    assert.equal(pickedBusiness(), null);
    for (const bad of ['', '?for=', '?for=bank', '?for=constructor', '?period=yearly']) { rememberBusiness(bad); assert.equal(pickedBusiness(), null, bad); }
    const types = read('src/pages/Onboarding.jsx');
    for (const [id, type] of [['shop', 'product'], ['restaurant', 'restaurant'], ['hotel', 'restaurant'], ['service', 'service']]) {
      rememberBusiness(`?period=yearly&for=${id}`);
      assert.equal(pickedBusiness().type, type, id);
      assert.match(types, new RegExp(`THEME_BY_TYPE = \\{[^}]*\\b${type}: `), type);
    }
    rememberBusiness('?for=hotel');
    assert.equal(pickedBusiness().category, 'Lodge & Stay');
    rememberBusiness('');                                    // the next page has no ?for=
    assert.equal(pickedBusiness().category, 'Lodge & Stay');
    forgetBusiness();
    assert.equal(pickedBusiness(), null);
  } finally {
    if (had === undefined) delete globalThis.sessionStorage; else Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, writable: true, value: had });
  }
  // Without storage (private mode) the sign-up simply asks.
  assert.equal(pickedBusiness(), null);
  const cats = read('src/utils/businessCategories.js');
  assert.match(cats.slice(cats.indexOf('  restaurant: [')).split('\n  ],')[0], /'Lodge & Stay'/, 'the hotel category is one of the restaurant type');
});

test('pages with parts to try get the script for them; the others stay light', () => {
  for (const [path, page] of Object.entries(html)) assert.equal(page.includes('/b.js'), path !== '/about', path);
  // Everything a tap needs is on its page, so business.js never looks for a missing part.
  const js = read('src/site/business.js');
  for (const [guard, path] of [['shelf', '/shops'], ['dishes', '/restaurants'], ['rooms', '/hotels'], ['works', '/services'], ['demo', '/']]) {
    assert.ok(js.includes(`if ($('#${guard}'))`), guard);
    const from = js.indexOf(`if ($('#${guard}'))`), part = js.slice(from, js.indexOf('\n}\n', from));
    for (const [, id] of part.matchAll(/(?:\$|put|\bsee)\('#(\w+)'/g)) assert.ok(html[path].includes(`id="${id}"`), `${path}: #${id}`);
  }
});
