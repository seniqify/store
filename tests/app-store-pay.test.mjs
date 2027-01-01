// The payment function (supabase/functions/app-store) running against a real
// Postgres in memory and a pretend Razorpay. Nothing leaves this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { PIN, db, hash, one, setUp, shop } from './helpers/app-store-db.mjs';

// supabase-js, just as much of it as the function uses, on the database above.
const from = (table) => {
  const q = { cols: '*', where: [], vals: [], tail: '' }; const add = (sql, v) => { q.vals.push(v); q.where.push(sql.replace('?', `$${q.vals.length}`)); return api; };
  const api = {
    select: (c) => { q.cols = c; return api; }, eq: (c, v) => add(`${c} = ?`, v), gt: (c, v) => add(`${c} > ?`, v),
    order: (c, o) => { q.tail += ` order by ${c} ${o?.ascending === false ? 'desc' : ''}`; return api; }, limit: (n) => { q.tail += ` limit ${n}`; return api; },
    insert: async (row) => { const k = Object.keys(row); await db.query(`insert into public.${table} (${k}) values (${k.map((_, i) => `$${i + 1}`)})`, Object.values(row)); return { error: null }; },
    then: (ok, no) => db.query(`select ${q.cols} from public.${table} where ${q.where.join(' and ')}${q.tail}`, q.vals).then((r) => ({ data: r.rows, error: null })).then(ok, no),
  };
  return api;
};
const rpc = async (fn, args) => {
  const k = Object.keys(args);
  try { return { data: (await one(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`)}) as r`, k.map((x) => args[x]))).r, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
};

let handler; let calls = []; let payments = {}; let down = false; let n = 0;
const ENV = { RAZORPAY_PL_KEY_ID: 'rzp_test_PLkey', RAZORPAY_PL_KEY_SECRET: 'pl-secret', RAZORPAY_KEY_ID: 'rzp_test_FIRST', RAZORPAY_KEY_SECRET: 'first-secret', SUPABASE_URL: 'x', SUPABASE_SERVICE_ROLE_KEY: 'x' };
const env = { ...ENV };
const post = async (body) => { const r = await handler(new Request('http://x/', { method: 'POST', body: JSON.stringify({ slug: 'jeweller', hashedPin: PIN, ...body }) })); return { status: r.status, ...(await r.json()) }; };

test.before(async () => {
  await setUp();
  globalThis.__app = { serve: (h) => { handler = h; }, createClient: () => ({ rpc, from }), Deno: { env: { get: (k) => env[k] } },
    fetch: async (url, init = {}) => {
      calls.push({ url, auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : null });
      if (down) return new Response('{}', { status: 502 });
      if (/\/orders$/.test(url)) { n += 1; return Response.json({ id: `order_${n}` }); }
      return Response.json({ items: payments[/orders\/(.+)\/payments/.exec(url)[1]] ?? [] });
    } };
  const src = readFileSync(new URL('../supabase/functions/app-store/index.ts', import.meta.url), 'utf8');
  const js = stripTypeScriptTypes(src).replace(/import \{[^}]*\}\s*from 'https:[^']*';/g, '').replace(/from '\.\.\/\.\.\/\.\.\/shared\//g, `from '${new URL('../shared/', import.meta.url).href}`);
  await import(`data:text/javascript,${encodeURIComponent(`const { serve, createClient, Deno, fetch } = globalThis.__app;\n${js}`)}`);
});

test('a wrong PIN or a missing shop never reaches Razorpay', async () => {
  calls = []; assert.equal((await post({ action: 'create', item: 'paithani', hashedPin: hash('0000') })).status, 403);
  assert.equal((await post({ action: 'create', item: 'paithani', slug: '' })).status, 400); assert.deepEqual(calls, []);
});

test('the order is made at the list\'s price, whatever the browser says, on PocketLink\'s account', async () => {
  calls = []; const r = await post({ action: 'create', item: 'paithani', amount: 100, price: 1 });
  assert.deepEqual(r, { status: 200, order_id: 'order_1', key_id: 'rzp_test_PLkey', amount: 69900, currency: 'INR', name: 'Paithani' });
  assert.deepEqual(calls[0].body, { amount: 69900, currency: 'INR', receipt: 'app:jeweller', notes: { purpose: 'app_store', store: 'jeweller', item: 'paithani' } });
  assert.equal(calls[0].auth, `Basic ${Buffer.from('rzp_test_PLkey:pl-secret').toString('base64')}`);
  // Closed and opened again: the same order, so it can never be paid twice.
  assert.equal((await post({ action: 'create', item: 'paithani' })).order_id, 'order_1'); assert.equal(n, 1);
});

test('only Razorpay\'s word counts: captured, the right order, rupees, the exact amount', async () => {
  const good = { id: 'pay_1', status: 'captured', order_id: 'order_1', currency: 'INR', amount: 69900 };
  for (const wrong of [{ status: 'authorized' }, { status: 'failed' }, { amount: 100 }, { currency: 'USD' }, { order_id: 'order_9' }]) {
    payments = { order_1: [{ ...good, ...wrong }] }; assert.deepEqual(await post({ action: 'confirm' }), { status: 200, got: [], waiting: 1 }, JSON.stringify(wrong));
  }
  payments = { order_1: [good] }; down = true; assert.deepEqual(await post({ action: 'confirm' }), { status: 200, got: [], waiting: 1 }, 'Razorpay down: ask again later'); down = false;
  assert.equal((await shop('app_store')).items[0].bought, null);
  assert.deepEqual(await post({ action: 'confirm' }), { status: 200, got: ['paithani'], waiting: 0 });
  assert.deepEqual(await post({ action: 'confirm' }), { status: 200, got: [], waiting: 0 });
  assert.equal((await shop('app_store')).items[0].paid, 69900); assert.equal((await one("select count(*)::int as n from public.pl_invoices where payment_id = 'pay_1'")).n, 1);
  assert.deepEqual(await post({ action: 'create', item: 'paithani' }), { status: 200, owned: true }, 'a second payment is never asked');
});

test('paid in a tab that closed: the next tap gives the theme instead of asking again', async () => {
  const { order_id: id } = await post({ action: 'create', item: 'mul' }); payments[id] = [{ id: 'pay_2', status: 'captured', order_id: id, currency: 'INR', amount: 49900 }];
  calls = []; assert.deepEqual(await post({ action: 'create', item: 'mul' }), { status: 200, owned: true }); assert.ok(calls.every((c) => !/\/orders$/.test(c.url)), 'no new order');
});

test('plain answers for what cannot be bought', async () => {
  assert.match((await post({ action: 'create', item: 'nothing' })).error, /not for sale/); assert.match((await post({ action: 'create', item: 'paithani', slug: 'tadka' })).error, /not made for your kind of shop/);
  down = true; assert.match((await post({ action: 'create', item: 'vitrine' })).error, /Could not start the payment/); down = false;
  for (const k of Object.keys(env)) if (k.startsWith('RAZORPAY')) delete env[k]; assert.equal((await post({ action: 'create', item: 'vitrine' })).status, 500); Object.assign(env, ENV);
  assert.equal((await post({ action: 'steal' })).status, 400);
});
