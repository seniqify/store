// orders-phone-index (2026-12-24): on a big shop the abandoned carts query ran
// past the API's 3 s limit, because "has this customer ordered since?" re-read
// the shop's orders for every customer. One index on the phone number fixes it.
// The SQL runs in PGlite with the live functions and the live indexes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');
const FORWARD = read('supabase/orders-phone-index-forward.sql');
const VERIFY = read('supabase/orders-phone-index-verify.sql');
const ROLLBACK = read('supabase/orders-phone-index-ROLLBACK.sql');
const PRIVATE = read('supabase/abandoned-private-forward.sql');
const fnBlock = (head) => {
  const i = PRIVATE.indexOf(head);
  return PRIVATE.slice(i, PRIVATE.indexOf('$function$;', PRIVATE.indexOf('as $function$', i)) + '$function$;'.length);
};

/** A shop the size of our biggest one: 3,700 orders and 4,700 abandoned carts. */
async function bigShop() {
  const db = new PGlite();
  await db.exec(`
    create table public.orders (
      id uuid primary key default gen_random_uuid(), store_slug text not null, status text,
      customer_name text, customer_phone text, destination text, items jsonb default '[]', total numeric,
      created_at timestamptz not null default now());
    create index orders_store_idx on public.orders (store_slug, created_at desc);
    create index idx_orders_store_slug on public.orders (store_slug);
    create function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean
      language sql volatile as $$ select p_hashed_pin = 'good' $$;`);
  await db.exec(fnBlock('create or replace function public.get_store_abandoned_carts(p_slug'));
  await db.exec(fnBlock('create or replace function public.get_store_abandoned_carts_since('));
  // A third of the abandoned customers also ordered: some after the cart, some before.
  await db.exec(`
    insert into public.orders (store_slug, status, customer_phone, total, created_at)
      select 'big', 'confirmed', (9000000000 + g % 3500)::text, 100, now() - make_interval(mins => g * 25) from generate_series(1, 3700) g;
    insert into public.orders (store_slug, status, customer_phone, total, created_at)
      select 'big', 'abandoned', case when g % 3 = 0 then (9000000000 + g % 3500)::text else (8000000000 + g % 3000)::text end,
             100, now() - make_interval(mins => g * 18) from generate_series(1, 4700) g;
    insert into public.orders (store_slug, status, customer_phone, total, created_at)
      select 's' || g % 40, 'confirmed', (7000000000 + g)::text, 100, now() - make_interval(mins => g) from generate_series(1, 1500) g;
    analyze public.orders;`);
  return db;
}
const RECENT = "select id, created_at, attempts from public.get_store_abandoned_carts('big', 'good')";
const ALL = "select id, created_at, attempts from public.get_store_abandoned_carts_since('big', 'good', null)";
// The function's own question, as the planner sees it.
const QUESTION = `explain (format json) with t as (select distinct on (a.customer_phone) a.customer_phone, a.created_at
    from public.orders a where a.store_slug = 'big' and lower(coalesce(a.status, '')) = 'abandoned' order by a.customer_phone, a.created_at desc)
  select 1 from t where not exists (select 1 from public.orders r where r.store_slug = 'big' and r.customer_phone = t.customer_phone
    and lower(coalesce(r.status, '')) <> 'abandoned' and r.created_at >= t.created_at)`;

test('the index changes the speed and not one row of either list', async () => {
  const db = await bigShop();
  const timed = async (sql) => { const t = performance.now(); const { rows } = await db.query(sql); return { rows, ms: performance.now() - t }; };
  const before = [await timed(RECENT), await timed(ALL)];
  assert.ok(before[0].rows.length > 1000, 'the shop is big enough to matter');
  assert.ok(before[1].rows.length > before[0].rows.length);
  await db.exec(FORWARD);
  await db.exec(FORWARD);   // twice is harmless
  const after = [await timed(RECENT), await timed(ALL)];
  assert.deepEqual(after[0].rows, before[0].rows);
  assert.deepEqual(after[1].rows, before[1].rows);
  // About 30x faster here; 4x leaves room for a busy computer.
  for (const i of [0, 1]) assert.ok(after[i].ms * 4 < before[i].ms, `${Math.round(before[i].ms)} ms -> ${Math.round(after[i].ms)} ms`);
  assert.match(JSON.stringify((await db.query(QUESTION)).rows), /orders_store_phone_idx/, 'the lookup by phone uses the index');
  await db.close();
});

test('verify passes after the forward and fails before it and after the rollback', async () => {
  const db = await bigShop();
  const results = async () => (await db.query(VERIFY)).rows.map((r) => r.result);
  assert.deepEqual(await results(), ['FAIL', 'FAIL', 'FAIL']);
  await db.exec(FORWARD);
  assert.deepEqual(await results(), ['PASS', 'PASS', 'PASS']);
  await db.exec(ROLLBACK);
  await db.exec(ROLLBACK);
  assert.deepEqual(await results(), ['FAIL', 'FAIL', 'FAIL']);
  await db.close();
});

test('a customer can still leave many carts and place many orders', async () => {
  const db = await bigShop();
  await db.exec(FORWARD);
  await db.exec(`insert into public.orders (store_slug, status, customer_phone, created_at)
    select 'big', 'confirmed', '9111111111', '2026-12-24T10:00:00Z' from generate_series(1, 3)`);
  assert.equal((await db.query("select count(*)::int n from public.orders where customer_phone = '9111111111'")).rows[0].n, 3);
  await db.close();
});

/** readInOneCall exactly as shipped, with its four imports stood in. */
function oneCall(answer) {
  const src = read('src/utils/orderService.js');
  const i = src.indexOf('async function readInOneCall(');
  const body = src.slice(i, src.indexOf('\n}\n', i) + 2);
  return new Function('supabase', 'factsFailed', 'expandRows', 'newestFirst', `${body}; return readInOneCall;`)(
    { rpc: async () => answer }, (reason) => ({ ok: false, data: [], reason }), (d) => (d?.rows ? d.rows : null), (r) => r);
}

test('a server time-out is reported at once; a missing function still falls back to the pages', async () => {
  assert.deepEqual(await oneCall({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } })('f', {}),
    { ok: false, data: [], reason: 'rpc' }, 'the same query is not run a second time');
  assert.equal(await oneCall({ data: null, error: { code: 'PGRST202' } })('f', {}), null, 'not installed: read the pages');
  assert.equal(await oneCall({ data: { odd: 1 }, error: null })('f', {}), null, 'an odd answer: read the pages');
  assert.deepEqual(await oneCall({ data: [{ id: 1 }], error: null })('f', {}), { ok: true, data: [{ id: 1 }] });
  assert.deepEqual(await oneCall({ data: [], error: null })('f', {}), { ok: true, data: [] }, 'no carts is an answer');
  assert.deepEqual(await oneCall({ data: { columns: [], rows: [] }, error: null })('f', {}), { ok: true, data: [] });
});
