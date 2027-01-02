// The premium themes and the designs for a product's page (src/looks/premium.mjs, pages.mjs):
// whole, readable, worn one at a time, and never taken from a shop that paid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../src/looks/design.mjs';
import * as L from '../src/studio/studioLogic.mjs';
import * as P from '../src/studio/pieces.mjs';
import { LOOKS, contrast, lookOf } from '../src/looks/looks.mjs';
import { PAGES, withPage } from '../src/looks/pages.mjs';
import { APPS } from '../src/apps/apps.mjs';
import { bestPhotos, stateOf, tryPath } from '../src/apps/start.mjs';
import { isPage, pageOn } from '../src/apps/pageOn.js';
import { db, give, one, read as sql, setUp2 } from './helpers/app-store-db.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const premium = Object.values(LOOKS).filter((k) => k.premium);

test('six premium themes, each a whole shop of its own', () => {
  assert.deepEqual(premium.map((k) => k.id), ['dibbi', 'pallu', 'attar', 'kaanch', 'jaali', 'ramp']);
  for (const k of premium) {
    assert.deepEqual([k.fits, Boolean(k.hd && k.ft && k.ct && k.pp), k.un?.length > 0], [['product'], true, true], k.id);
    assert.ok(k.gives.length > 3 && k.about.length > 60 && k.line.length > 10, k.id);
    const d = L.docFrom(k.id).d; assert.deepEqual(D.cleanDesign(JSON.parse(JSON.stringify(d))), d, `${k.id}: nothing in it is thrown away`);
    assert.deepEqual(L.checks(d).filter((x) => !x.ok).map((x) => x.text), [], `${k.id}: Studio has no remark`);
    for (const [w, must] of [['hd', 'name'], ['hd', 'cart'], ['pp', 'title'], ['pp', 'price'], ['pp', 'opts'], ['pp', 'buy'], ['pp', 'pics'], ['ct', 'lines'], ['ct', 'sum'], ['ct', 'pay']]) assert.ok(P.allPieces(d, w).some((x) => x.p === must), `${k.id}: ${must}`);
  }
  assert.equal(new Set(premium.map((k) => k.hero.t)).size, 6, 'no two open the same way'); assert.equal(new Set(premium.map((k) => k.fh)).size, 6, 'nor speak with the same letters');
});

test('the words of a premium theme can be read, and a dark one does not glare', () => {
  for (const { id } of premium) { const k = lookOf({ businessType: 'product', theme: { look: { id } } }); assert.ok(contrast(k.ink, k.bg) >= 7, `${k.id} text`); assert.ok(contrast(k.on, k.br) >= 4.5, `${k.id} button`); }
  assert.match(read('src/looks/looks.mjs'), /k\.dark \? \{ '--lk-amb'/); assert.match(read('src/looks/premium.css'), /opacity: var\(--lk-amb, \.62\)/);
  assert.match(read('src/looks/premium.css'), /prefers-reduced-motion/);
});

test('a product page is worn by a shop with a theme and by one without', () => {
  assert.equal(PAGES.length, 5); assert.deepEqual(Object.values(APPS).filter((a) => a.page).map((a) => a.id), PAGES.map((p) => p.id));
  const plain = { br: '#1d4ed8', pp: undefined }; const theme = lookOf({ businessType: 'product', theme: { look: { id: 'dibbi' } } });
  for (const p of PAGES) {
    assert.ok(isPage(p.id)); assert.deepEqual(APPS[p.id].fits, ['product']);
    const a = withPage(theme, p.id); assert.ok(a.pp && a.un?.length, p.id); assert.equal(a.fh, theme.fh, 'the letters of the theme stay'); assert.equal(a.br, theme.br); assert.notEqual(a.pp, theme.pp);
    const b = withPage(plain, p.id, true); assert.ok(b.pp && b.fh && b.fill, p.id); assert.equal(b.br, plain.br, 'the colour of the shop stays');
    for (const must of ['pics', 'title', 'price', 'opts', 'buy']) assert.ok(JSON.stringify(a.pp).includes(`"${must}"`), `${p.id}: ${must}`);
  }
});

test('one page at a time, the last one put on, and only in a shop that sells products', () => {
  const shop = (apps, more = {}) => ({ businessType: 'product', apps, ...more }); const a = 'page-gallery', b = 'page-trust';
  assert.equal(pageOn(shop({ [a]: { on: true, at: 1 }, [b]: { on: true, at: 2 } })), b); assert.equal(pageOn(shop({ [a]: { on: true, at: 3 }, [b]: { on: true, at: 2 } })), a);
  for (const c of [null, {}, shop({}), shop({ [a]: { on: false, at: 9 } }), shop({ [a]: { on: 'true' } }), shop({ story: { on: true } }), shop({ [a]: { on: true } }, { businessType: 'service' }), shop({ [a]: { on: true } }, { businessType: 'restaurant' })]) assert.equal(pageOn(c), '');
  assert.equal(stateOf(a, { on: true, at: 1 }, shop({})).key, 'on'); assert.equal(stateOf(a, { on: false, at: 1 }, shop({})).key, 'off');
  assert.match(read('src/components/manage/AppStoreTab.jsx'), /if \(app\.page && set\) for \(const other of pages\)/); assert.match(read('src/apps/useApps.js'), /!isPage\(id\)/, 'a shop with only a page does not wait for the file of the widgets');
});

test('a page is tried on the product that shows it best', () => {
  const p = (id, n, more = {}) => ({ id, name: `P${id}`, images: Array.from({ length: n }, (_, i) => `/${i}.jpg`), ...more });
  const config = { products: [p(1, 1), p(2, 4, { inStock: false }), p('a/b', 3, { description: 'x' }), p(4, 2), { id: 5, name: 'No photo' }] };
  assert.equal(bestPhotos(config).id, 'a/b'); assert.equal(bestPhotos({}), null); assert.equal(bestPhotos({ products: [{ id: 5, name: 'No photo' }] }), null);
  assert.equal(tryPath('page-story', 'shop', config, {}), '/shop/p/a%2Fb?tryapp=page-story'); assert.equal(tryPath('page-story', 'shop', {}, {}), '/shop?tryapp=page-story');
});

test('the photo that grows never stands between a customer and the page', () => {
  const s = read('src/looks/glide.js');
  assert.match(s, /if \(!from\) \{ go\(\); return; \}/); assert.match(s, /prefers-reduced-motion/); assert.match(s, /run\.ready\.catch/); assert.match(s, /run\.finished\.catch/);
});

test('Studio can build with every new part, and starts from the five pages too', () => {
  const wires = read('src/studio/wires.jsx'); const drawn = (k) => wires.includes(`'${k}': '`) || wires.includes(` ${k}: '`); const add = L.ADD.flatMap(([, l]) => l.map(([t]) => t));
  for (const h of D.HEROES) if (h !== 'none') assert.ok(L.HERO_NAMES[h] && drawn(`hero-${h}`), h);
  for (const c of D.CARDS) assert.ok(L.CARD_NAMES.some(([k]) => k === c) && drawn(`card-${c}`), c);
  for (const l of D.LINES) assert.ok(L.LINE_NAMES.some(([k]) => k === l), l); for (const t of Object.keys(D.SECTIONS)) assert.ok(add.includes(t) && drawn(t), t); for (const x of Object.keys(D.PIECES)) assert.ok(P.PIECE_NAMES[x], x);
  for (const p of PAGES) assert.ok(P.STARTS.pp.some(([id]) => id === p.id), p.id);
  const d = P.startWith(L.emptyDoc().d, 'pp', 'page-trust'); assert.ok(d.un.length > 0); assert.deepEqual(D.cleanDesign(d).un, d.un);
  const mine = { ...L.emptyDoc().d, un: [{ t: 'text', title: 'Ours' }] }; assert.deepEqual(P.startWith(mine, 'pp', 'page-trust').un, mine.un, 'the sections the team made stay');
});

test('the undo of the price list keeps what a shop paid for', async () => {
  await setUp2(); const had = (await one('select count(*)::int as n from public.store_items')).n;
  await give('jeweller', 'pallu');
  await db.exec(sql('app-store-3-ROLLBACK.sql')); assert.equal((await one('select count(*)::int as n from public.store_items')).n, had - 10);
  assert.equal((await one("select on_sale from public.store_items where id = 'pallu'")).on_sale, false); assert.equal((await one("select count(*)::int as n from public.store_item_owned where item_id = 'pallu'")).n, 1);
  await db.exec(sql('app-store-3-forward.sql')); assert.equal((await one('select count(*)::int as n from public.store_items')).n, had); assert.equal((await one("select on_sale from public.store_items where id = 'pallu'")).on_sale, false, 'run again, it changes nothing that is there');
});
