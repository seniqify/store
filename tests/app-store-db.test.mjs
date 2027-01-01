// The App store's money and ownership (supabase/app-store-*.sql) on a real
// Postgres (in memory), with the live invoice code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PIN, SHOP, call, db, hash, look, one, order, read, server, setUp, shop } from './helpers/app-store-db.mjs';

test.before(setUp);

test('every line of the verify file passes', async () => {
  const rows = (await db.exec(read('app-store-verify.sql'))).at(-1).rows;
  assert.equal(rows.length, 9); for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
});

test('the shop sees six themes, each with a price, and owns none', async () => {
  const s = await shop('app_store');
  assert.deepEqual(s.items.map((i) => [i.id, i.price / 100]), [['paithani', 699], ['vitrine', 999], ['mul', 499], ['sprint', 699], ['circuit', 699], ['bazaar', 399]]);
  assert.ok(s.items.every((i) => i.price > 0 && i.bought === null)); assert.equal(s.look, null); assert.equal(s.waiting, 0);
  assert.equal((await shop('app_store', {}, 'jeweller', hash('9999'))).code, '42501', 'a wrong PIN sees nothing');
});

test('a theme that was not paid for cannot be worn, by any door', async () => {
  assert.deepEqual(await shop('app_store_look', { p_look: { id: 'vitrine' } }), { ok: false, why: 'buy' });
  await db.query("update public.stores set config = jsonb_set(config, '{theme,look}', '{\"id\":\"vitrine\"}') where slug = 'jeweller'");
  assert.equal(await look(), null, 'an ordinary save cannot bring one in');
  await db.query('insert into public.stores (slug, config, pin) values ($1, $2, $3)', ['fresh', JSON.stringify({ ...SHOP, theme: { look: { id: 'vitrine' } } }), PIN]);
  assert.equal(await look('fresh'), null, 'nor can a new shop');
  for (const fn of ['app_store_start', 'app_store_paid']) assert.match((await call('anon', fn, fn === 'app_store_start' ? { p_slug: 'jeweller', p_item: 'vitrine', p_account: 'pocketlink' } : { p_order_id: 'x', p_payment_id: 'pay_x', p_amount_paise: 1 })).ERROR, /permission denied/);
});

test('paying: the price is the list\'s, the same order is used again, and it counts once', async () => {
  let s = await server('app_store_start', { p_slug: 'jeweller', p_item: 'paithani', p_account: 'pocketlink' });
  assert.deepEqual(s, { amount: 69900, name: 'Paithani', order_id: null });
  await order('jeweller', 'paithani', 'order_A', 69900);
  s = await server('app_store_start', { p_slug: 'jeweller', p_item: 'paithani', p_account: 'pocketlink' }); assert.equal(s.order_id, 'order_A');
  assert.equal((await server('app_store_start', { p_slug: 'jeweller', p_item: 'paithani', p_account: 'first' })).order_id, null, 'never an order of another account');
  assert.equal((await shop('app_store')).waiting, 1);
  assert.match((await server('app_store_paid', { p_order_id: 'order_A', p_payment_id: 'pay_A', p_amount_paise: 100 })).ERROR, /amount does not match/);
  assert.equal((await shop('app_store')).items[0].bought, null);
  assert.deepEqual(await server('app_store_paid', { p_order_id: 'order_A', p_payment_id: 'pay_A', p_amount_paise: 69900 }), { ok: true, item: 'paithani', again: false });
  assert.deepEqual(await server('app_store_paid', { p_order_id: 'order_A', p_payment_id: 'pay_A', p_amount_paise: 69900 }), { ok: true, item: 'paithani', again: true });
  const mine = (await shop('app_store')).items.find((i) => i.id === 'paithani'); assert.ok(mine.bought); assert.equal(mine.paid, 69900);
  assert.deepEqual(await server('app_store_start', { p_slug: 'jeweller', p_item: 'paithani', p_account: 'pocketlink' }), { why: 'owned' });
  assert.deepEqual(await server('app_store_start', { p_slug: 'jeweller', p_item: 'nothing', p_account: 'pocketlink' }), { why: 'item' });
  assert.deepEqual(await server('app_store_start', { p_slug: 'tadka', p_item: 'paithani', p_account: 'pocketlink' }), { why: 'type' });
});

test('the payment has one GST invoice, with the tax inside the price and no SAC code', async () => {
  const r = (await db.query("select * from public.pl_invoices where store_slug = 'jeweller'")).rows; assert.equal(r.length, 1);
  const [i] = r; assert.equal(i.kind, 'app'); assert.equal(i.status, 'issued'); assert.equal(i.description, 'App store: Paithani theme'); assert.equal(i.sac, null);
  assert.equal(i.amount_paise, 69900); assert.equal(i.taxable_paise + i.cgst_paise + i.sgst_paise + i.igst_paise, 69900); assert.ok(i.cgst_paise > 5000);
  await db.query("insert into public.wallet_topups (store_slug, razorpay_order_id, amount_paise, account) values ('jeweller', 'order_C', 15000, 'pocketlink')");
  await db.query("update public.wallet_topups set status = 'paid', razorpay_payment_id = 'pay_C', paid_at = now() where razorpay_order_id = 'order_C'");
  assert.equal((await one("select sac from public.pl_invoices where kind = 'coins'")).sac, '998599', 'Coins keep theirs');
});

test('a bought theme goes on, comes off, and no other save touches it', async () => {
  const r = await shop('app_store_look', { p_look: { id: 'paithani', title: '  For the   big day ', photo: '12', color: 'shop', evil: '<script>' } });
  assert.deepEqual(r, { ok: true, look: { id: 'paithani', title: 'For the big day', photo: '12', color: 'shop' } });
  let c = (await one("select config from public.stores where slug = 'jeweller'")).config; assert.equal(c.theme.banner, 'mesh'); assert.equal(c.businessName, 'Demo Jewellery');
  // The dashboard saves the whole shop from a tab opened before.
  await db.query("update public.stores set config = $1 where slug = 'jeweller'", [JSON.stringify({ ...SHOP, tagline: 'New line' })]);
  c = (await one("select config from public.stores where slug = 'jeweller'")).config; assert.equal(c.tagline, 'New line'); assert.equal(c.theme.look.id, 'paithani');
  await db.query("update public.stores set config = $1 where slug = 'jeweller'", [JSON.stringify({ ...SHOP, theme: null })]); assert.equal((await look()).id, 'paithani');
  await db.query("update public.stores set config = jsonb_set(config, '{theme,look,id}', '\"vitrine\"') where slug = 'jeweller'"); assert.equal((await look()).id, 'paithani', 'cannot swap it for another');
  assert.deepEqual(await shop('app_store_look', { p_look: null }), { ok: true, look: null }); assert.equal(await look(), null);
  assert.deepEqual(await shop('app_store_look', { p_look: { id: 'paithani' } }, 'mangal'), { ok: false, why: 'buy' }, 'what one shop bought is not another shop\'s');
  assert.equal((await shop('app_store_look', { p_look: { id: 'paithani' } }, 'jeweller', hash('0'))).code, '42501');
  await shop('app_store_look', { p_look: { id: 'paithani' } });
});

test('Admin: prices, what sold, and a theme paid for twice', async () => {
  assert.match((await call('authenticated', 'admin_app_store', {})).ERROR, /not on the admin team/);
  await db.exec("set test.admin = 'yes'");
  const set = (p, on, why = 'new price') => call('authenticated', 'admin_app_store_set', { p_item: 'paithani', p_price_paise: p, p_on_sale: on, p_reason: why });
  for (const p of [0, -100, null, 99950]) assert.match((await set(p, true)).ERROR, /nothing in the App store is free/);
  assert.match((await set(50000, true, '')).ERROR, /write a reason/); await set(59900, false);
  assert.deepEqual(await one('select * from public.admin_seen'), { what: 'app_store_item', target: 'paithani', before: { price: 699, on_sale: true }, after: { price: 599, on_sale: false }, reason: 'new price' });
  assert.ok((await shop('app_store')).items.some((i) => i.id === 'paithani'), 'who bought it still has it'); assert.ok(!(await shop('app_store', {}, 'mangal')).items.some((i) => i.id === 'paithani'));
  assert.deepEqual(await server('app_store_start', { p_slug: 'mangal', p_item: 'paithani', p_account: 'pocketlink' }), { why: 'item' });
  await order('jeweller', 'paithani', 'order_B', 69900, '2 days'); assert.equal((await server('app_store_paid', { p_order_id: 'order_B', p_payment_id: 'pay_B', p_amount_paise: 69900 })).again, true);
  const a = await call('authenticated', 'admin_app_store', {}); const p = a.items.find((i) => i.id === 'paithani');
  assert.deepEqual([p.price, p.on_sale, p.sold, p.money, p.worn], [59900, false, 2, 139800, 1]);
  assert.deepEqual(a.sales.map((s) => [s.payment_id, s.shop, s.twice]), [['pay_B', 'Demo Jewellery', true], ['pay_A', 'Demo Jewellery', false]]);
  await db.exec("reset test.admin");
});

test('the rollback keeps what was paid', async () => {
  await db.exec(read('app-store-ROLLBACK.sql'));
  assert.equal((await one('select count(*)::int as n from public.store_item_orders')).n, 2); assert.equal(await one("select to_regprocedure('public.app_store(text,text)') as f").then((r) => r.f), null);
  await db.exec("delete from public.pl_invoices where kind = 'app'; delete from public.store_item_owned; delete from public.store_item_orders"); await db.exec(read('app-store-ROLLBACK.sql'));
  assert.equal((await one("select to_regclass('public.store_items') as t")).t, null);
  assert.match((await one("select prosrc as s from pg_proc where proname = 'pl_invoice_record'")).s, /p_kind not in \('plan', 'coins'\)/);
  await db.exec(read('app-store-forward.sql')); const rows = (await db.exec(read('app-store-verify.sql'))).at(-1).rows;
  assert.ok(rows.filter((r) => r.id !== 'S7').every((r) => r.result === 'PASS'), 'it can be put back');
});
