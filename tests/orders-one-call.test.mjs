// orders-one-call (2026-12-24): a full read of a big shop's orders, its totals
// and its abandoned carts in ONE request each, instead of 8 + 9 requests in a
// row. Run against a real database (PGlite) and the app's own reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { readAllOrders, readRecentOrders, expandRows } from '../src/utils/orderPages.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');
const FORWARD = read('supabase/orders-one-call-forward.sql');
const VERIFY = read('supabase/orders-one-call-verify.sql');
const ROLLBACK = read('supabase/orders-one-call-ROLLBACK.sql');
const PAGES_FORWARD = read('supabase/orders-history-forward.sql');
/** get_store_orders as it is live (abandoned-private: real orders only, newest 500). */
const LIVE_FIRST_PAGE = (() => {
  const s = read('supabase/abandoned-private-forward.sql');
  const i = s.indexOf('create or replace function public.get_store_orders(');
  return s.slice(i, s.indexOf('$function$;', i) + '$function$;'.length);
})();

async function world({ forward = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create table public.orders (
      id uuid primary key default gen_random_uuid(), store_slug text not null, status text,
      total numeric, created_at timestamptz not null default now(), awb text,
      client_ua text default 'Mozilla/5.0 (Linux; Android 14) a long browser string',
      fbc text default 'fb.1.1700000000.IwAR-click-id', fbp text default 'fb.1.1700000000.123');
    create function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean
      language sql volatile as $$ select p_hashed_pin = 'good' $$;
    -- Stand-ins with the live signatures; the wrappers must pass their rows through.
    create function public.get_store_order_facts(p_slug text, p_hashed_pin text)
      returns table (id uuid, created_at timestamptz, status text, total numeric)
      language plpgsql volatile security definer as $f$
      begin
        if not public.verify_store_pin(p_slug, p_hashed_pin) then return; end if;
        return query select o.id, o.created_at, o.status, o.total from public.orders o where o.store_slug = p_slug;
      end $f$;
    create function public.get_store_abandoned_carts(p_slug text, p_hashed_pin text)
      returns table (id uuid, created_at timestamptz, customer_phone text, total numeric, attempts integer)
      language plpgsql volatile security definer as $f$
      begin
        if not public.verify_store_pin(p_slug, p_hashed_pin) then return; end if;
        return query select o.id, o.created_at, null::text, o.total, 1 from public.orders o
          where o.store_slug = p_slug and o.status = 'abandoned';
      end $f$;`);
  await db.exec(LIVE_FIRST_PAGE);
  await db.exec('grant execute on function public.get_store_orders(text,text) to anon, authenticated');
  await db.exec(PAGES_FORWARD);
  if (forward) await db.exec(FORWARD);
  return db;
}
async function seed(db, slug, n, status, startMin) {
  await db.query(`insert into public.orders (store_slug, status, total, created_at)
    select $1, $2, 100, now() - make_interval(mins => $3 + g) from generate_series(0, $4 - 1) g`, [slug, status, startMin, n]);
}

/** supabase.rpc over PGlite, as the browser sees it. Counts calls. */
function rpcFor(db) {
  const calls = {};
  const rpc = async (fn, args) => {
    calls[fn] = (calls[fn] || 0) + 1;
    try {
      if (fn === 'get_store_orders_all') {
        const { rows } = await db.query('select public.get_store_orders_all($1, $2)::text as v', [args.p_slug, args.p_hashed_pin]);
        return { data: JSON.parse(rows[0].v), error: null };
      }
      if (fn === 'get_store_orders_recent') {
        const { rows } = await db.query('select public.get_store_orders_recent($1, $2, $3)::text as v', [args.p_slug, args.p_hashed_pin, args.p_days]);
        return { data: JSON.parse(rows[0].v), error: null };
      }
      const sql = fn === 'get_store_orders'
        ? 'select o.*, o.created_at::text as at_text from public.get_store_orders($1, $2) o'
        : 'select o.*, o.created_at::text as at_text from public.get_store_orders_before($1, $2, $3, $4) o';
      const params = fn === 'get_store_orders'
        ? [args.p_slug, args.p_hashed_pin]
        : [args.p_slug, args.p_hashed_pin, args.p_before_at, args.p_before_id];
      const { rows } = await db.query(sql, params);
      return { data: rows.map(({ at_text, ...r }) => ({ ...r, created_at: at_text })), error: null };
    } catch (e) {
      return { data: null, error: { message: e.message } };
    }
  };
  return { rpc, calls };
}
const sortedIds = (rows) => rows.map((r) => r.id).sort();

test('the forward applies twice, and every verify check passes', async () => {
  const db = await world();
  await db.exec(FORWARD);
  const rows = (await db.query(VERIFY)).rows;
  for (const r of rows.filter((x) => x.grp.startsWith('W'))) assert.equal(r.result, 'PASS', `${r.grp} ${r.check_name}`);
  assert.equal(rows.filter((x) => x.grp.startsWith('W')).length, 8);
  await db.close();
});

test('a big shop: every real order in ONE request, the same orders paging gives', async () => {
  const db = await world();
  await seed(db, 'shop', 1734, 'confirmed', 0);
  await seed(db, 'shop', 900, 'abandoned', 0);
  await seed(db, 'other', 600, 'confirmed', 0);
  const one = rpcFor(db);
  const first = [];
  const rows = await readAllOrders(one.rpc, 'shop', 'good', { onFirst: (f) => first.push(f.length) });
  assert.equal(rows.length, 1734, 'every real order');
  assert.ok(rows.every((r) => r.store_slug === 'shop' && r.status !== 'abandoned'), 'never another shop, never an abandoned checkout');
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, 'each once');
  assert.equal(one.calls.get_store_orders_all, 1);
  assert.equal(one.calls.get_store_orders_before, undefined, 'no paging');
  assert.deepEqual(first, [500], 'the newest page still arrives first for the screen');
  const t = rows.map((r) => Date.parse(r.created_at));
  assert.ok(t.every((v, i) => i === 0 || t[i - 1] >= v), 'newest first');

  await db.exec(ROLLBACK);
  const paged = rpcFor(db);
  const old = await readAllOrders(paged.rpc, 'shop', 'good');
  assert.deepEqual(sortedIds(old), sortedIds(rows), 'identical to the paging answer');
  assert.ok(paged.calls.get_store_orders_before >= 3, 'without the function the app pages as before');
  await db.close();
});

test('a wrong PIN gets an empty list from every new function', async () => {
  const db = await world();
  await seed(db, 'shop', 30, 'confirmed', 0);
  for (const fn of ['get_store_orders_recent', 'get_store_orders_all', 'get_store_order_facts_all']) {
    const { rows } = await db.query(`select (public.${fn}('shop', 'bad') ->> 'rows') as v`);
    assert.equal(rows[0].v, '[]', fn);
  }
  const carts = (await db.query("select public.get_store_abandoned_carts_all('shop', 'bad')::text as v")).rows[0].v;
  assert.equal(carts, '[]');
  const bad = await readRecentOrders(rpcFor(db).rpc, 'shop', 'bad');
  assert.equal(bad.length, 0, 'the app gets an empty recent list');
  const { rpc } = rpcFor(db);
  assert.deepEqual(await readAllOrders(rpc, 'shop', 'bad'), []);
  await db.close();
});

test('totals and carts: the same rows as the existing functions, in one value', async () => {
  const db = await world();
  await seed(db, 'shop', 1500, 'delivered', 0);
  await seed(db, 'shop', 1200, 'abandoned', 0);
  const facts = expandRows(JSON.parse((await db.query("select public.get_store_order_facts_all('shop', 'good')::text as v")).rows[0].v));
  const base = (await db.query("select id from public.get_store_order_facts('shop', 'good')")).rows;
  assert.equal(facts.length, 2700, 'past 1,000 rows in one value');
  assert.deepEqual(facts.map((r) => r.id).sort(), base.map((r) => r.id).sort());
  const carts = JSON.parse((await db.query("select public.get_store_abandoned_carts_all('shop', 'good')::text as v")).rows[0].v);
  assert.equal(carts.length, 1200);
  assert.ok(carts.every((c) => c.customer_phone === null), 'what the carts function withholds stays withheld');
  await db.close();
});

test('an order placed between the two requests is not lost', async () => {
  const db = await world();
  await seed(db, 'shop', 800, 'confirmed', 10);
  const { rpc: base } = rpcFor(db);
  // Force the order: the whole list answers first, then a new order lands,
  // then the newest page is read (so only the page has it).
  let wholeDone;
  const whole = new Promise((r) => { wholeDone = r; });
  let wholeLen = null;
  const rpc = async (fn, args) => {
    if (fn === 'get_store_orders_all') { const res = await base(fn, args); wholeLen = res.data.rows.length; wholeDone(); return res; }
    await whole;
    await seed(db, 'shop', 1, 'new', 0);
    return base(fn, args);
  };
  const rows = await readAllOrders(rpc, 'shop', 'good');
  assert.equal(wholeLen, 800, 'the whole list was read before the new order');
  assert.equal(rows.length, 801, 'the new order from the newest page is added');
  assert.equal(rows[0].status, 'new', 'on top');
  assert.equal(new Set(rows.map((r) => r.id)).size, 801);
  await db.close();
});

test('the app reads totals and carts through the one-request functions first', () => {
  const svc = read('src/utils/orderService.js');
  assert.match(svc, /readInOneCall\('get_store_order_facts_all', args\)/);
  assert.match(svc, /readInOneCall\('get_store_abandoned_carts_all', args\)/);
  const pages = read('src/utils/orderPages.js');
  assert.match(pages, /rpc\('get_store_orders_all', args\)/);
});

test('every order keeps its usual shape: empty fields come back as null, ad-tracking fields never leave the server', async () => {
  const db = await world();
  await seed(db, 'shop', 700, 'confirmed', 0);
  await db.query("update public.orders set awb = 'AWB1' where store_slug = 'shop' and created_at = (select max(created_at) from public.orders where store_slug = 'shop')");
  const { rpc } = rpcFor(db);
  const rows = await readAllOrders(rpc, 'shop', 'good');
  assert.equal(rows.length, 700);
  for (const r of rows) {
    assert.ok(!('client_ua' in r) && !('fbc' in r) && !('fbp' in r), 'no ad-tracking fields');
    assert.ok('awb' in r, 'an empty field is back');
  }
  assert.equal(rows.filter((r) => r.awb === null).length, 699, 'as null');
  assert.equal(rows[0].awb, 'AWB1', 'and a filled one keeps its value');
  const raw = (await db.query("select public.get_store_orders_all('shop', 'good')::text as v")).rows[0].v;
  assert.ok(!raw.includes('"awb": null') && !raw.includes('Mozilla'), 'nulls and ad fields are not sent');
  await db.close();
});

test('recent: the last 30 days, never fewer than the newest 500, and how many are older', async () => {
  const db = await world();
  await seed(db, 'busy', 900, 'confirmed', 0);            // 900 minutes: all within 30 days
  await seed(db, 'busy', 400, 'delivered', 60 * 24 * 40); // 40+ days ago
  const { rpc, calls } = rpcFor(db);
  const busy = await readRecentOrders(rpc, 'busy', 'good', 30);
  assert.equal(busy.length, 900, 'only the last 30 days');
  assert.deepEqual(busy.window, { days: 30, older: 400 });
  assert.equal(calls.get_store_orders_recent, 1, 'one request');

  await seed(db, 'quiet', 120, 'delivered', 60 * 24 * 90); // a quiet shop: every order 90+ days old
  const quiet = await readRecentOrders(rpc, 'quiet', 'good', 30);
  assert.equal(quiet.length, 120, 'a quiet shop still sees its orders (newest 500 floor)');
  assert.equal(quiet.window.older, 0);

  await seed(db, 'mixed', 300, 'new', 0);
  await seed(db, 'mixed', 400, 'delivered', 60 * 24 * 60);
  const mixed = await readRecentOrders(rpc, 'mixed', 'good', 30);
  assert.equal(mixed.length, 500, 'fewer than 500 in 30 days: the newest 500');
  assert.equal(mixed.window.older, 200);
  const t = mixed.map((r) => Date.parse(r.created_at));
  assert.ok(t.every((v, i) => i === 0 || t[i - 1] >= v), 'newest first');
  await db.close();
});

test('without the new functions the app reads the pages, exactly as before', async () => {
  const db = await world({ forward: false });
  await seed(db, 'shop', 800, 'confirmed', 0);
  const { rpc, calls } = rpcFor(db);
  assert.equal(await readRecentOrders(rpc, 'shop', 'good'), null, 'recent says "not here"');
  const rows = await readAllOrders(rpc, 'shop', 'good');
  assert.equal(rows.length, 800);
  assert.ok(calls.get_store_orders_before >= 1, 'paged');
  assert.equal(expandRows([1, 2]), null, 'an odd answer is refused, not guessed');
  await db.close();
});

test('screens: Orders and Payments use the 30 days; Customers, Stats and the export use every order', () => {
  const svc = read('src/utils/orderService.js');
  assert.match(svc, /export const RECENT_ORDER_DAYS = 30;/);
  assert.match(svc, /readRecentOrders\(rpc, slug, hashed, RECENT_ORDER_DAYS\)\) \?\? read\(base\)/, 'falls back to every order');
  const customers = read('src/components/manage/CustomersTab.jsx');
  assert.equal((customers.match(/history: 'all'/g) || []).length, 4, 'peek, open, refresh, export');
  assert.match(read('src/components/manage/AnalyticsTab.jsx'), /fetchOrders\(slug, pin, \{ history: 'all' \}\)/);
  const orders = read('src/components/manage/OrdersTab.jsx');
  assert.match(orders, /history: showAll \? 'all' : 'recent'/);
  assert.match(orders, /older \{win\.older === 1 \? noun : `\$\{noun\}s`\} are in your Sales statement/);
  assert.match(orders, />Show older \{noun\}s<\/button>/);
  assert.ok(!/history: 'all'/.test(read('src/components/manage/PaymentsTab.jsx')), 'Payments keeps the 30 days');
});
