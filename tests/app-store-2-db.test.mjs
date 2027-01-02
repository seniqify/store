// The App store's part 2 (supabase/app-store-2-*.sql) on a real Postgres in memory:
// more themes, widgets, connectors, orders out, and payments nobody came back for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PIN, SHOP, call, db, give, hash, KINDS, look, one, order, read, server, setUp2, shop } from './helpers/app-store-db.mjs';
import { APPS } from '../src/apps/apps.mjs';
import { LOOKS } from '../src/looks/looks.mjs';
import { shopSort } from '../src/utils/shopSort.js';
import { urlOk } from '../shared/orders-out.mjs';

test.before(setUp2);
const conf = async (slug) => (await one('select config from public.stores where slug = $1', [slug])).config;
const ids = (s) => s.items.map((i) => i.id);
const SHEET = `https://script.google.com/macros/s/${'A1b2'.repeat(8)}/exec`;
const buy = (o) => db.query('insert into public.orders (store_slug, customer_name, payment_method, paid, advance_due, advance_paid, total, status, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, now() - $9::interval) returning id', [o.slug || 'jeweller', o.name || 'A', o.method || 'cod', o.paid || false, o.due ?? null, o.adv ?? null, o.total ?? 500, o.status || 'new', o.age || '0 minutes']).then((r) => r.rows[0].id);

test('every line of the verify files passes', async () => {
  for (const [f, n] of [['app-store-2-verify.sql', 9], ['app-store-verify.sql', 9], ['app-store-3-verify.sql', 3]]) {
    const rows = (await db.exec(read(f))).at(-1).rows; assert.equal(rows.length, n);
    for (const r of rows) assert.equal(r.result, 'PASS', `${f} ${r.id} ${r.what}`);
  }
});

test('the list in the database and the lists in the code are the same things, for the same shops', async () => {
  const rows = (await db.query('select id, kind, name, fits from public.store_items')).rows; const code = { ...LOOKS, ...APPS };
  assert.deepEqual(rows.map((r) => r.id).sort(), Object.keys(code).sort());
  for (const r of rows) { const c = code[r.id]; assert.equal(r.kind, c.kind || 'theme', r.id); assert.equal(r.name, c.name, r.id); assert.deepEqual([...r.fits].sort(), [...c.fits].sort(), `${r.id} fits`); }
});

test('the database and the page agree on what kind of shop it is', async () => {
  const all = [{}, { businessType: 'product' }, { businessType: '' }, { businessType: 'something' }, { businessType: 'restaurant' }, { businessType: 'restaurant', stay: { on: 'true' } }, { businessType: 'restaurant', stay: { on: true } }, { businessType: 'restaurant', stay: { on: true, types: [{ id: 'a', rooms: [' '] }] } }, { businessType: 'restaurant', stay: { on: false, types: KINDS.rooms.stay.types } }, { businessType: 'service', stay: KINDS.rooms.stay }, ...Object.values(KINDS),
    { businessType: 'service', booking: { mode: 'quote' } }, { businessType: 'service', booking: { mode: 'visit' } }, { businessType: 'service', booking: { mode: 'off' } }, { businessType: 'product', booking: { mode: 'shop' }, stay: { on: true } }];
  for (const c of all) assert.equal((await one('select public.app_store_sort($1) as s', [JSON.stringify(c)])).s, shopSort(c), JSON.stringify(c));
});

test('each shop is offered only what is made for it', async () => {
  const s = Object.fromEntries(await Promise.all(['jeweller', 'tadka', 'rooms', 'parlour', 'askonly'].map(async (x) => [x, await shop('app_store', {}, x)])));
  assert.ok(ids(s.jeweller).includes('handloom') && !ids(s.jeweller).includes('haveli') && !ids(s.jeweller).includes('before-after'));
  assert.deepEqual(s.rooms.items.filter((i) => i.kind === 'theme').map((i) => i.id), ['safar', 'haveli', 'sahyadri', 'samudra']);
  assert.deepEqual(s.parlour.items.filter((i) => i.kind === 'theme').map((i) => i.id), ['haazir', 'aaina', 'mandap']);
  assert.equal(s.askonly.items.filter((i) => i.kind === 'theme').length, 0); assert.ok(ids(s.askonly).includes('before-after'));
  assert.equal(s.tadka.items.filter((i) => i.kind === 'theme').length, 0); assert.ok(ids(s.tadka).includes('orders-sheet') && !ids(s.tadka).includes('product-feed'));
  for (const x of Object.values(s)) assert.ok(x.items.every((i) => i.price >= 9900), 'nothing is free');
  for (const [a, b, w] of [['rooms', 'paithani', 'type'], ['rooms', 'haveli', undefined], ['parlour', 'haveli', 'type'], ['askonly', 'aaina', 'type'], ['jeweller', 'day-plan', 'type']]) assert.equal((await server('app_store_start', { p_slug: a, p_item: b, p_account: 'pocketlink' })).why, w, `${a} ${b}`);
});

test('a hotel wears a hotel theme, and its invoice says what was bought', async () => {
  await give('rooms', 'haveli'); assert.equal((await shop('app_store_look', { p_look: { id: 'haveli' } }, 'rooms')).ok, true); assert.equal((await look('rooms')).id, 'haveli');
  await give('jeweller', 'story'); await give('jeweller', 'google-analytics');
  assert.deepEqual((await db.query("select description from public.pl_invoices where store_slug in ('rooms', 'jeweller') order by description")).rows.map((r) => r.description), ['App store: Google Analytics connector', 'App store: Haveli theme', 'App store: Our story widget']);
});

test('a widget goes on with its settings, off without losing them, and by no other door', async () => {
  assert.deepEqual(await shop('app_store_app', { p_item: 'videos', p_set: {} }), { ok: false, why: 'buy' });
  assert.deepEqual(await shop('app_store_app', { p_item: 'paithani', p_set: {} }), { ok: false, why: 'buy' }, 'a theme is not a widget');
  assert.equal((await shop('app_store_app', { p_item: 'story', p_set: {} }, 'jeweller', hash('0000'))).code, '42501');
  assert.deepEqual((await shop('app_store_app', { p_item: 'story', p_set: { title: 'Us', on: 'no', url: 'https://x' } })).apps, { story: { on: true, title: 'Us' } });
  await db.query("update public.stores set config = $1 where slug = 'jeweller'", [JSON.stringify({ ...SHOP, tagline: 'From an old tab' })]);
  let c = await conf('jeweller'); assert.equal(c.tagline, 'From an old tab'); assert.deepEqual(c.apps, { story: { on: true, title: 'Us' } }, 'an ordinary save keeps them');
  await db.query("update public.stores set config = jsonb_set(config, '{apps}', '{\"videos\":{\"on\":true}}') where slug = 'jeweller'"); assert.deepEqual(Object.keys((await conf('jeweller')).apps), ['story'], 'and cannot bring one in');
  await db.query('insert into public.stores (slug, config, pin) values ($1, $2, $3)', ['fresh', JSON.stringify({ ...SHOP, apps: { story: { on: true } } }), PIN]); assert.equal((await conf('fresh')).apps, undefined);
  assert.deepEqual((await shop('app_store_app', { p_item: 'story', p_set: null })).apps.story, { on: false, title: 'Us' });
  assert.deepEqual(await shop('app_store_app', { p_item: 'story', p_set: { text: 'x'.repeat(17000) } }), { ok: false, why: 'big' });
  // The theme and the apps live side by side.
  await give('jeweller', 'mela'); await shop('app_store_look', { p_look: { id: 'mela' } }); c = await conf('jeweller'); assert.equal(c.theme.look.id, 'mela'); assert.equal(c.apps.story.title, 'Us');
});

test('a number that goes into somebody else\'s script must look like one', async () => {
  const set = (id, s) => shop('app_store_app', { p_item: id, p_set: s });
  for (const bad of ['', 'UA-12345', "G-ABC'); alert(1)", 'g-abcdefg', `G-${'A'.repeat(20)}`]) assert.equal((await set('google-analytics', { id: bad })).why, 'id', bad);
  assert.equal((await set('google-analytics', { id: 'G-ABC123DEF4' })).ok, true);
  for (const x of ['google-ads', 'clarity', 'google-search']) await give('jeweller', x);
  assert.equal((await set('google-ads', { id: 'AW-123456789' })).why, 'id'); assert.equal((await set('google-ads', { id: 'AW-123456789', label: 'AbC-D_efG-h12' })).ok, true);
  assert.equal((await set('clarity', { id: '<script>' })).why, 'id'); assert.equal((await set('clarity', { id: 'abcd1234ef' })).ok, true);
  assert.equal((await set('google-search', { token: 'short' })).why, 'id'); assert.equal((await set('google-search', { token: 'a'.repeat(43) })).ok, true);
});

test('orders are only sent to the tools we know; the address stays out of the shop\'s settings', async () => {
  await give('jeweller', 'orders-sheet'); await give('jeweller', 'orders-zapier'); const set = (id, url) => shop('app_store_app', { p_item: id, p_set: { url } });
  const good = { 'orders-sheet': [SHEET], 'orders-zapier': ['https://hooks.zapier.com/hooks/catch/123/abc/', 'https://hook.eu2.make.com/abcdef123', 'https://connect.pabbly.com/workflow/sendwebhookdata/Ijx', 'https://myshop.app.n8n.cloud/webhook/ab-cd', 'https://webhooks.integrately.com/a/webhooks/0123'] };
  const bad = ['', 'http://hooks.zapier.com/hooks/catch/1/2', 'https://hooks.zapier.com.evil.in/hooks/catch/1', 'https://evil.in/?https://hooks.zapier.com/abcde', 'https://127.0.0.1/abcdefg', 'https://hooks.zapier.com@evil.in/abcdef', 'https://script.google.com/macros/s/short/exec', `${SHEET}?x=1`, `${SHEET}\nhttps://evil.in`];
  for (const k of Object.keys(good)) for (const u of bad) { assert.equal((await set(k, u)).why, 'url', `${k} ${u}`); assert.equal(urlOk(k, u), false, `js ${u}`); }
  for (const [k, l] of Object.entries(good)) for (const u of l) { assert.equal((await set(k, u)).ok, true, u); assert.equal(urlOk(k, u), true, `js ${u}`); }
  assert.equal(JSON.stringify(await conf('jeweller')).includes('https://'), false); assert.equal((await shop('app_store')).out['orders-sheet'].url, SHEET, 'the owner sees it behind the PIN');
  assert.equal((await one("select has_table_privilege('anon', 'public.store_item_private', 'select') as x")).x, false);
  await shop('app_store_app', { p_item: 'orders-zapier', p_set: null });
});

test('a sale goes out once; what is not a sale yet waits; nothing of it can stop an order', async () => {
  await db.exec('delete from public.store_order_out; delete from public.net_seen');
  const out = async () => (await db.query('select order_id from public.store_order_out order by id')).rows.map((r) => r.order_id);
  const cod = await buy({}); const online = await buy({ method: 'online' }); const adv = await buy({ due: 100 }); await buy({ status: 'abandoned' }); await buy({ total: 0 }); await buy({ slug: 'mangal' });
  assert.deepEqual(await out(), [cod]); assert.equal((await one('select count(*)::int as n from public.net_seen')).n, 1, 'the sender is woken once');
  const k = await one('select * from public.net_seen'); assert.match(k.url, /app-store-run$/); assert.equal(k.secret, (await one("select secret from public.automation_secrets where name = 'app-store-run'")).secret);
  await db.query('update public.orders set paid = true where id = $1', [online]); await db.query('update public.orders set advance_paid = 100 where id = $1', [adv]); await db.query('update public.orders set paid = true where id = $1', [cod]);
  assert.deepEqual(await out(), [cod, online, adv]);
  const old = await buy({ age: '1 hour' }); assert.ok(!(await out()).includes(old), 'from before the sheet was connected'); await db.query('update public.orders set paid = true where id = $1', [old]); assert.equal((await out()).length, 3);
  await db.exec('alter table public.store_order_out rename to gone'); assert.ok(await buy({}), 'the order is saved even when the sending is broken'); await db.exec('alter table public.gone rename to store_order_out');
});

test('sending: taken once, tried again later, and given up after eight times', async () => {
  const jobs = await server('app_store_out_take', { p_limit: 20 }); assert.equal(jobs.length, 3); assert.equal(jobs[0].url, SHEET); assert.equal(jobs[0].order.total, 500); assert.equal(jobs[0].test, false);
  assert.deepEqual(await server('app_store_out_take', { p_limit: 20 }), [], 'nobody else gets them meanwhile');
  const [a, b, c] = jobs.map((j) => j.id); const st = (id) => one('select state, tries, last_status, next_at > now() + interval \'1 minute\' as later from public.store_order_out where id = $1', [id]);
  await server('app_store_out_done', { p_id: a, p_ok: true, p_status: 200 }); await server('app_store_out_done', { p_id: b, p_ok: false, p_status: 500 }); await server('app_store_out_done', { p_id: c, p_ok: true, p_status: 200 });
  assert.deepEqual(await st(a), { state: 'sent', tries: 1, last_status: 200, later: true }); assert.deepEqual(await st(b), { state: 'waiting', tries: 1, last_status: 500, later: true });
  for (let i = 0; i < 7; i += 1) { await db.query('update public.store_order_out set next_at = now() where id = $1', [b]); assert.equal((await server('app_store_out_take', { p_limit: 5 })).length, 1); await server('app_store_out_done', { p_id: b, p_ok: false, p_status: 0 }); }
  assert.equal((await st(b)).state, 'failed'); const o = (await shop('app_store')).out['orders-sheet']; assert.deepEqual([o.on, o.sent, o.failed, o.last.state], [true, 2, 1, 'sent']);
  assert.match((await call('anon', 'app_store_out_take', { p_limit: 1 })).ERROR, /permission denied/);
});

test('"Send a test" is for the owner, and not more than once in 20 seconds', async () => {
  assert.equal((await shop('app_store_out_test', { p_item: 'orders-zapier' })).why, 'url', 'switched off'); assert.equal((await shop('app_store_out_test', { p_item: 'orders-sheet' }, 'jeweller', hash('1'))).code, '42501');
  assert.equal((await shop('app_store_out_test', { p_item: 'orders-sheet' })).ok, true); assert.equal((await shop('app_store_out_test', { p_item: 'orders-sheet' })).why, 'wait');
  const [j] = await server('app_store_out_take', { p_limit: 5 }); assert.equal(j.test, true); assert.equal(j.order, null); await server('app_store_out_done', { p_id: j.id, p_ok: true, p_status: 200 }); assert.equal((await shop('app_store')).out['orders-sheet'].last.test, true);
});

test('payments nobody came back for: asked often while fresh, then less, for seven days', async () => {
  await db.exec("delete from public.store_item_orders where status = 'created'"); const due = async () => (await db.query('select * from public.app_store_due(20)')).rows.map((r) => r.razorpay_order_id).sort();
  await order('mangal', 'mul', 'o_new', 49900, '30 seconds'); await order('mangal', 'mul', 'o_fresh', 49900, '5 minutes'); await order('mangal', 'mul', 'o_day', 49900, '1 day'); await order('mangal', 'mul', 'o_old', 49900, '8 days');
  assert.deepEqual(await due(), ['o_day', 'o_fresh']); assert.deepEqual(await due(), [], 'not again at once');
  await db.exec("update public.store_item_orders set checked_at = now() - interval '6 minutes' where status = 'created'"); assert.deepEqual(await due(), ['o_fresh', 'o_new'].filter((x) => x !== 'o_new'));
  await db.exec("update public.store_item_orders set checked_at = now() - interval '3 hours' where status = 'created'"); assert.deepEqual(await due(), ['o_day', 'o_fresh']);
});

test('Admin sees what each thing is and how many shops use it', async () => {
  await db.exec("set test.admin = 'yes'"); await shop('app_store_app', { p_item: 'story', p_set: { text: 'Hello' } });
  const a = await call('authenticated', 'admin_app_store', {}); const g = (id) => a.items.find((i) => i.id === id); await db.exec('reset test.admin');
  assert.equal(a.items.length, 48); assert.deepEqual([g('story').kind, g('story').worn, g('story').sold], ['widget', 1, 1]); assert.deepEqual([g('mela').worn, g('haveli').worn, g('orders-zapier').worn], [1, 1, 0]);
});

test('a shop deleted for good takes its addresses with it', async () => {
  await db.query("update public.stores set config = '{\"purgedAt\":\"now\"}' where slug = 'jeweller'");
  assert.equal((await one("select count(*)::int as n from public.store_item_private where store_slug = 'jeweller'")).n, 0); assert.equal((await one("select count(*)::int as n from public.store_order_out where store_slug = 'jeweller'")).n, 0);
});

test('the timer, and the way back to part 1', async () => {
  await db.exec(read('app-store-2-schedule.sql')); await db.exec(read('app-store-2-schedule.sql')); const j = (await db.query('select * from cron.job')).rows; assert.equal(j.length, 1); assert.match(j[0].command, /automation_secrets where name = 'app-store-run'/);
  await db.exec(read('app-store-2-ROLLBACK.sql')); await db.exec(read('app-store-forward.sql')); const rows = (await db.exec(read('app-store-verify.sql'))).at(-1).rows; for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
  assert.deepEqual((await shop('app_store', {}, 'mangal')).items.map((i) => i.id), ['paithani', 'vitrine', 'mul', 'sprint', 'circuit', 'bazaar']); assert.ok(await buy({}), 'orders go on'); assert.ok((await one("select count(*)::int as n from public.store_item_owned")).n > 5, 'what was paid is kept');
  await db.exec(read('app-store-2-forward.sql')); assert.equal((await one('select count(*)::int as n from public.store_items')).n, 37);
  assert.ok(!/service_role_key|eyJ|[0-9a-f]{40}/i.test(readFileSync(new URL('../supabase/app-store-2-schedule.sql', import.meta.url), 'utf8')));
});
