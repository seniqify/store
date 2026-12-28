// The four business pages: each says only what that business really gets, at the
// price the checkout charges, and the parts to try add up. Each page is there in
// English and in Marathi, with the same lines in both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { sitePage, SITE_PATHS } from '../src/site/paths.mjs';
import { renderSite } from '../src/site/pages.mjs';
import { KINDS, kindHref } from '../src/site/layout.mjs';
import { EN, MR } from '../src/site/home-text.mjs';
import * as text from '../src/site/business-text.mjs';
import * as playText from '../src/site/play-text.mjs';
import * as play from '../src/site/play.mjs';
import { PACKAGES, BUSINESS_PACKAGES, packagesFor, fromPerMonthFor, FROM_PER_MONTH } from '../src/utils/planLimits.js';
import { rememberBusiness, pickedBusiness, forgetBusiness } from '../src/utils/pickedBusiness.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ASSETS = { css: '/a.css', js: '/a.js', playCss: '/b.css', playJs: '/b.js' };
const html = Object.fromEntries(['/', '/mr', '/pricing', '/about', ...KINDS.map((k) => k.href), ...KINDS.map((k) => kindHref(k, true))].map((p) => [p, renderSite(p, ASSETS)]));
const words = (s) => s.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const pages = KINDS.map((k) => [k, html[k.href]]);
const pagesMr = KINDS.map((k) => [k, html[kindHref(k, true)]]);
const LANGS = ['en', 'mr'];

test('four businesses, each with its own page, menu line and sign-up', () => {
  assert.deepEqual(KINDS.map((k) => [k.id, k.href]), [['shop', '/shops'], ['restaurant', '/restaurants'], ['hotel', '/hotels'], ['service', '/services']]);
  for (const [k, page] of pages) {
    assert.ok(SITE_PATHS.includes(k.href));
    assert.ok(page.includes(`href="/start?for=${k.id}"`), `${k.id}: start`);
    assert.match(page, new RegExp(`data-callback="${k.href.slice(1)}"`), `${k.id}: call me`);
    for (const id of ['price', 'call']) assert.ok(page.includes(`id="${id}"`), `${k.id}: #${id}`);
    for (const [home, mr] of [[html['/'], false], [html['/mr'], true]]) assert.ok(home.includes(`href="${kindHref(k, mr)}"`) && home.includes(`id="${k.id}"`), `${k.id} on the home page`);
    assert.ok(existsSync(new URL(`../public/site/business/dk-${k.id}.webp`, import.meta.url)));
  }
  assert.deepEqual(sitePage('/business'), { redirect: '/' });
  // The heads say different things: no page is a copy of another.
  assert.equal(new Set([...pages, ...pagesMr].map(([, p]) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(p)[1])).size, 8);
});

const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
const lines = (v, at = '') => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => lines(x, `${at}.${k}`)) : [[at, v]]);
test('Marathi pages: every line of the English ones, in Marathi, with the same numbers', () => {
  for (const [name, T] of [['pages', text], ['parts to try', playText]]) {
    assert.deepEqual(shape(T.MR), shape(T.EN), name);
    const en = new Map(lines(T.EN)), holes = (s) => [...String(s).matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const [at, mr] of lines(T.MR)) {
      if (typeof mr !== 'string') continue;
      assert.deepEqual(holes(mr), holes(en.get(at)), `${name}${at}: the same {words} to fill in`);
      if (!/\p{L}/u.test(mr.replace(/\{\w+\}|<[^>]+>/g, ''))) continue;                 // only a price or a number
      assert.ok(/[\u0900-\u097F]/.test(mr), `${name}${at} is not in Marathi: ${mr}`);
    }
  }
  // A brand, a unit or a button that is really in English may stay in English letters. Nothing else.
  const LATIN = /^(?:PocketLink|WhatsApp|Razorpay|Delhivery|Shadowfax|India|Post|Facebook|Instagram|Google|Seniqify|Verified|Meta|Tech|Provider|Confirm|my|order|UPI|QR|NFC|PIN|PDF|Excel|GST|AC|CTC|COD|Wi|Fi|English|yourbrand|com|pocketlink|store|Leave|this|empty)$/;
  for (const [k, page] of pagesMr) {
    const seen = page.slice(page.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, ' ');
    const said = `${seen.replace(/<[^>]+>/g, ' ')} ${[...seen.matchAll(/(?:alt|aria-label)="([^"]*)"/g)].map((m) => m[1]).join(' ')}`;
    assert.deepEqual([...new Set(said.match(/[A-Za-z]{2,}/g))].filter((w) => !LATIN.test(w)), [], k.id);
    assert.match(page, new RegExp(`data-callback="${k.href.slice(1)} marathi"`), k.id);
    assert.ok(page.includes(`href="/start?for=${k.id}"`), k.id);
    // Same drawings and the same parts to press as in English.
    for (const what of [/ id="(\w+)"/g, /<section class="([^"]+)"/g, / data-([a-z]+)=/g, /<img [^>]*src="([^"]+)"/g]) {
      const list = (p) => [...p.slice(p.indexOf('<main'), p.indexOf('</main>')).matchAll(what)].map((m) => m[1]);
      assert.deepEqual(list(page), list(html[k.href]), `${k.id}: ${what}`);
    }
    // Each language leads to the other, on the same business.
    for (const p of [page, html[k.href]]) for (const [l, to] of [['en-IN', k.href], ['mr-IN', kindHref(k, true)], ['x-default', k.href]]) assert.ok(p.includes(`<link rel="alternate" hreflang="${l}" href="https://www.pocketlink.store${to}">`), `${k.id} ${l}`);
    assert.ok(page.includes(`<a class="lang" href="${k.href}" hreflang="en"`) && html[k.href].includes(`<a class="lang" href="${kindHref(k, true)}" hreflang="mr"`), k.id);
  }
});

test('Marathi pages say what is still in English on the real screens', () => {
  for (const [k, page] of pagesMr) assert.match(words(page), /सध्या इंग्रजीत आहेत\./, k.id);
  // When the dashboard, the shop page or the messages speak Marathi, that line can go.
  assert.match(read('src/i18n/strings.js'), /owner-facing UI \(onboarding first; Manage next pass\)/);
});

test('every business shows the price the checkout charges', () => {
  const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
  assert.deepEqual(Object.keys(BUSINESS_PACKAGES), KINDS.map((k) => k.id));
  for (const [k, page] of [...pages, ...pagesMr]) {
    // One Razorpay plan per package today. A new price for one business needs its
    // own plan in create-razorpay-subscription (and in the checkout) first.
    assert.deepEqual(packagesFor(k.id).map((p) => [p.key, p.price]), PACKAGES.map((p) => [p.key, p.price]), k.id);
    assert.equal(fromPerMonthFor(k.id), FROM_PER_MONTH);
    for (const p of packagesFor(k.id)) {
      assert.ok(words(page).includes(inr(p.price)), `${k.id}: ${p.label}`);
      for (const at of [page, html['/pricing']]) assert.ok(at.includes(`href="/plans?period=${p.key}&amp;for=${k.id}"`), `${k.id}: choose ${p.label}`);
    }
  }
  // The names of the packages are the checkout's; Marathi says the same number of months.
  for (const p of PACKAGES) {
    assert.equal(text.EN.common.plans[p.key], p.label);
    assert.equal(text.EN.common.tags[p.key] || '', p.tag || '');
    assert.equal(parseInt(text.MR.common.plans[p.key], 10), parseInt(p.label, 10), p.key);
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
  for (const no of [/तासावर|प्रति तास/, /अमर्याद|अनलिमिटेड/, /(?<![\u0900-\u097F])हमी|गॅरंटी/, /टेबल (?:बुकिंग|रिझर्व्हेशन)/]) assert.doesNotMatch(said, no);
});

test('every picture of every step is in the project', () => {
  const src = read('src/site/play.mjs');
  const drawn = [
    ...LANGS.flatMap((l) => Object.keys(play.TRADE).flatMap((t) => { let x = play.shopStart(t, l); const a = [play.shelf(x), play.shopName(x)]; x = { ...x, cart: play.change({}, 0, 1) }; a.push(play.cart(x)); x = play.placed(x); a.push(play.ownerPhone(x)); return a; })),
    ...LANGS.flatMap((l) => [play.dishes(play.foodStart(l)), play.rooms(play.stayStart(l))]),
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
  for (const t of Object.values(play.TRADE)) for (const [name, price, was] of t.items) assert.ok(was > price, name);
  // A tap on a courier is kept by its key, whatever it is called on the screen.
  const y = { ...play.placed({ ...play.shopStart('grocery', 'mr'), cart: { 0: 2, 1: 1 } }), at: 'gone' };
  assert.match(play.ownerPhone({ ...y, at: 'send' }), /data-courier="My delivery boy">माझा डिलिव्हरी बॉय</);
  assert.match(play.ownerPhone({ ...y, by: 'My delivery boy' }), /डिलिव्हरीसाठी निघाले/);
  assert.match(play.ownerPhone({ ...y, by: 'Delhivery' }), /Delhivery कडे बुक झाले/);
  assert.match(play.ownerPhone({ ...y, at: 'new' }), /3 वस्तू, ₹653/);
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
  // The Marathi one: its own menu first, and slips and bills as the restaurant writes them.
  let y = play.foodStart('mr');
  assert.equal(play.LANGS[y.lang], 'मराठी');
  y = play.cooked({ ...y, to: 'take', cart: { 5: 1 } });
  assert.match(play.kitchen(y), /टोकन 12<\/small><b>1 × ताक</);
  assert.match(play.ready(y, y.slips.at(-1).id).told, /^टोकन 12: ताक तयार आहे\. टोकन पुकारा\.$/);
  for (const [n, , total, had] of play.TABLES) { if (had) assert.equal(had.reduce((a, h) => a + h[2], 0), total, `table ${n}`); for (const l of LANGS) assert.doesNotMatch(play.tableBill({ ...play.foodStart(l), table: n }), /undefined/); }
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
  const mr = { ...play.stayStart('mr'), nights: 2, guests: 3, room: 1 };
  assert.deepEqual([play.nightsText(mr), play.guestsText(mr), play.nightsText(play.stayStart('mr'))], ['2 रात्री', '3 पाहुणे', '1 रात्र']);
  assert.match(play.arrival(mr), /खोली 203 बुक झाली<\/span><span>₹5,600</);
  for (const l of LANGS) assert.equal(playText.wordsIn(l).stay.asks.length, play.ROOM_ASKS.length);
});

test('services: two people never get the same time, and every work has a free one', () => {
  for (const job of Object.keys(play.JOBS)) for (const work of [0, 1, 2]) {
    const x = play.pick(play.workStart(), { job, work, time: null });
    const free = play.TIMES.filter((h) => play.fits(x, h));
    assert.ok(free.length > 0, `${job} ${work}`);
    const mine = play.JOBS[job][1][work][1] / 60;
    for (const h of free) for (const [at, m] of play.busy(x)) assert.ok(h >= at + m / 60 || h + mine <= at, `${job} ${work}: ${h} meets ${at}`);
  }
  // A longer work that no longer fits lets go of the time.
  const x = play.workStart();
  const last = play.TIMES.indexOf(18);
  const long = play.JOBS.salon[1].findIndex((w) => w[1] >= 120);
  assert.equal(play.pick(play.pick(x, { work: 0, time: last }), { work: long }).time, null);
  assert.equal(play.quoteSum(x), 14300);
  assert.match(play.quote({ ...x, sent: true }), /₹14,300/);
  // The clock says the same hour in both languages.
  for (const l of LANGS) { const w = playText.wordsIn(l).work; play.TIMES.forEach((h, i) => assert.equal(parseInt(/\d+/.exec(w.times[i])[0], 10), ((h + 11) % 12) + 1, `${l} ${h}`)); w.hours.forEach((t, i) => assert.equal(parseInt(/\d+/.exec(t)[0], 10), ((i + 9) % 12) + 1, `${l} ${t}`)); }
  assert.match(play.dayNote({ ...play.workStart('ac', 'mr'), time: 4, yes: true }), /वेळ ठरली: AC सर्व्हिस, सायं\. 5:00\./);
  assert.match(play.dayNote({ ...play.workStart('ac'), time: 4, yes: true }), /your AC service is fixed for 5:00 pm/);
  assert.match(play.dayNote({ ...play.workStart(), time: 4, yes: true }), /your haircut and blow dry is fixed/);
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
