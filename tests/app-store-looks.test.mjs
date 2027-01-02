// The App store's themes on a shop page, the App store in Manage and its page in
// Admin. Buying itself is in app-store-db.test.mjs and app-store-pay.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LOOKS, bigLines, biggestSaving, budgets, canWear, categoryPhotos, contrast, dressed, forShop, heroPhoto, heroWords, lookOf, lookVars, shopFacts,
} from '../src/looks/looks.mjs';
import { ACTION_LABEL } from '../src/admin/adminLogic.js';
import { navGroups, searchSuggestions, sectionSubtitle } from '../src/utils/dashboardShell.js';
import { appStoreOpen, openFor, OPEN_FOR, OWN_DEMOS, TEST_SHOPS } from '../src/utils/testFirst.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SQL = read('supabase/app-store-forward.sql'), SQL2 = read('supabase/app-store-2-forward.sql'), SQL3 = read('supabase/app-store-3-forward.sql');
// A shop of the kind a theme is made for.
const KIND = { product: { businessType: 'product' }, service: { businessType: 'service', booking: { mode: 'shop' } }, hotel: { businessType: 'restaurant', stay: { on: true, types: [{ id: 'a', name: 'Room', price: 1000, base: 2, rooms: ['101'] }] } } };
const THEME_ROW = /\('(\w+)',\s*'theme',\s*'([^']+)',\s*(\d+),\s*\d+, '\{\w+\}'\)/g;
const shopFor = (id) => (Object.hasOwn(LOOKS, id) ? KIND[LOOKS[id].fits[0]] : KIND.product);
const wear = (id, more = {}, theme = {}) => lookOf({ ...shopFor(id), theme: { ...theme, look: { id, ...more } } });
const p = (id, price, o = {}) => ({ id, name: `Thing ${id}`, price, image: `/${id}.jpg`, ...o });

test('the price list and the themes are the same ones, and a price is written only in the database', () => {
  const cut = (s) => s.slice(s.indexOf('insert into public.store_items'), s.indexOf('on conflict (id) do nothing'));
  const rows = [...cut(SQL).matchAll(/\('(\w+)',\s*'([^']+)',\s*(\d+), \d+\)/g), ...cut(SQL2).matchAll(THEME_ROW), ...cut(SQL3).matchAll(THEME_ROW)];
  assert.equal(rows.length, 25);
  assert.deepEqual(rows.map((r) => [r[1], r[2]]), Object.values(LOOKS).map((k) => [k.id, k.name]));
  assert.ok(rows.every((r) => Number(r[3]) >= 100), 'nothing is free');
  for (const f of ['src/looks/looks.mjs', 'src/apps/apps.mjs', 'src/components/manage/AppStoreTab.jsx', 'src/components/manage/appstore/AppPage.jsx', 'src/components/manage/appstore/guide.js']) assert.doesNotMatch(read(f), /price_paise|₹\s?\d{2}/, `${f}: the dashboard shows the price the database sends`);
});

test('words can be read on every theme, in its own colours and in the shop’s', () => {
  for (const id of Object.keys(LOOKS)) for (const primary of [null, '#0d9488', '#f59e0b', '#111827', '#db2777', '#84cc16', '#fde047']) {
    const k = wear(id, primary ? { color: 'shop' } : {}, { primary }); const at = `${id} ${primary || 'own'}`;
    assert.ok(contrast(k.ink, k.bg) >= 7, `${at}: text on the page ${contrast(k.ink, k.bg).toFixed(1)}`);
    assert.ok(contrast(k.ink, k.sf) >= 5.5, `${at}: text on the soft colour ${contrast(k.ink, k.sf).toFixed(1)}`);
    assert.ok(contrast(k.on, k.br) >= 3.4, `${at}: button text ${contrast(k.on, k.br).toFixed(1)}`);
    assert.ok(contrast(k.onac, k.ac) >= 3.4, `${at}: text on the second colour ${contrast(k.onac, k.ac).toFixed(1)}`);
  }
});

test('each theme is for one kind of shop, only a theme that exists, and without one the settings are untouched', () => {
  for (const [id, k] of Object.entries(LOOKS)) for (const [kind, c] of Object.entries(KIND)) {
    assert.equal(canWear(c, id), k.fits[0] === kind, `${id} on ${kind}`); assert.equal(Boolean(lookOf({ ...c, theme: { look: { id } } })), k.fits[0] === kind);
  }
  for (const c of [{ businessType: 'restaurant' }, { businessType: 'service' }]) assert.ok(Object.keys(LOOKS).every((id) => !canWear(c, id)), 'a menu and a page without booking have none yet');
  assert.ok(canWear({}, 'sprint')); assert.equal(canWear({}, 'nothing'), false);
  for (const id of ['nothing', '__proto__', 'constructor', '', undefined]) assert.equal(wear(id), null);
  for (const c of [null, undefined, {}, { theme: null }]) assert.equal(lookOf(c), null);
  const c = { businessName: 'A', theme: { primary: '#123456', banner: 'mesh' } };
  assert.equal(dressed(c, null), c, 'the same object: nothing on the page is drawn again');
  const k = wear('vitrine'); const d = dressed(c, k);
  assert.deepEqual([d.theme.primary, d.theme.mode, d.theme.banner, c.theme.primary], [k.br, 'dark', 'mesh', '#123456']);
  assert.equal(lookVars(k)['--lk-br'], k.br);
  assert.equal(wear('sprint', { title: '  New   shoes ' }).title, 'New shoes');
  assert.equal(wear('sprint', { color: 'shop' }, { primary: 'red' }).br, LOOKS.sprint.br, 'a colour that is not a colour is left out');
});

test('the top of the page: the shop’s own words and photo', () => {
  const c = { businessName: 'Asha Home', tagline: 'Bedsheets and towels · Solapur', category: 'Textiles', city: 'Solapur' };
  assert.deepEqual(heroWords(c, wear('mul')), { title: 'Bedsheets and towels', sub: 'Solapur', size: 'l' });
  assert.deepEqual(heroWords({ ...c, tagline: 'Soft cotton for every home' }, wear('mul')), { title: 'Soft cotton for every home', sub: 'Textiles, Solapur', size: 'l' });
  assert.deepEqual(heroWords({ ...c, tagline: '' }, wear('mul')), { title: 'Asha Home', sub: 'Textiles, Solapur', size: 'l' });
  assert.equal(heroWords(c, wear('mul', { title: 'Winter blankets are here' })).title, 'Winter blankets are here');
  assert.equal(heroWords({}, wear('mul')).title, '');
  const list = [p(1, 10, { stock: 0 }), p(2, 20), p(3, 30)];
  assert.equal(heroPhoto({ products: list }, wear('mul')).id, 2, 'not a sold out one');
  assert.equal(heroPhoto({ products: list }, wear('mul', { photo: '3' })).id, 3);
  assert.equal(heroPhoto({ products: list }, wear('mul', { photo: '99' })).id, 2, 'a photo that was deleted');
  assert.equal(heroPhoto({ products: list, coverImage: '/c.jpg' }, wear('mul', { photo: 'cover' })).src, '/c.jpg');
  assert.equal(heroPhoto({ products: [] }, wear('mul')), null);
  for (const w of ['Run', 'Shoes for the whole family', 'Everything for your kitchen, at wholesale prices every day']) {
    const b = bigLines(w); assert.ok(b.lines.length <= 3); assert.equal(b.lines.join(' '), w.slice(0, 60).trim());
    assert.ok(Math.max(...b.lines.map((l) => l.length)) * b.size <= 200 || b.size === 9, `${w}: fits the width`);
  }
});

test('the facts under the top are this shop’s delivery and payment, each said once', () => {
  const say = (c, o) => shopFacts(c, o).map((f) => `${f.title}|${f.sub}`);
  assert.deepEqual(say({ cart: { shippingCharge: 40, freeShippingAbove: 499 }, whatsappNumber: '91' }).slice(0, 2), ['Free delivery|On orders above ₹499', 'Cash on delivery|Pay when it reaches you']);
  assert.equal(say({ cart: { shippingCharge: 40 } })[0], 'Delivery ₹40|On every order');
  assert.equal(say({}, { payOnline: true })[1], 'Pay online|UPI, cards and net banking');
  const pick = say({ delivery: { mode: 'pickup' }, city: 'Solapur' }); assert.equal(pick[0], 'Pick up from the shop|Solapur'); assert.ok(!pick.some((x) => /Cash on delivery|Free delivery/.test(x)));
  const own = say({ features: [{ title: 'Cash on Delivery' }, { title: 'Free delivery' }, { title: '7 day exchange' }, { title: 'WhatsApp us' }] });
  assert.deepEqual(own.filter((x) => /exchange|Cash|Free/.test(x)), ['Free delivery|On all orders', 'Cash on delivery|Pay when it reaches you', '7 day exchange|']);
});

test('budget tiles, the biggest saving and category photos come from real products, or are not shown', () => {
  const many = [40, 60, 90, 120, 180, 240, 400, 450, 800, 950].map((n, i) => p(i + 1, n));
  const b = budgets(many); assert.equal(b.length, 3); assert.ok(b[0] < b[1] && b[1] < b[2]);
  assert.deepEqual(budgets(many.slice(0, 5)), [], 'too few products'); assert.deepEqual(budgets(many.map((x) => ({ ...x, price: 100 }))), [], 'all the same price');
  const s = biggestSaving([p(1, 80, { mrp: 100 }), p(2, 500, { mrp: 1000 }), p(3, 10, { mrp: 1000 }), p(4, 100, { mrp: 1000, stock: 0 })]);
  assert.deepEqual([s.p.id, s.off, s.saving], [2, 50, 500], 'not the sold out one, not a slip of the pen');
  assert.equal(biggestSaving([p(1, 95, { mrp: 100 })]), null); assert.equal(biggestSaving([p(1, 95)]), null);
  const cats = categoryPhotos({ categories: [{ id: 'all', label: 'All' }, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'Empty' }], products: [p(1, 1, { category: 'a' }), p(2, 1, { category: 'b' })] });
  assert.deepEqual(cats.map((c) => [c.id, c.src, c.n]), [['a', '/1.jpg', 1], ['b', '/2.jpg', 1]]);
});

test('the store shows a shop the themes made for its kind of products first, and all of them', () => {
  const first = (c) => forShop(c).find((k) => !k.premium); const best = (c) => forShop(c).find((k) => k.premium);
  assert.equal(first({ category: 'Kirana store' }).id, 'bazaar'); assert.equal(first({ category: 'Footwear' }).id, 'sprint');
  assert.equal(first({ businessName: 'City Electronics' }).id, 'circuit'); assert.equal(first({ category: 'Textiles', categories: [{ label: 'Bedsheets' }] }).id, 'mul');
  assert.equal(first({ category: 'Khadi and handloom' }).id, 'handloom'); assert.equal(first({ ...KIND.hotel, tagline: 'Resort by the beach' }).id, 'samudra'); assert.equal(first({ ...KIND.service, category: 'Beauty parlour' }).id, 'aaina');
  for (const [kind, n] of [['product', 18], ['service', 3], ['hotel', 4]]) { const all = forShop(KIND[kind]); assert.equal(all.length, n); assert.ok(all.every((k) => k.fits[0] === kind && k.suited === false), 'nothing said, nothing is called a match'); }
  for (const [c, id] of [[{ category: 'Imitation jewellery' }, 'dibbi'], [{ category: 'Sarees' }, 'pallu'], [{ category: 'Perfume and attar' }, 'attar'], [{ category: 'Mobile and electronics' }, 'kaanch'], [{ category: 'Home decor' }, 'jaali'], [{ category: 'Footwear' }, 'ramp']]) assert.equal(best(c).id, id, `${c.category}: the premium one that suits it`);
  assert.deepEqual(forShop({ businessType: 'restaurant' }), []);
});

test('a theme’s parts are their own file, and trying one on happens only in our own frame and counts nothing', () => {
  const use = read('src/looks/useLook.js'), app = read('src/App.jsx'), home = read('src/pages/Home.jsx'), manage = read('src/pages/ManageStore.jsx'), on = read('src/utils/tryOn.js');
  for (const s of [app, home, manage, read('src/templates/HotelTemplate.jsx'), read('src/templates/BookingTemplate.jsx')]) assert.doesNotMatch(s, /import [^;]*from '[^']*(LookParts|MoreParts|Pieces|looks\/product|ServiceLook|StayLook|looks\/hotel|apps\/live|ShopApps|Festive)/);
  for (const f of ['product.js', 'ServiceLook.jsx', 'hotel.js']) assert.ok(use.includes(`import('./${f}')`), f);
  assert.match(manage, /lazy\(\(\) => import\('\.\.\/components\/manage\/AppStoreTab/);
  assert.match(on, /window\.self === window\.top \|\| window\.parent\.location\.origin !== window\.location\.origin\) return null/);
  assert.match(use, /tryingOn \? \{ \.\.\.c, demo: true, metaPixelId: '', meta: null \}/, 'an order while trying on is only played');
  const book = read('src/utils/bookingService.js'), stay = read('src/utils/stayService.js');
  for (const [s, n] of [[book, 'svc_book'], [book, 'svc_ask'], [stay, 'stay_book']]) assert.match(s, new RegExp(`onlyTrying\\(\\); return call\\('${n}'`), `${n}: no booking while trying on`);
  assert.equal(app.match(/logStoreView\(/g).length, app.match(/if \(!tryingOn\) logStoreView\(/g).length, 'a visit by the owner trying on is not counted');
  assert.match(use, /\.catch\(\(\) => \{ if \(alive\) setFailed\(true\); \}\)/, 'parts that do not load leave the ordinary page');
  for (const f of ['LookParts.jsx', 'MoreParts.jsx', 'Pieces.jsx', 'ServiceLook.jsx', 'StayLook.jsx']) assert.doesNotMatch(read(`src/looks/${f}`), /\btrusted by|happy customers|\b\d+\+ (orders|customers|guests)|only \d+ left/i, 'a theme never invents anything');
  assert.match(read('src/looks/Ends.jsx'), /PocketLink/, 'the page still says who made it');
  for (const f of ['LookParts.jsx', 'Pieces.jsx']) assert.match(read(`src/looks/${f}`), /<EndLines /, `${f}: its footer ends with those lines`);
});

test('new things are open for the test shop first, and for everyone only when the list says so', () => {
  assert.deepEqual([...TEST_SHOPS], ['showme']); assert.ok(OWN_DEMOS.every((s) => s.endsWith('-demo')), 'only our own sample shops, nobody’s business');
  assert.deepEqual([...OPEN_FOR.appStore], [...TEST_SHOPS, ...OWN_DEMOS], 'true here = every shop (founder says when)');
  for (const s of ['showme', 'hotel-demo', 'salon-demo']) assert.ok(openFor('appStore', s)); for (const s of ['kirana-demo', 'showme2', 'hotel', '', null, undefined]) assert.equal(openFor('appStore', s), false);
  for (const f of ['nothing', 'constructor', '__proto__']) assert.equal(openFor(f, 'showme'), false, 'a name that is not in the list is closed');
  assert.ok(openFor('x', 'any-shop', { x: true }));
  assert.equal(appStoreOpen('other', { theme: {} }), false); assert.equal(appStoreOpen('other', { apps: {} }), false); for (const c of [{ theme: { look: { id: 'mul' } } }, { apps: { saved: { on: false } } }]) assert.ok(appStoreOpen('other', c), 'a shop that has what it bought keeps the page to change it');
});

test('Manage: the tab, and it is found by search', () => {
  const manage = read('src/pages/ManageStore.jsx');
  assert.match(manage, /\.\.\.\(appStoreOpen\(businessSlug, config\) \? \[\{ key: 'apps', label: 'App store'/); assert.match(manage, /tab === 'apps' && appStoreOpen\(businessSlug, config\) \?/);
  const tabs = [{ key: 'home', label: 'Home' }, { key: 'apps', label: 'App store' }, { key: 'customers', label: 'Customers' }];
  assert.deepEqual(navGroups(tabs).find((g) => g.title === 'Grow').items.map((t) => t.key), ['apps', 'customers']);
  assert.ok(JSON.stringify(searchSuggestions('theme', { tabs, products: [], orders: [] })).includes('apps')); assert.ok(sectionSubtitle('apps').length > 5);
  const tab = read('src/components/manage/AppStoreTab.jsx');
  for (const s of [tab, read('src/components/manage/appstore/AppPage.jsx')]) { assert.match(s, /GST included/); assert.doesNotMatch(s, /\bfree\b(?! delivery)/i, 'nothing in the store is free'); }
});

test('Admin: prices and sales, for the roles that see money, and every change has words in the log', () => {
  const app = read('src/admin/AdminApp.jsx'), page = read('src/admin/AdminAppStore.jsx'), svc = read('src/admin/adminService.js');
  assert.match(app, /\['app-store', 'App store', 'store'\]/); assert.match(app, /'app-store': \(r\) => canDo\(r, 'money'\)/); assert.match(app, /path="app-store" element=\{<AdminAppStore \/>\}/);
  assert.match(SQL, /admin_app_store\(\)[\s\S]{0,300}admin_require\('money'\)/); assert.match(SQL, /admin_app_store_set\([\s\S]{0,400}admin_require\('plan'\)/); assert.match(page, /canDo\(me\.role, 'plan'\)/);
  for (const a of ['p_item', 'p_price_paise', 'p_on_sale', 'p_reason']) { assert.ok(svc.includes(a)); assert.ok(SQL.includes(a)); }
  assert.ok(ACTION_LABEL.app_store_item); assert.match(page, /Give the money back/);
});
