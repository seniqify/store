// Manage speed (2026-12-23): tabs share one copy of the order list and the
// totals feed instead of each downloading the whole history again.
// A busy shop (3,711 orders + 4,680 abandoned carts) paid ~7.5 MB in 8
// back-to-back requests on every tab open, Payments twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSessionCache } from '../src/utils/sessionCache.js';
import { readAllOrders } from '../src/utils/orderPages.js';
import {
  dataVersion, noteDataChange, isReadRpc, isChangeRequest, trackChanges,
} from '../src/utils/dataVersion.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

function harness(opts = {}) {
  let t = 1_000_000;
  let v = 0;
  const calls = [];
  const cache = createSessionCache({
    now: () => t, version: () => v, keep: opts.keep, fastMs: 30_000, reuseMs: 300_000,
  });
  const loader = (value) => async (base) => { calls.push(base); return typeof value === 'function' ? value(base) : value; };
  return {
    cache, calls, loader,
    tick: (ms) => { t += ms; },
    change: () => { v += 1; },
  };
}

test('a second read within 30 seconds uses the copy, with no request', async () => {
  const h = harness();
  assert.deepEqual(await h.cache.read('shop', h.loader(['a', 'b'])), ['a', 'b']);
  h.tick(10_000);
  assert.deepEqual(await h.cache.read('shop', h.loader(['NEW'])), ['a', 'b']);
  assert.equal(h.calls.length, 1);
});

test('after any change the next read is a full one, never the copy', async () => {
  const h = harness();
  await h.cache.read('shop', h.loader(['old']), { incremental: true });
  h.change();
  h.tick(1_000);
  assert.deepEqual(await h.cache.read('shop', h.loader(['new']), { incremental: true }), ['new']);
  assert.equal(h.calls[1], null, 'no older rows are handed over after a change');
});

test('between 30 seconds and 5 minutes only the newest part is re-read', async () => {
  const h = harness();
  await h.cache.read('shop', h.loader(['o1', 'o2']), { incremental: true });
  h.tick(60_000);
  await h.cache.read('shop', h.loader((base) => ['n1', ...base]), { incremental: true });
  assert.deepEqual(h.calls[1], ['o1', 'o2'], 'the kept rows are offered for reuse');
  h.tick(6 * 60_000);
  await h.cache.read('shop', h.loader(['full']), { incremental: true });
  assert.equal(h.calls[2], null, 'past 5 minutes everything is read again');
});

test('fresh always reads, and two callers at once share one request', async () => {
  const h = harness();
  await h.cache.read('shop', h.loader(['a']));
  await h.cache.read('shop', h.loader(['b']), { fresh: true });
  assert.equal(h.calls.length, 2);
  h.change();
  let release;
  const slow = (base) => { h.calls.push(base); return new Promise((r) => { release = () => r(['shared']); }); };
  const p1 = h.cache.read('shop', slow);
  const p2 = h.cache.read('shop', slow);
  release();
  assert.deepEqual(await p1, ['shared']);
  assert.deepEqual(await p2, ['shared']);
  assert.equal(h.calls.length, 3, 'the second caller waited for the first request');
});

test('a read that a change overlapped is not reused afterwards', async () => {
  const h = harness();
  let release;
  const p = h.cache.read('shop', () => new Promise((r) => { release = () => r(['before']); }));
  h.change();
  release();
  await p;
  assert.equal(h.cache.peek('shop'), null);
  assert.deepEqual(await h.cache.read('shop', h.loader(['after'])), ['after']);
});

test('partial or failed answers are not kept; peek follows the same rule', async () => {
  const h = harness({ keep: (rows) => Array.isArray(rows) && !rows.partial });
  const partial = Object.assign(['a'], { partial: true });
  await h.cache.read('shop', h.loader(partial));
  assert.equal(h.cache.peek('shop'), null);
  await h.cache.read('shop', h.loader(null));
  assert.equal(h.cache.peek('shop'), null);
  await h.cache.read('shop', h.loader(['ok']));
  assert.deepEqual(h.cache.peek('shop'), ['ok']);
  h.change();
  assert.equal(h.cache.peek('shop'), null, 'peek shows nothing once something changed');
  h.cache.forget();
  assert.equal(h.cache.peek('shop'), null);
});

test('reads and changes are told apart by name, unknown calls count as changes', () => {
  for (const r of ['get_store_orders', 'get_store_orders_before', 'get_store_order_facts', 'list_message_templates', 'new_orders_since', 'verify_store_pin']) {
    assert.ok(isReadRpc(r), r);
  }
  for (const w of ['update_order_status', 'set_order_paid', 'switch_order_to_cod', 'mark_self_delivered', 'order_advance_ask', 'indiapost_mark_shipped', 'some_new_function']) {
    assert.ok(!isReadRpc(w), w);
  }
  const U = 'https://x.supabase.co';
  assert.equal(isChangeRequest(`${U}/rest/v1/rpc/get_store_orders`, 'POST'), false);
  assert.equal(isChangeRequest(`${U}/rest/v1/rpc/update_order_status`, 'POST'), true);
  assert.equal(isChangeRequest(`${U}/functions/v1/shipping-sync`, 'POST'), true);
  assert.equal(isChangeRequest(`${U}/functions/v1/shipping-rate`, 'POST'), false);
  assert.equal(isChangeRequest(`${U}/rest/v1/stores?select=slug`, 'GET'), false);
  assert.equal(isChangeRequest(`${U}/rest/v1/orders`, 'POST'), true);
  assert.equal(isChangeRequest(`${U}/storage/v1/object/x`, 'PUT'), true);
});

test('the client fetch bumps the version when a change starts and when it ends', async () => {
  const before = dataVersion();
  let finish;
  const base = () => new Promise((r) => { finish = r; });
  const f = trackChanges(base);
  const res = f('https://x.supabase.co/rest/v1/rpc/set_order_paid', { method: 'POST' });
  assert.equal(dataVersion(), before + 1, 'bumped as it starts');
  finish('done');
  assert.equal(await res, 'done');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dataVersion(), before + 2, 'bumped again when it settles');
  const v = dataVersion();
  await trackChanges(async () => 'ok')('https://x.supabase.co/rest/v1/rpc/get_store_orders', { method: 'POST' });
  assert.equal(dataVersion(), v, 'reads leave it alone');
  noteDataChange();
  assert.equal(dataVersion(), v + 1);
});

test('the Supabase client sends every request through trackChanges', () => {
  const src = read('src/lib/supabase.js');
  assert.match(src, /import \{ trackChanges \} from '\.\.\/utils\/dataVersion\.js';/);
  assert.match(src, /global: \{ fetch: trackChanges\(/);
});

// The naming rule above only holds if no get_/list_ function writes orders.
test('no get_ or list_ database function changes the orders table', () => {
  const dir = fileURLToPath(new URL('../supabase/', import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql') && !/rollback/i.test(f));
  const offenders = [];
  const scanned = new Set();
  for (const f of files) {
    const sql = readFileSync(dir + f, 'utf8');
    const re = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?((?:get|list)_[a-z0-9_]+)\s*\(([\s\S]*?)(\$[a-z_]*\$)([\s\S]*?)\3/gi;
    let m;
    while ((m = re.exec(sql))) {
      scanned.add(m[1]);
      const body = m[4];
      if (/\b(update\s+(?:public\.)?orders\b|insert\s+into\s+(?:public\.)?orders\b|delete\s+from\s+(?:public\.)?orders\b)/i.test(body)) {
        offenders.push(`${m[1]} in ${f}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
  // The scan really ran (get_product_sales and get_store_view_stats live only
  // in the database; both only count, they write nothing).
  assert.ok(scanned.size >= 20, `scanned ${scanned.size} read functions`);
  for (const n of ['get_store_orders', 'get_store_orders_before', 'get_store_order_facts']) assert.ok(scanned.has(n), n);
});

test('tabs open from the shared copy; Refresh and actions still read everything', () => {
  const svc = read('src/utils/orderService.js');
  assert.match(svc, /export async function fetchOrders\(slug, pin, \{ includeAbandoned = false, reuse, fresh = false, onFirstPage, history = 'recent' \} = \{\}\)/);
  assert.match(svc, /ordersCache\.read\(cacheKey\(slug, history\), load, \{ fresh, incremental: all \}\)/);
  assert.match(svc, /export async function fetchOrderFacts\(slug, pin, \{ fresh = false \} = \{\}\)/);

  const orders = read('src/components/manage/OrdersTab.jsx');
  assert.match(orders, /const rows = await take\(\{ shared: true, onFirst \}\);/, 'opening the tab uses the shared copy');
  assert.match(orders, /Showing your newest \{noun\}s\. Loading older ones…/, 'and says when only the newest orders are shown');
  assert.match(orders, /fetchOrders\(slug, pin, \{ includeAbandoned: true, reuse \}\)/, 'the silent poll keeps the older rows on screen');
  assert.match(orders, /fresh: !shared/, 'Refresh and every action read again, never the copy');

  const customers = read('src/components/manage/CustomersTab.jsx');
  assert.match(customers, /useState\(\(\) => peekOrders\(slug, \{ history: 'all' \}\)\)/);
  assert.match(customers, /fetchOrders\(slug, pin, \{ history: 'all', fresh: true \}\)/, 'the Refresh button reads again');

  for (const f of ['PaymentsTab', 'AnalyticsTab']) {
    const src = read(`src/components/manage/${f}.jsx`);
    assert.match(src, /peekOrderFacts\(slug\)/, f);
    assert.match(src, /peekOrders\(slug/, f);
  }

  assert.match(read('src/pages/ManageStore.jsx'), /const lock\s+= \(\) => \{ forgetOwnerReads\(\);/, 'Lock & exit forgets the copy');
});

test('the newest page is handed over before the older pages are read', async () => {
  const order = (i) => ({ id: String(10000 + i), status: 'confirmed', created_at: new Date(Date.UTC(2026, 0, 1) - i * 60000).toISOString() });
  const all = Array.from({ length: 1200 }, (_, i) => order(i));
  const seen = [];
  const rpc = async (fn, args) => {
    seen.push(fn);
    if (fn === 'get_store_orders_all') return { data: null, error: { message: 'not on this server' } };
    if (fn === 'get_store_orders') return { data: all.slice(0, 500), error: null };
    const older = all.filter((o) => o.created_at < args.p_before_at || (o.created_at === args.p_before_at && (args.p_before_id == null || o.id < args.p_before_id)));
    return { data: older.slice(0, 500), error: null };
  };
  let pagedBeforeFirst = null;
  const rows = await readAllOrders(rpc, 'shop', 'h', { onFirst: (first) => { pagedBeforeFirst = seen.includes('get_store_orders_before'); assert.equal(first.length, 500); } });
  assert.equal(pagedBeforeFirst, false, 'handed over before any older page is asked for');
  assert.equal(rows.length, 1200);
  const rows2 = await readAllOrders(rpc, 'shop', 'h', { onFirst: () => { throw new Error('screen bug'); } });
  assert.equal(rows2.length, 1200, 'a failing screen callback does not stop the read');
});
