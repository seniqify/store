// PocketLink Studio, part 1: who may do what, drafts, tests on our own shops, and
// selling a theme (supabase/studio-1-forward.sql), on the real SQL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, one, read, shop, look, server, order } from './helpers/app-store-db.mjs';
import { setUp3, as, WHO } from './helpers/studio-db.mjs';
import { designOf, LOOKS, lookOf, storeLooks } from '../src/looks/looks.mjs';

await setUp3();
const ID = 'st-aa11bb22';
const words = { name: 'Chandni', suits: 'Silver and gifts', line: 'Moonlight on dark blue', about: 'A quiet night sky, with your photos as the only light in it.', gives: ['A dark page', 'Your photo in the middle'], match: 'silver, gift' };
const draft = (over = {}, d = {}) => ({ ...words, ...over, d: { ...designOf(LOOKS.raat), ...d } });
const rev = async (id = ID) => (await one('select rev from public.studio_themes where id = $1', [id]))?.rev;

test('Studio opens for the Owner, the Admin and the people they choose, and only after the 2-step code', async () => {
  assert.equal(await as('', 'studio_me').then((r) => Boolean(r?.ERROR)), true);              // not signed in: not even callable
  for (const k of ['finance', 'viewer', 'caller', 'left', 'stranger']) { assert.equal(await as(k, 'studio_me'), null); assert.match((await as(k, 'studio_home')).ERROR, /not on the Studio team/); }
  assert.deepEqual(await as('owner', 'studio_me', {}, 'aal1'), { user_id: WHO.owner, name: 'The owner', mfa: false, sell: false, people: false });
  assert.match((await as('owner', 'studio_home', {}, 'aal1')).ERROR, /2-step/);
  assert.deepEqual(await as('admin', 'studio_home'), { themes: [] });
  assert.match((await as('owner', 'studio_people_set', { p_user: WHO.left, p_on: true })).ERROR, /not on the team/);
  assert.match((await as('owner', 'studio_people_set', { p_user: WHO.stranger, p_on: true })).ERROR, /not on the team/);
  await as('owner', 'studio_people_set', { p_user: WHO.caller, p_on: true });
  assert.deepEqual(await as('caller', 'studio_me'), { user_id: WHO.caller, name: 'The caller', mfa: true, sell: false, people: false });
  const list = await as('owner', 'studio_people_list');
  assert.deepEqual(list.map((p) => [p.name, p.always, p.on]), [['The admin', true, true], ['The owner', true, true], ['The caller', false, true], ['The finance', false, false], ['The viewer', false, false]]);
  for (const [fn, a] of [['studio_people_list', {}], ['studio_people_set', { p_user: WHO.caller, p_on: true }]]) assert.match((await as('caller', fn, a)).ERROR, /only an Owner or Admin/);
});

test('being a designer gives nothing in Admin', async () => {
  const { r } = await one("select set_config('test.uid', $1, false) as x, public.admin_role() as r", [WHO.caller]); assert.equal(r, null);
  await db.exec("select set_config('test.uid', '', false)");
});

test('a draft is saved with its words cleaned, and nobody writes over somebody else', async () => {
  assert.deepEqual(await as('caller', 'studio_save', { p_id: ID, p_rev: 0, p_data: draft({ name: '  Chandni <b> ', gives: ['A dark page', '', 'x', 'y', 'z', 'w', 'too many'] }) }), { ok: true, rev: 1 });
  let t = await as('caller', 'studio_open', { p_id: ID });
  assert.equal(t.draft.name, 'Chandni b'); assert.equal(t.draft.gives.length, 5); assert.equal(t.by, 'The caller'); assert.equal(t.version, 0);
  assert.deepEqual(await as('owner', 'studio_save', { p_id: ID, p_rev: 1, p_data: draft() }), { ok: true, rev: 2 });
  const late = await as('caller', 'studio_save', { p_id: ID, p_rev: 1, p_data: draft({ name: 'Mine' }) });
  assert.equal(late.ok, false); assert.equal(late.why, 'other'); assert.equal(late.by, 'The owner');
  for (const rev of [null, 0, 99]) assert.equal((await as('caller', 'studio_save', { p_id: ID, p_rev: rev, p_data: draft({ name: 'Mine' }) })).why, 'other', `saving as ${rev}`);
  t = await as('caller', 'studio_open', { p_id: ID }); assert.equal(t.draft.name, 'Chandni');
  assert.equal((await as('caller', 'studio_save', { p_id: 'st-none1234', p_rev: 3, p_data: draft() })).why, 'gone');
});

test('a design that is not a design is refused', async () => {
  for (const d of [{ c: { br: 'red' } }, { font: 'x") url(' }, { base: 'Nope!' }, { hero: { t: 'arch', go: '<script>' } }]) assert.match((await as('owner', 'studio_save', { p_id: 'st-bad00001', p_rev: 0, p_data: draft({}, d) })).ERROR, /not complete/);
  assert.match((await as('owner', 'studio_save', { p_id: 'st-bad00001', p_rev: 0, p_data: draft({}, { base: 'nothere' }) })).ERROR, /not in the store/);
  assert.match((await as('owner', 'studio_save', { p_id: 'bad', p_rev: 0, p_data: draft() })).ERROR, /check/);
});

test('a draft goes on our own shop, and off again, with the old look back', async () => {
  for (const s of ['jeweller', 'mangal', null]) assert.match((await as('owner', 'studio_test', { p_id: ID, p_slug: s, p_on: true })).ERROR, /own shops/);
  assert.match((await as('owner', 'studio_test', { p_id: ID, p_slug: 'hotel-demo', p_on: true })).ERROR, /another kind of shop/);
  await server('app_store_paid', { p_order_id: 'none', p_payment_id: 'x', p_amount_paise: 1 });
  const { price_paise: p } = await one("select price_paise from public.store_items where id = 'mela'"); await order('showme', 'mela', 'order_s1', p); await server('app_store_paid', { p_order_id: 'order_s1', p_payment_id: 'pay_s1', p_amount_paise: p });
  await shop('app_store_look', { p_look: { id: 'mela', title: 'Our words' } }, 'showme');
  let t = await as('caller', 'studio_test', { p_id: ID, p_slug: 'showme', p_on: true });
  assert.deepEqual(t.tests.map((x) => [x.slug, x.same]), [['showme', true]]);
  const worn = await look('showme'); assert.equal(worn.id, ID); assert.equal(worn.test, true); assert.equal(lookOf({ businessType: 'product', theme: { look: worn } }).name, 'Chandni');
  // the draft changes: the shop does not, until it is put there again
  await as('caller', 'studio_save', { p_id: ID, p_rev: await rev(), p_data: draft({}, { r: 33 }) });
  t = await as('caller', 'studio_open', { p_id: ID }); assert.equal(t.tests[0].same, false); assert.notEqual((await look('showme')).d.r, 33);
  await as('caller', 'studio_test', { p_id: ID, p_slug: 'showme', p_on: true }); assert.equal((await look('showme')).d.r, 33);
  // a save from the dashboard does not take it off
  await db.exec("update public.stores set config = config #- '{theme,look}' where slug = 'showme'"); assert.equal((await look('showme')).id, ID);
  assert.match((await as('caller', 'studio_delete', { p_id: ID })).ERROR, /wearing it/);
  t = await as('caller', 'studio_test', { p_id: ID, p_slug: 'showme', p_on: false }); assert.deepEqual(t.tests, []);
  assert.deepEqual(await look('showme'), { id: 'mela', title: 'Our words' });
  // the shop takes the test off itself: Studio does not bring anything back later
  await as('caller', 'studio_test', { p_id: ID, p_slug: 'showme', p_on: true }); await shop('app_store_look', { p_look: null }, 'showme');
  await as('caller', 'studio_test', { p_id: ID, p_slug: 'showme', p_on: false }); assert.equal(await look('showme'), null);
  assert.equal((await one('select count(*)::int as n from public.studio_tests')).n, 0);
});

test('only an Owner or Admin sells it, with words and a price', async () => {
  const sell = async (who, over = {}) => as(who, 'studio_sell', { p_id: ID, p_rev: await rev(), p_price_paise: 79900, p_reason: 'new theme', ...over });
  assert.match((await sell('caller')).ERROR, /only an Owner or Admin/);
  assert.match((await sell('owner', { p_price_paise: 0 })).ERROR, /nothing in the App store is free/);
  await as('owner', 'studio_save', { p_id: ID, p_rev: await rev(), p_data: draft({ about: 'short' }) }); assert.match((await sell('owner')).ERROR, /write its name/);
  await as('owner', 'studio_save', { p_id: ID, p_rev: await rev(), p_data: draft() });
  assert.equal((await sell('owner', { p_rev: 1 })).why, 'other');                              // what is sold is what was on the screen
  assert.equal((await shop('app_store')).items.some((i) => i.id === ID), false);
  const r = await sell('owner'); assert.equal(r.ok, true); assert.equal(r.theme.version, 1); assert.equal(r.theme.changed, false); assert.equal(r.theme.price, 79900);
});

test('a shop buys it, wears that version, and takes a newer one only when its owner says so', async () => {
  const item = async () => (await shop('app_store')).items.find((i) => i.id === ID);
  let i = await item(); assert.equal(i.price, 79900); assert.equal(i.theme.v, 1); assert.equal(storeLooks([i])[0].name, 'Chandni'); assert.ok(storeLooks([i])[0].match.test('Silver house'));
  assert.equal((await shop('app_store', {}, 'tadka')).items.some((x) => x.id === ID), false);    // not for restaurants
  assert.equal((await shop('app_store_look', { p_look: { id: ID } })).why, 'buy');
  await order('jeweller', ID, 'order_st1', 79900); await server('app_store_paid', { p_order_id: 'order_st1', p_payment_id: 'pay_st1', p_amount_paise: 79900 });
  const w = await shop('app_store_look', { p_look: { id: ID, title: 'Hello', d: { c: {} }, v: 99, name: 'Fake' } });
  assert.equal(w.look.v, 1); assert.equal(w.look.name, 'Chandni'); assert.equal(w.look.title, 'Hello'); assert.equal(w.look.d.c.br, LOOKS.raat.br);
  await as('owner', 'studio_save', { p_id: ID, p_rev: await rev(), p_data: draft({}, { r: 2 }) });
  await as('owner', 'studio_sell', { p_id: ID, p_rev: await rev(), p_price_paise: 89900, p_reason: 'better' });
  i = await item(); assert.equal(i.theme.v, 2); assert.equal((await look()).v, 1); assert.notEqual((await look()).d.r, 2);
  await shop('app_store_look', { p_look: { id: ID, title: 'Hello' } }); assert.equal((await look()).v, 2); assert.equal((await look()).d.r, 2);
  // sold: another kind of page is refused, and it cannot be thrown away
  assert.match((await as('owner', 'studio_save', { p_id: ID, p_rev: await rev(), p_data: draft({}, { base: 'aaina' }) })).ERROR, /another kind of shop/);
  assert.match((await as('owner', 'studio_delete', { p_id: ID })).ERROR, /has bought/);
  const off = await as('owner', 'studio_off', { p_id: ID, p_reason: 'rest' }); assert.equal(off.on_sale, false);
  assert.equal((await shop('app_store', {}, 'mangal')).items.some((x) => x.id === ID), false);   // nobody new
  assert.equal((await shop('app_store_look', { p_look: { id: ID } })).ok, true);                 // who bought it keeps it
});

test('a theme for rooms is made from a ready one, and is for hotels only', async () => {
  const data = draft({ name: 'Fort' }); data.d = { ...designOf(LOOKS.haveli), c: { ...designOf(LOOKS.haveli).c, br: '#204030' } };
  await as('owner', 'studio_save', { p_id: 'st-fort0001', p_rev: 0, p_data: data });
  const t = await as('owner', 'studio_test', { p_id: 'st-fort0001', p_slug: 'hotel-demo', p_on: true }); assert.deepEqual(t.shops.map((s) => s.slug), ['hotel-demo']);
  await as('owner', 'studio_test', { p_id: 'st-fort0001', p_slug: 'hotel-demo', p_on: false });
  await as('owner', 'studio_sell', { p_id: 'st-fort0001', p_rev: 1, p_price_paise: 99900, p_reason: null });
  assert.deepEqual((await one("select fits from public.store_items where id = 'st-fort0001'")).fits, ['hotel']);
  assert.match((await as('caller', 'studio_delete', { p_id: 'st-fort0001' })).ERROR, /only an Owner or Admin/);
  await as('owner', 'studio_delete', { p_id: 'st-fort0001' }); assert.equal(await one("select 1 as x from public.store_items where id = 'st-fort0001'"), undefined);
});

test('kept versions: the newest 40, and every sold one', async () => {
  for (let i = 0; i < 43; i += 1) await as('caller', 'studio_keep', { p_id: ID, p_label: `try ${i}` });
  const n = await one("select count(*) filter (where kind = 'kept')::int as kept, count(*) filter (where kind = 'live')::int as live from public.studio_versions where theme_id = $1", [ID]);
  assert.deepEqual(n, { kept: 40, live: 2 }); assert.equal((await as('caller', 'studio_open', { p_id: ID })).versions[0].label, 'try 42');
});

test('the check file says PASS ten times, and what was done is in the log', async () => {
  const rows = (await db.query(read('studio-1-verify.sql').replace(/^--.*$/gm, ''))).rows;
  assert.deepEqual(rows.filter((r) => r.result !== 'PASS'), []); assert.equal(rows.length, 10);
  const seen = (await db.query('select distinct what from public.admin_seen')).rows.map((r) => r.what); for (const w of ['studio_person', 'studio_new', 'studio_test', 'studio_sell', 'studio_off', 'studio_delete']) assert.ok(seen.includes(w), w);
});

test('the undo file stops while a shop owns a Studio theme, and else leaves nothing behind', async () => {
  const undo = read('studio-1-ROLLBACK.sql');
  await assert.rejects(db.exec(undo), /run app-store-2-forward.sql first/); await db.exec('rollback');
  await db.exec(read('app-store-2-forward.sql'));
  await assert.rejects(db.exec(undo), /has bought a Studio theme/); await db.exec('rollback');
  await shop('app_store_look', { p_look: null });
  await db.exec("delete from public.store_item_owned where item_id like 'st-%'; delete from public.store_item_orders where item_id like 'st-%'"); await db.exec(undo);
  assert.equal((await one("select count(*)::int as n from pg_class where relname like 'studio\\_%'")).n, 0); assert.equal((await shop('app_store')).items.some((i) => i.id.startsWith('st-')), false);
});
