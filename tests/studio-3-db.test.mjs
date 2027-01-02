// PocketLink Studio, parts 3 and 4 (supabase/studio-3-forward.sql) on the real SQL:
// widgets beside the themes, tested on our own shops, sold, switched on by an owner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, give, one, read, shop } from './helpers/app-store-db.mjs';
import { setUp5, as, WHO } from './helpers/studio-db.mjs';
import { designText, emptyDoc, widgetDoc } from '../src/studio/studioLogic.mjs';
import { POP_STARTS, sectionFrom, widgetFrom, WIDGET_STARTS } from '../src/studio/starts.mjs';
import { cleanDesign, MOST } from '../src/looks/design.mjs';
import { keepMade, madeApp } from '../src/apps/made.mjs';

await setUp5();
const ALL = ['product', 'service', 'hotel', 'restaurant']; const W = 'sw-aa11bb22', P = 'sw-aa11bb33', T = 'st-aa11bb44';
const cfg = async (s) => (await one('select config from public.stores where slug = $1', [s])).config;
const save = (who, id, rev, doc) => as(who, 'studio_save', { p_id: id, p_rev: rev, p_data: doc });
const sell = (id, rev, paise = 19900, who = 'owner') => as(who, 'studio_sell', { p_id: id, p_rev: rev, p_price_paise: paise, p_reason: null });
const onShop = (id, slug, on, who = 'owner') => as(who, 'studio_test', { p_id: id, p_slug: slug, p_on: on });
const put = async (p_item, p_set, more = {}) => { const r = await shop('app_store_app', { p_item, p_set, ...more }); return r.data ?? r; };
const about = { suits: 'Every shop', about: 'Three short promises over your products.', gives: ['Your own words', 'The colours of your shop'] };
const promises = () => ({ ...widgetDoc(widgetFrom('page', 'promises', ALL), 'Promises'), ...about });

test('every line of the check says PASS', async () => {
  const rows = (await db.query(read('studio-3-verify.sql'))).rows; assert.equal(rows.length, 10); assert.deepEqual(rows.filter((r) => r.result !== 'PASS'), []);
});

test('a page full of canvases, columns and popups is taken; over the limit it is refused', async () => {
  const free = sectionFrom('free', 'poster'), cols = sectionFrom('cols', 'half'); const d = cleanDesign({ ...emptyDoc().d, top: Array.from({ length: MOST }, (_, i) => (i % 2 ? free : cols)), po: POP_STARTS.slice(0, 4).map((p) => p[2]) });
  assert.ok(JSON.stringify(d).length < 80000); const r = await save('owner', T, 0, { ...emptyDoc(), name: 'Full', d }); assert.equal(r.ok, true, JSON.stringify(r));
  assert.match((await save('owner', T, r.rev, { ...emptyDoc(), d: { ...d, extra: 'x'.repeat(80000) } })).ERROR, /too long/);
});

test('a widget is saved beside the themes, and each stays what it is', async () => {
  const r = await save('owner', W, 0, promises()); assert.equal(r.ok, true, JSON.stringify(r)); const o = await one('select draft from public.studio_themes where id = $1', [W]); assert.equal(designText(o.draft.d), designText(promises().d));
  assert.match((await save('owner', W, 1, { ...emptyDoc(), name: 'A theme' })).ERROR, /stays a theme/); assert.match((await save('owner', 'st-aa11bb99', 0, promises())).ERROR, /stays a theme/);
  const bad = (patch) => save('owner', 'sw-aa11bb98', 0, { ...promises(), d: { ...promises().d, ...patch } });
  for (const patch of [{ fits: [] }, { fits: ['bank'] }, { wid: 'else' }, { wid: 'product' }, { wid: 'pop' }, { top: 'words' }, { list: '<b>' }]) assert.match((await bad(patch)).ERROR, /not complete/, JSON.stringify(patch));
  assert.match((await bad({ extra: 'x'.repeat(40000) })).ERROR, /too long/); assert.equal(await one("select 1 from public.studio_themes where id = 'sw-aa11bb98'"), undefined);
});

test('only the team makes them, and only with the 2-step code', async () => {
  for (const who of ['', 'viewer', 'finance', 'caller', 'left', 'stranger']) { assert.ok((await save(who, 'sw-aa11bb97', 0, promises())).ERROR, who); assert.ok((await onShop(W, 'showme', true, who)).ERROR, who); }
  assert.ok((await as('owner', 'studio_save', { p_id: 'sw-aa11bb97', p_rev: 0, p_data: promises() }, 'aal1')).ERROR);
  for (const who of ['anon', 'authenticated']) { await db.exec(`set role ${who}`); await assert.rejects(db.query('select * from public.studio_widget_tests'), /permission denied/); await db.exec('reset role'); }
});

test('two widgets are tested at the same time on our own shop, and nothing is left behind', async () => {
  assert.equal((await save('owner', P, 0, { ...widgetDoc(widgetFrom('pop', 'code', ALL), 'A code'), ...about })).ok, true); const was = await cfg('showme');
  assert.match((await onShop(W, 'jeweller', true)).ERROR, /own shops/);
  await onShop(W, 'showme', true); const r = await onShop(P, 'showme', true); assert.deepEqual(r.tests.map((x) => [x.slug, x.same]), [['showme', true]]);
  let c = await cfg('showme'); assert.deepEqual(Object.keys(c.apps).sort(), [W, P].sort()); assert.equal(c.apps[W].test, true); assert.equal(c.apps[W].v, undefined); assert.deepEqual(c.theme, was.theme);
  await save('owner', W, 1, { ...promises(), d: widgetFrom('page', 'people', ALL) }); assert.equal((await as('owner', 'studio_open', { p_id: W })).tests[0].same, false, 'the shop has the older one'); await save('owner', W, 2, promises());
  assert.match((await as('owner', 'studio_delete', { p_id: P })).ERROR, /take it off/); await onShop(W, 'showme', false); await onShop(P, 'showme', false); assert.deepEqual(await cfg('showme'), was); assert.equal((await onShop(P, 'showme', false)).id, P, 'twice is not a fault');
  const shirts = { ...widgetDoc(widgetFrom('product', WIDGET_STARTS.product[0][0], ['product']), 'With a product'), ...about }; await save('owner', 'sw-aa11bb55', 0, shirts); assert.match((await onShop('sw-aa11bb55', 'hotel-demo', true)).ERROR, /another kind/);
});

test('sold to the kinds of shops it says, with its design; to fewer kinds never again', async () => {
  const o = await one('select rev from public.studio_themes where id = $1', [W]); assert.match((await sell(W, o.rev, 0)).ERROR, /nothing in the App store is free/); assert.equal((await sell(W, o.rev)).ok, true);
  const it = await one('select kind, fits, price_paise from public.store_items where id = $1', [W]); assert.deepEqual(it, { kind: 'widget', fits: ['product', 'restaurant', 'hotel', 'service', 'service-plain'], price_paise: 19900 });
  for (const s of ['jeweller', 'rooms', 'parlour', 'askonly', 'tadka']) { const r = await shop('app_store', { p_slug: s }); const item = (r.data ?? r).items.find((i) => i.id === W); assert.equal(item.made.v, 1, s); assert.equal(item.made.d.wid, 'page'); assert.equal(madeApp(item).name, 'Promises'); }
  const fewer = { ...promises(), d: { ...promises().d, fits: ['product'] } }; assert.match((await save('owner', W, o.rev, fewer)).ERROR, /more kinds of shops, not to fewer/); assert.match((await save('owner', W, o.rev, { ...promises(), d: widgetFrom('pop', 'code', ALL) })).ERROR, /sold already/);
});

test('an owner without it gets nothing; with it, the design is the one that is sold', async () => {
  assert.deepEqual(await put(W, {}), { ok: false, why: 'buy' }); await give('jeweller', W); assert.notEqual((await put(W, {}, { p_hashed_pin: 'wrong' })).ok, true);
  const app = madeApp({ id: W, kind: 'widget', made: { ...promises(), v: 1 } }); const days = { from: '2027-01-20', to: '2027-01-26', yr: true }; const mine = { own: { a1: 'Silver, tested' }, where: 'top' };
  const r = await put(W, { ...keepMade(app, mine), ...days, v: 99, name: 'Mine', d: { wid: 'page', top: [] }, test: true, url: 'https://x.in', on: false }); assert.equal(r.ok, true, JSON.stringify(r));
  const a = (await cfg('jeweller')).apps[W]; assert.deepEqual({ ...a, d: 0 }, { on: true, v: 1, name: 'Promises', d: 0, own: { a1: 'Silver, tested' }, where: 'top', ...days }); assert.equal(designText(a.d), designText(promises().d));
  assert.deepEqual(await put(W, { own: { a1: 'x'.repeat(16001) } }), { ok: false, why: 'big' }); assert.equal((await put(W, null)).apps[W].on, false); assert.equal((await cfg('jeweller')).apps[W].own.a1, 'Silver, tested', 'the words stay');
});

test('a newer version changes no shop until its owner takes it', async () => {
  await put(W, { own: { a1: 'Silver, tested' } }); const o = await one('select rev from public.studio_themes where id = $1', [W]); const d = widgetFrom('page', 'promises', ALL); d.top[0].b = { tone: 'brand' };
  const s = await save('owner', W, o.rev, { ...promises(), name: 'Promises 2', d }); assert.equal((await sell(W, s.rev)).theme.version, 2); let a = (await cfg('jeweller')).apps[W]; assert.equal(a.v, 1); assert.equal(a.name, 'Promises');
  await put(W, { own: a.own }); a = (await cfg('jeweller')).apps[W]; assert.equal(a.v, 2); assert.equal(a.name, 'Promises 2'); assert.equal(a.d.top[0].b.tone, 'brand'); assert.equal(a.own.a1, 'Silver, tested');
});

test('our own shop has it bought and tests the next one: afterwards its own is back', async () => {
  await give('showme', W); await put(W, { own: { a1: 'Ours' } }, { p_slug: 'showme' }); const before = (await cfg('showme')).apps[W]; await onShop(W, 'showme', true); const now = (await cfg('showme')).apps[W]; assert.equal(now.test, true); assert.equal(now.v, undefined); assert.equal(now.own.a1, 'Ours');
  await onShop(W, 'showme', false); assert.deepEqual((await cfg('showme')).apps[W], before); await onShop(W, 'showme', true); await put(W, { own: { a1: 'Newer' } }, { p_slug: 'showme' }); assert.equal((await as('owner', 'studio_open', { p_id: W })).tests.length, 0, 'the owner put the bought one on: the test is over');
  await onShop(W, 'showme', false); assert.equal((await cfg('showme')).apps[W].own.a1, 'Newer'); assert.match((await as('owner', 'studio_delete', { p_id: W })).ERROR, /has bought it/);
});

test('undo: the older functions again, tests off our shops, bought widgets and drafts stay', async () => {
  await onShop(P, 'showme', true); await assert.rejects(db.exec(read('studio-3-ROLLBACK.sql')), /first - nothing changed/); await db.exec('rollback').catch(() => {});
  for (const f of ['app-store-2', 'studio-1', 'studio-2']) await db.exec(read(`${f}-forward.sql`)); await db.exec(read('studio-3-ROLLBACK.sql'));
  const c = await cfg('showme'); assert.equal(c.apps[P], undefined); assert.ok(c.apps[W]); assert.equal((await one('select on_sale from public.store_items where id = $1', [W])).on_sale, false); assert.equal((await one("select count(*)::int as n from public.studio_themes where id like 'sw-%'")).n, 3);
  await db.exec(read('studio-3-forward.sql')); assert.deepEqual((await db.query(read('studio-3-verify.sql'))).rows.filter((r) => r.result !== 'PASS'), []); assert.ok(WHO.owner);
});
