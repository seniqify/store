// PocketLink Studio, part 2 (supabase/studio-2-forward.sql) on the real SQL: longer
// designs, what an owner fills in for a theme, and the team's photos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, give, one, read, shop } from './helpers/app-store-db.mjs';
import { setUp4, as, store, WHO } from './helpers/studio-db.mjs';
import { emptyDoc } from '../src/studio/studioLogic.mjs';
import { cleanDesign, MOST, OWN } from '../src/looks/design.mjs';
import { startWith } from '../src/studio/pieces.mjs';

await setUp4();
const wear = async (p_look) => { const r = await shop('app_store_look', { p_look }); return r.data ?? r; };
const ID = 'st-bb22cc33'; const shopLook = async (s = 'jeweller') => (await one('select config from public.stores where slug = $1', [s])).config.theme;
const long = 'Word '.repeat(139);
const doc = (d = {}) => ({ ...emptyDoc(), name: 'Diwali', suits: 'Gifts', about: 'Lamps and gifts on a warm page.', gives: ['A video', 'A countdown'], d: { ...emptyDoc().d, ...d } });
const full = () => { let d = { ...emptyDoc().d, top: Array.from({ length: MOST }, (_, i) => ({ t: 'text', title: `A heading ${i}`, x: long, b: { pt: 100, pb: 100, w: 'wide', ta: 'center', bg: 'p3', dk: 60 } })) }; for (const w of ['hd', 'ft', 'ct']) d = startWith(d, w, { hd: 'three', ft: 'photos', ct: 'more' }[w]); return cleanDesign(d); };

test('every line of the check says PASS', async () => {
  const rows = (await db.query(read('studio-2-verify.sql'))).rows; assert.equal(rows.length, 7); assert.deepEqual(rows.filter((r) => r.result !== 'PASS'), []);
});

test('the longest page Studio can make is taken; a longer one is refused in plain words', async () => {
  const d = full(); const size = JSON.stringify(d).length; assert.ok(size > 12000 && size < 40000, String(size)); assert.ok(OWN.hd.most * 200 + OWN.ft.most * 200 + OWN.ct.most * 200 < 20000);
  const r = await as('owner', 'studio_save', { p_id: ID, p_rev: 0, p_data: doc(d) }); assert.equal(r.ok, true, JSON.stringify(r));
  assert.match((await as('owner', 'studio_save', { p_id: ID, p_rev: r.rev, p_data: doc({ ...d, extra: 'x'.repeat(40000) }) })).ERROR, /too long/);
  assert.match((await as('owner', 'studio_save', { p_id: ID, p_rev: r.rev, p_data: doc({ ...d, list: '<b>' }) })).ERROR, /not complete/);
});

test('what the owner fills in stays with the theme, over other themes and while no theme is worn', async () => {
  const o = await one('select draft, rev from public.studio_themes where id = $1', [ID]); assert.equal((await as('owner', 'studio_sell', { p_id: ID, p_rev: o.rev, p_price_paise: 49900, p_reason: null })).ok, true);
  for (const id of [ID, 'raat']) await give('jeweller', id);
  const own = { questions: { list: [{ q: 'Is it real silver?', a: 'Yes, 925. Price < 500.' }] }, coupon: { codes: ['DIWALI'] } };
  let r = await wear({ id: ID, title: 'Hello', own }); assert.equal(r.ok, true, JSON.stringify(r)); assert.deepEqual(r.look.own, own); assert.ok(r.look.d.top.length); assert.deepEqual((await shopLook()).look.own, own);
  r = await wear({ id: 'raat' }); assert.deepEqual(r.look.own, own, 'an older page that says nothing about it takes nothing away');
  assert.equal((await wear(null)).look, null); let t = await shopLook(); assert.equal(t.look, undefined); assert.deepEqual(t.lookOwn, own);
  r = await wear({ id: ID }); assert.deepEqual(r.look.own, own); t = await shopLook(); assert.equal(t.lookOwn, undefined);
  r = await wear({ id: ID, own: null }); assert.equal(r.look.own, undefined); await wear(null); assert.equal((await shopLook()).lookOwn, undefined);
  assert.deepEqual(await wear({ id: ID, own: { story: { text: 'x'.repeat(20001) } } }), { ok: false, why: 'big' }); assert.equal((await shopLook()).look, undefined);
  assert.equal((await wear({ id: ID, own: 'words' })).look.own, undefined);
});

test('the folder of the team: the team adds and looks, nobody else; shops upload as before', async () => {
  const add = (who, name) => store(who, "insert into storage.objects (bucket_id, name) values ('product-images', $1)", [name]);
  for (const who of ['owner', 'admin']) assert.deepEqual(await add(who, `_studio/${who}.jpg`), []);
  for (const who of ['', 'viewer', 'finance', 'caller', 'stranger']) assert.match((await add(who, `_studio/no-${who}.jpg`)).ERROR, /row-level security/, who);
  for (const who of ['', 'caller']) assert.deepEqual(await add(who, `some-shop/${who || 'anon'}.jpg`), []);
  await as('owner', 'studio_people_set', { p_user: WHO.caller, p_on: true }); assert.deepEqual(await add('caller', '_studio/made.jpg'), []);
  assert.deepEqual((await store('owner', 'select name from storage.objects order by name')).map((x) => x.name), ['_studio/admin.jpg', '_studio/made.jpg', '_studio/owner.jpg']);
  assert.deepEqual(await store('viewer', 'select name from storage.objects'), []); assert.deepEqual(await store('', 'select name from storage.objects'), []);
  await db.exec("create policy shops_all on storage.objects for all to public using (bucket_id = 'product-images')");
  await store('', "delete from storage.objects where name like '\\_studio/%'"); await store('', "update storage.objects set name = '_studio/stolen.jpg' where name = 'some-shop/anon.jpg'"); await store('', "update storage.objects set name = 'x/y.jpg' where name = '_studio/owner.jpg'");
  assert.deepEqual((await db.query("select name from storage.objects where name like '\\_studio/%' order by 1")).rows.map((x) => x.name), ['_studio/admin.jpg', '_studio/made.jpg', '_studio/owner.jpg']);
  await db.exec('drop policy shops_all on storage.objects');
});

test('undo: part 1 again, and the themes stay', async () => {
  await assert.rejects(db.exec(read('studio-2-ROLLBACK.sql')), /studio-1-forward/); await db.exec('rollback').catch(() => {});
  await db.exec(read('studio-1-forward.sql')); await db.exec(read('studio-2-ROLLBACK.sql'));
  assert.equal((await db.query("select 1 from pg_policies where policyname like 'studio%'")).rows.length, 0); assert.ok(await one('select 1 from public.studio_themes where id = $1', [ID]));
  await db.exec(read('studio-2-forward.sql')); assert.deepEqual((await db.query(read('studio-2-verify.sql'))).rows.filter((r) => r.result !== 'PASS'), []);
});
