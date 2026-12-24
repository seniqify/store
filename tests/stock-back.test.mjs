// A cancelled order gives its items back to the stock (supabase/stock-back-*.sql),
// on a real Postgres 17: run twice, checked with its own verify file, and undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { STOCK_BACK_FROM, stockWentBack } from '../src/utils/stockCount.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r/g, '');
const rd = (f) => src(`supabase/${f}`);
const old = rd('size-stock-forward.sql');
const oldFn = old.slice(old.indexOf('create or replace function public.decrement_stock_on_order()'), old.indexOf('$fn$;') + 5);

const shoe = (over = {}) => ({ id: 'shoe', name: 'Chappal', stock: 8,
  variants: { label: 'Size', options: [{ name: '8', stock: 0 }, { name: '9', stock: 3 }, { name: '10', stock: 5 }] }, ...over });
const PRODUCTS = [{ id: 'tea', name: 'Tea', stock: 10 }, shoe(), { id: 'free', name: 'Not counted', price: 5 }, { name: 'No id', stock: 4 }];

async function shop({ forward = true } = {}) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create table public.stores (slug text primary key, config jsonb not null);
    create table public.orders (id uuid primary key default gen_random_uuid(), store_slug text, status text default 'new', items jsonb, paid boolean default false, notes text);
    ${oldFn}
    create trigger trg_decrement_stock after insert on public.orders for each row execute function public.decrement_stock_on_order();`);
  await db.query('insert into public.stores values ($1, $2), ($3, $4)', ['s', { businessName: 'S', products: PRODUCTS }, 'plain', { products: [{ id: 'x', name: 'X' }] }]);
  if (forward) { await db.exec(rd('stock-back-forward.sql')); await db.exec(rd('stock-back-forward.sql')); }
  const products = async () => (await db.query("select config -> 'products' p from public.stores where slug = 's'")).rows[0].p;
  return {
    db, products,
    order: async (items, over = {}) => (await db.query('insert into public.orders (store_slug, status, items) values ($1, $2, $3) returning id', [over.slug || 's', over.status || 'new', JSON.stringify(items)])).rows[0].id,
    set: (id, status) => db.query('update public.orders set status = $2 where id = $1', [id, status]),
    left: async () => { const p = await products(); return { tea: p[0].stock, shoe: p[1].stock, sizes: p[1].variants?.options.map((o) => o.stock), noId: p[3]?.stock }; },
    note: async (id) => (await db.query('select taken, back_at is not null as back from public.order_stock where order_id = $1', [id])).rows[0],
    verify: async () => (await db.exec(rd('stock-back-verify.sql'))).at(-1).rows,
  };
}
const START = { tea: 10, shoe: 8, sizes: [0, 3, 5], noId: 4 };

test('cancel gives back, restore takes again, each only once', async () => {
  const s = await shop();
  const id = await s.order([{ productId: 'tea', name: 'Tea', qty: 3 }, { productId: 'shoe', name: 'Chappal', qty: 2, variant: '9, Red' }, { productId: 'free', name: 'Not counted', qty: 9 }, { name: 'No id', qty: 1 }]);
  const after = { tea: 7, shoe: 6, sizes: [0, 1, 5], noId: 3 };
  assert.deepEqual(await s.left(), after);
  await s.set(id, 'confirmed');
  assert.deepEqual(await s.left(), after, 'accepting changes nothing');
  await s.set(id, 'cancelled');
  assert.deepEqual(await s.left(), START);
  await s.set(id, 'cancelled');
  await s.db.query("update public.orders set notes = 'x' where id = $1", [id]);
  assert.deepEqual(await s.left(), START, 'a second cancel, or a note on it, gives nothing more');
  await s.set(id, 'new');
  assert.deepEqual(await s.left(), after);
  await s.set(id, 'dispatched'); await s.set(id, 'delivered');
  assert.deepEqual(await s.left(), after);
  await s.set(id, 'cancelled');
  assert.deepEqual(await s.left(), START);
  assert.deepEqual((await s.verify()).filter((r) => r.result !== 'PASS'), []);
});

test('only what was really taken goes back', async () => {
  const s = await shop();
  const id = await s.order([{ productId: 'shoe', name: 'Chappal', qty: 5, variant: '9' }, { productId: 'shoe', name: 'Chappal', qty: 1, variant: '8' }]);
  assert.deepEqual((await s.left()).sizes, [0, 0, 5]);
  assert.deepEqual((await s.note(id)).taken, [{ productId: 'shoe', name: 'Chappal', variant: '9', qty: 3 }], '3 were left of the 5 they asked for, and none of size 8');
  await s.set(id, 'cancelled');
  assert.deepEqual(await s.left(), START);
});

test('restoring takes no more than is left, and a later cancel gives back just that', async () => {
  const s = await shop();
  const id = await s.order([{ productId: 'tea', name: 'Tea', qty: 6 }]);
  await s.set(id, 'cancelled');
  await s.order([{ productId: 'tea', name: 'Tea', qty: 8 }]);
  assert.equal((await s.left()).tea, 2);
  await s.set(id, 'new');
  assert.equal((await s.left()).tea, 0);
  await s.set(id, 'cancelled');
  assert.equal((await s.left()).tea, 2);
});

test('the shop changed its products meanwhile', async () => {
  const s = await shop();
  const id = await s.order([{ productId: 'tea', name: 'Tea', qty: 2 }, { productId: 'shoe', name: 'Chappal', qty: 1, variant: '10' }]);
  const save = (p) => s.db.query("update public.stores set config = jsonb_set(config, '{products}', $1) where slug = 's'", [JSON.stringify(p)]);
  await save([{ id: 'tea', name: 'Masala tea', stock: 20 }, { id: 'shoe', name: 'Chappal', stock: 7 }]);     // renamed and counted again; sizes in one count now
  await s.set(id, 'cancelled');
  assert.deepEqual((await s.products()).map((p) => p.stock), [22, 8]);
  await s.set(id, 'new');
  await save([{ id: 'tea', name: 'Masala tea' }]);                                                           // not counted any more, and the other is gone
  await s.set(id, 'cancelled');
  assert.deepEqual(await s.products(), [{ id: 'tea', name: 'Masala tea' }]);
  assert.equal((await s.note(id)).back, true);
});

test('orders with nothing to give back are left alone', async () => {
  const s = await shop();
  const cart = await s.order([{ productId: 'tea', name: 'Tea', qty: 2 }], { status: 'abandoned' });
  await s.set(cart, 'cancelled'); await s.set(cart, 'new');
  const plain = await s.order([{ productId: 'x', name: 'X', qty: 2 }], { slug: 'plain' });
  await s.set(plain, 'cancelled');
  const odd = await s.order([{ productId: 'tea', qty: 'lots' }, 'x', { productId: 'tea', qty: -4 }]);
  await s.set(odd, 'cancelled');
  assert.deepEqual(await s.left(), START);
  assert.equal((await s.db.query('select count(*)::int n from public.order_stock')).rows[0].n, 0);
});

test('an order from before is not guessed at', async () => {
  const s = await shop({ forward: false });
  const id = await s.order([{ productId: 'tea', name: 'Tea', qty: 3 }]);
  await s.db.exec(rd('stock-back-forward.sql'));
  await s.set(id, 'cancelled');
  assert.equal((await s.left()).tea, 7);
});

test('a stock count that breaks never stops the order or the cancel', async () => {
  const s = await shop();
  const id = await s.order([{ productId: 'tea', name: 'Tea', qty: 3 }]);
  await s.db.exec("create function public.boom() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$; create trigger boom before update on public.stores for each row execute function public.boom();");
  await s.set(id, 'cancelled');
  assert.equal((await s.db.query('select status from public.orders where id = $1', [id])).rows[0].status, 'cancelled');
  assert.deepEqual([(await s.note(id)).back, (await s.left()).tea], [false, 7], 'both stay as they were, together');
  assert.ok(await s.order([{ productId: 'tea', name: 'Tea', qty: 1 }]));
});

test('deleting an order takes its note along, and visitors see none of it', async () => {
  const s = await shop();
  const id = await s.order([{ productId: 'tea', name: 'Tea', qty: 3 }]);
  await s.db.exec('set role anon');
  await assert.rejects(s.db.query('select * from public.order_stock'), /permission denied/);
  await assert.rejects(s.db.query("select public.stock_move('[]', '[]', true)"), /permission denied/);
  await s.db.exec('reset role');
  await s.db.query('delete from public.orders where id = $1', [id]);
  assert.equal(await s.note(id), undefined);
});

test('new orders count exactly as before, and the undo file brings the old rule back', async () => {
  const [a, b] = [await shop({ forward: false }), await shop()];
  const lines = [[{ productId: 'tea', qty: 2 }, { productId: 'tea', qty: 1.5 }], [{ productId: 'gone', name: 'Tea', qty: 1 }], [{ productId: 'shoe', qty: 1, variant: '10, Tan' }, { productId: 'shoe', qty: 9, variant: '9' }], [{ productId: 'shoe', qty: 1, variant: 'XL' }], [{ name: 'No id' }]];
  for (const l of lines) { await a.order(l); await b.order(l); assert.deepEqual(await b.products(), await a.products()); }
  await b.db.exec(rd('stock-back-ROLLBACK.sql')); await b.db.exec(rd('stock-back-ROLLBACK.sql'));
  const id = await b.order(lines[0]); await a.order(lines[0]); await b.set(id, 'cancelled');
  assert.deepEqual(await b.products(), await a.products());
  await b.db.exec(rd('stock-back-forward.sql'));
  assert.deepEqual((await b.verify()).filter((r) => r.result !== 'PASS'), []);
});

test('the owner is told only when something went back', () => {
  const o = (over = {}) => ({ status: 'cancelled', created_at: STOCK_BACK_FROM, items: [{ productId: 'tea', name: 'Tea', qty: 1 }], ...over });
  assert.equal(stockWentBack(o(), PRODUCTS), true);
  assert.equal(stockWentBack(o({ status: 'new' }), PRODUCTS), false);
  assert.equal(stockWentBack(o({ created_at: '2026-12-20T10:00:00Z' }), PRODUCTS), false, 'an older order');
  assert.equal(stockWentBack(o({ items: [{ productId: 'free' }] }), PRODUCTS), false, 'a product that is not counted');
  assert.equal(stockWentBack(o({ items: [{ name: 'No id' }] }), PRODUCTS), true);
  assert.equal(stockWentBack(o({ items: null }), PRODUCTS), false);
  assert.equal(stockWentBack(null, undefined), false);
  assert.match(src('src/components/manage/OrdersTab.jsx'), /stockWentBack\(o, store\.products\)/);
  assert.match(src('src/components/manage/PaymentsTab.jsx'), /stockWentBack\(\{ \.\.\.o, status: 'cancelled' \}, products\)/);
});
